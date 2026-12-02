use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use crate::toolchains::archive::{safe_extract, ArchiveFormat};
use crate::toolchains::catalog::Entry;
use sha2::{Digest, Sha256};

#[derive(Clone, Debug)]
pub struct InstallReport {
    pub id: String,
    pub install_dir: PathBuf,
    pub binary_paths: Vec<(String, PathBuf)>,
}

pub struct Installer {
    pub root: PathBuf,
}

impl Installer {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    pub fn install_dir(&self, id: &str) -> PathBuf {
        self.root.join(id)
    }

    pub fn is_installed(&self, id: &str) -> bool {
        self.install_dir(id).join(".installed").exists()
    }

    pub fn remove(&self, id: &str) -> Result<(), String> {
        let dir = self.install_dir(id);
        if dir.exists() {
            fs::remove_dir_all(&dir)
                .map_err(|error| format!("Could not remove {}: {error}", dir.display()))?;
        }
        Ok(())
    }

    pub fn install(&self, entry: &Entry, archive_bytes: &[u8]) -> Result<InstallReport, String> {
        let dir = self.install_dir(&entry.id);
        if dir.exists() {
            fs::remove_dir_all(&dir)
                .map_err(|error| format!("Could not reset {}: {error}", dir.display()))?;
        }
        fs::create_dir_all(&dir)
            .map_err(|error| format!("Could not create {}: {error}", dir.display()))?;

        let archive_path = self.root.join(format!("{}.archive", entry.id));
        let mut file = fs::File::create(&archive_path)
            .map_err(|error| format!("Could not write archive: {error}"))?;
        file.write_all(archive_bytes)
            .map_err(|error| format!("Could not write archive: {error}"))?;
        file.flush()
            .map_err(|error| format!("Could not flush archive: {error}"))?;
        drop(file);

        let format = match entry.archive.as_str() {
            "tar.gz" => ArchiveFormat::TarGz,
            "tar.xz" => ArchiveFormat::TarXz,
            other => return Err(format!("Unsupported archive format: {other}")),
        };
        safe_extract(&archive_path, format, &dir, entry.strip_components)?;
        let _ = fs::remove_file(&archive_path);

        let mut binary_paths = Vec::new();
        for (name, relative) in &entry.binaries {
            let path = dir.join(relative);
            if !path.exists() {
                return Err(format!(
                    "Expected binary {} was not found at {}.",
                    name,
                    path.display()
                ));
            }
            binary_paths.push((name.clone(), path));
        }

        fs::write(dir.join(".installed"), entry.sha256.as_bytes())
            .map_err(|error| format!("Could not mark install complete: {error}"))?;
        Ok(InstallReport {
            id: entry.id.clone(),
            install_dir: dir,
            binary_paths,
        })
    }

    pub fn verify_sha256(bytes: &[u8], expected: &str) -> Result<(), String> {
        let mut hasher = Sha256::new();
        hasher.update(bytes);
        let actual = format!("{:x}", hasher.finalize());
        if actual.eq_ignore_ascii_case(expected) {
            Ok(())
        } else {
            Err(format!(
                "Checksum mismatch: expected {expected}, got {actual}."
            ))
        }
    }

    pub fn download(entry: &Entry) -> Result<Vec<u8>, String> {
        let response = ureq::get(&entry.url)
            .call()
            .map_err(|error| format!("Download failed: {error}"))?;
        if response.status() != 200 {
            return Err(format!("Download failed with HTTP {}.", response.status()));
        }
        let mut reader = response.into_reader();
        let mut bytes = Vec::with_capacity(entry.size as usize);
        reader
            .read_to_end(&mut bytes)
            .map_err(|error| format!("Download failed: {error}"))?;
        Self::verify_sha256(&bytes, &entry.sha256)?;
        Ok(bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verifies_checksums() {
        let bytes = b"forge";
        let digest = format!("{:x}", Sha256::digest(bytes));
        assert!(Installer::verify_sha256(bytes, &digest).is_ok());
        assert!(Installer::verify_sha256(bytes, "deadbeef").is_err());
    }
}
