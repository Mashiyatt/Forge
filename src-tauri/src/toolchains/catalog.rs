use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use serde::Deserialize;

#[derive(Clone, Debug)]
pub struct Platform {
    pub os: String,
    pub arch: String,
}

impl Platform {
    pub fn current() -> Self {
        Self {
            os: std::env::consts::OS.to_string(),
            arch: std::env::consts::ARCH.to_string(),
        }
    }

    pub fn key(&self) -> String {
        format!("{}-{}", self.os, self.arch)
    }
}

#[derive(Clone, Debug)]
pub struct Entry {
    pub id: String,
    pub label: String,
    pub language: String,
    pub version: String,
    pub platform: String,
    pub archive: String,
    pub url: String,
    pub sha256: String,
    pub size: u64,
    pub strip_components: usize,
    pub binaries: BTreeMap<String, String>,
    pub homepage: String,
    pub notes: String,
}

#[derive(Clone, Debug)]
pub struct Catalog {
    entries: Vec<Entry>,
}

impl Catalog {
    pub fn load(path: &Path) -> Result<Self, String> {
        let text = fs::read_to_string(path)
            .map_err(|error| format!("Could not read {}: {error}", path.display()))?;
        Self::parse(&text)
    }

    pub fn parse(text: &str) -> Result<Self, String> {
        let raw: RawCatalog =
            serde_json::from_str(text).map_err(|error| format!("Invalid toolchain catalog: {error}"))?;
        if raw.version != 1 {
            return Err("Unsupported toolchain catalog version.".to_string());
        }
        let mut entries = Vec::new();
        for raw_entry in raw.entries {
            entries.push(Entry {
                id: raw_entry.id,
                label: raw_entry.label,
                language: raw_entry.language,
                version: raw_entry.version,
                platform: raw_entry.platform,
                archive: raw_entry.archive,
                url: raw_entry.url,
                sha256: raw_entry.sha256,
                size: raw_entry.size,
                strip_components: raw_entry.strip_components,
                binaries: raw_entry.binaries,
                homepage: raw_entry.homepage,
                notes: raw_entry.notes,
            });
        }
        Ok(Self { entries })
    }

    pub fn entries(&self) -> &[Entry] {
        &self.entries
    }

    pub fn find(&self, id: &str) -> Option<&Entry> {
        self.entries.iter().find(|entry| entry.id == id)
    }

    pub fn for_platform(&self, platform: &Platform) -> Vec<&Entry> {
        let key = platform.key();
        self.entries
            .iter()
            .filter(|entry| entry.platform == key)
            .collect()
    }
}

#[derive(Deserialize)]
struct RawCatalog {
    version: u32,
    entries: Vec<RawEntry>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawEntry {
    id: String,
    label: String,
    language: String,
    version: String,
    platform: String,
    archive: String,
    url: String,
    sha256: String,
    size: u64,
    strip_components: usize,
    binaries: BTreeMap<String, String>,
    homepage: String,
    notes: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_catalog() {
        let text = r#"{ "version": 1, "entries": [{
            "id": "zig-0.17", "label": "Zig", "language": "c", "version": "0.17.1",
            "platform": "linux-x86_64", "archive": "tar.xz",
            "url": "https://example.com/zig.tar.xz", "sha256": "abc", "size": 1,
            "stripComponents": 1, "binaries": { "zig": "zig" },
            "homepage": "https://ziglang.org", "notes": "note"
        }] }"#;
        let catalog = Catalog::parse(text).unwrap();
        assert_eq!(catalog.entries().len(), 1);
        assert_eq!(catalog.find("zig-0.17").unwrap().binaries["zig"], "zig");
    }
}
