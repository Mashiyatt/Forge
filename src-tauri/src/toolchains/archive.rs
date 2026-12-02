use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

use flate2::read::GzDecoder;
use tar::Archive;
use xz2::read::XzDecoder;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ArchiveFormat {
    TarGz,
    TarXz,
}

impl ArchiveFormat {
    pub fn from_extension(value: &str) -> Option<Self> {
        match value.to_ascii_lowercase().as_str() {
            "tar.gz" | "tgz" => Some(Self::TarGz),
            "tar.xz" | "txz" => Some(Self::TarXz),
            _ => None,
        }
    }
}

pub fn safe_extract(
    archive_path: &Path,
    format: ArchiveFormat,
    destination: &Path,
    strip_components: usize,
) -> Result<(), String> {
    fs::create_dir_all(destination)
        .map_err(|error| format!("Could not create {}: {error}", destination.display()))?;
    let file = fs::File::open(archive_path)
        .map_err(|error| format!("Could not open {}: {error}", archive_path.display()))?;
    match format {
        ArchiveFormat::TarGz => {
            let decoder = GzDecoder::new(file);
            extract_tar(decoder, destination, strip_components)
        }
        ArchiveFormat::TarXz => {
            let decoder = XzDecoder::new(file);
            extract_tar(decoder, destination, strip_components)
        }
    }
}

fn extract_tar<R: io::Read>(reader: R, destination: &Path, strip_components: usize) -> Result<(), String> {
    let mut archive = Archive::new(reader);
    for entry in archive
        .entries()
        .map_err(|error| format!("Could not read archive: {error}"))?
    {
        let mut entry = entry.map_err(|error| format!("Could not read archive entry: {error}"))?;
        let path = entry
            .path()
            .map_err(|error| format!("Could not read entry path: {error}"))?;
        let stripped = strip_path(&path, strip_components)
            .ok_or_else(|| format!("Entry path {} could not be stripped.", path.display()))?;
        if stripped.as_os_str().is_empty() {
            continue;
        }
        let target = destination.join(&stripped);
        if !target.starts_with(destination) {
            return Err(format!(
                "Archive entry escapes the destination: {}",
                path.display()
            ));
        }
        if entry.header().entry_type().is_dir() {
            fs::create_dir_all(&target)
                .map_err(|error| format!("Could not create {}: {error}", target.display()))?;
            continue;
        }
        if entry.header().entry_type().is_file() {
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent)
                    .map_err(|error| format!("Could not create {}: {error}", parent.display()))?;
            }
            let mut output = fs::File::create(&target)
                .map_err(|error| format!("Could not create {}: {error}", target.display()))?;
            io::copy(&mut entry, &mut output)
                .map_err(|error| format!("Could not extract {}: {error}", path.display()))?;
            continue;
        }
        // Symlinks and other special entries are ignored for safety.
    }
    Ok(())
}

fn strip_path(path: &Path, components: usize) -> Option<PathBuf> {
    let mut parts: Vec<Component> = path.components().collect();
    if components > parts.len() {
        return None;
    }
    parts.drain(0..components);
    let mut result = PathBuf::new();
    for part in parts {
        match part {
            Component::Normal(name) => result.push(name),
            Component::CurDir => {}
            _ => return None,
        }
    }
    Some(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_components_and_rejects_escape() {
        let stripped = strip_path(Path::new("python/bin/python3"), 1).unwrap();
        assert_eq!(stripped, PathBuf::from("bin/python3"));
        assert!(strip_path(Path::new("a/b"), 3).is_none());
    }
}
