use std::path::{Path, PathBuf};

pub fn normalize_rel(value: &str) -> Result<String, String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err("Path must not be empty.".to_string());
    }
    if trimmed.starts_with('/') || trimmed.starts_with('\\') {
        return Err("Absolute paths are not allowed.".to_string());
    }
    let mut parts: Vec<String> = Vec::new();
    for component in Path::new(trimmed).components() {
        match component {
            std::path::Component::Normal(name) => {
                let name = name.to_string_lossy();
                if name == ".." {
                    return Err("Path traversal is not allowed.".to_string());
                }
                parts.push(name.to_string());
            }
            std::path::Component::CurDir => {}
            _ => return Err("Invalid path component.".to_string()),
        }
    }
    if parts.is_empty() {
        return Err("Path must not be empty.".to_string());
    }
    Ok(parts.join("/"))
}

pub fn project_root(root: &Path, relative: &str) -> PathBuf {
    root.join(relative)
}
