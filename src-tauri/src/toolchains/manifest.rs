use std::collections::{BTreeMap, BTreeSet};

use serde::Deserialize;

use crate::paths::normalize_rel;

pub const BUILD_FILE: &str = "forge.build.json";
pub const LIBRARY_DIR: &str = "build/lib";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Language {
    C,
    Python,
    Node,
    Rust,
}

impl Language {
    fn parse(value: &str) -> Option<Self> {
        match value {
            "c" => Some(Self::C),
            "python" => Some(Self::Python),
            "node" => Some(Self::Node),
            "rust" => Some(Self::Rust),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::C => "c",
            Self::Python => "python",
            Self::Node => "node",
            Self::Rust => "rust",
        }
    }
}

#[derive(Clone, Debug)]
pub struct Issue {
    pub path: String,
    pub message: String,
}

impl Issue {
    fn new(path: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            path: path.into(),
            message: message.into(),
        }
    }

    fn render(&self) -> String {
        if self.path.is_empty() {
            self.message.clone()
        } else {
            format!("{} — {}", self.path, self.message)
        }
    }
}

#[derive(Clone, Debug)]
pub struct Step {
    pub label: String,
    pub args: Vec<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RunKind {
    Artifact,
    Python,
    Node,
    Cargo,
}

#[derive(Clone, Debug)]
pub struct RunSpec {
    pub kind: RunKind,
    pub args: Vec<String>,
    pub env: BTreeMap<String, String>,
}

#[derive(Clone, Debug)]
pub struct Plan {
    pub language: Language,
    pub entry: Option<String>,
    pub output: Option<String>,
    pub library_dir: Option<String>,
    pub steps: Vec<Step>,
    pub run: Option<RunSpec>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawLibrary {
    name: Option<String>,
    #[serde(default)]
    sources: Vec<String>,
    #[serde(default)]
    include_dirs: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawManifest {
    version: Option<u32>,
    language: Option<String>,
    kind: Option<String>,
    #[serde(default)]
    sources: Vec<String>,
    #[serde(default)]
    include_dirs: Vec<String>,
    #[serde(default)]
    libraries: Vec<RawLibrary>,
    #[serde(default)]
    link_libraries: Vec<String>,
    #[serde(default)]
    defines: Vec<String>,
    output: Option<String>,
    #[serde(default)]
    run_args: Vec<String>,
    entry: Option<String>,
}

fn project_path(value: &str, path: &str, issues: &mut Vec<Issue>) -> Option<String> {
    match normalize_rel(value) {
        Ok(normalized) => {
            if normalized == "project.json" {
                issues.push(Issue::new(path, "project.json is managed by Forge."));
                None
            } else {
                Some(normalized)
            }
        }
        Err(error) => {
            issues.push(Issue::new(path, error));
            None
        }
    }
}

fn path_list(values: &[String], path: &str, issues: &mut Vec<Issue>) -> Vec<String> {
    if values.len() > 64 {
        issues.push(Issue::new(path, "At most 64 paths are supported."));
        return Vec::new();
    }
    let mut out = Vec::new();
    for (index, value) in values.iter().enumerate() {
        if let Some(resolved) = project_path(value, &format!("{path}[{index}]"), issues) {
            out.push(resolved);
        }
    }
    out
}

fn valid_library_name(name: &str) -> bool {
    if name.is_empty() || name.len() > 40 {
        return false;
    }
    let mut chars = name.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    first.is_ascii_alphanumeric()
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn valid_define(value: &str) -> bool {
    let (name, rest) = match value.split_once('=') {
        Some((name, rest)) => (name, Some(rest)),
        None => (value, None),
    };
    let mut chars = name.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    let name_ok = (first.is_ascii_alphabetic() || first == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_');
    let value_ok = rest
        .map(|value| !value.chars().any(|c| c.is_whitespace() || c.is_control()))
        .unwrap_or(true);
    name_ok && value_ok
}

fn valid_run_arg(value: &str) -> bool {
    !value.is_empty() && value.len() <= 200 && !value.chars().any(char::is_control)
}

fn relative_from(dir: &str, target: &str) -> String {
    let from: Vec<&str> = dir.split('/').filter(|part| !part.is_empty()).collect();
    let to: Vec<&str> = target.split('/').filter(|part| !part.is_empty()).collect();
    let mut shared = 0;
    while shared < from.len() && shared < to.len() && from[shared] == to[shared] {
        shared += 1;
    }
    let mut parts: Vec<String> = from[shared..].iter().map(|_| "..".to_string()).collect();
    parts.extend(to[shared..].iter().map(|part| part.to_string()));
    if parts.is_empty() {
        ".".to_string()
    } else {
        parts.join("/")
    }
}

fn directory_of(path: &str) -> String {
    path.rsplit_once('/')
        .map(|(dir, _)| dir.to_string())
        .unwrap_or_default()
}

pub fn plan(raw: &str) -> Result<Plan, String> {
    let input: RawManifest =
        serde_json::from_str(raw).map_err(|error| format!("Invalid build manifest: {error}"))?;
    let mut issues = Vec::new();

    if let Some(version) = input.version {
        if version != 1 {
            issues.push(Issue::new(
                "version",
                "Unsupported manifest version; expected 1.",
            ));
        }
    } else {
        issues.push(Issue::new("version", "A version is required."));
    }
    let language = input
        .language
        .as_deref()
        .and_then(Language::parse)
        .ok_or_else(|| {
            "Invalid build manifest: language must be c, python, node or rust.".to_string()
        })?;

    let kind = match input.kind.as_deref() {
        None | Some("executable") => "executable",
        Some("shared") => "shared",
        Some(other) => {
            return Err(format!(
                "Invalid build manifest: kind \"{other}\" must be executable or shared."
            ))
        }
    };

    let include_dirs = path_list(&input.include_dirs, "includeDirs", &mut issues);

    let mut defines = Vec::new();
    for (index, value) in input.defines.iter().enumerate() {
        if valid_define(value) {
            defines.push(value.clone());
        } else {
            issues.push(Issue::new(
                format!("defines[{index}]"),
                "Defines must look like NAME or NAME=value.",
            ));
        }
    }

    let mut link_libraries = Vec::new();
    for (index, value) in input.link_libraries.iter().enumerate() {
        if valid_library_name(value) {
            link_libraries.push(value.clone());
        } else {
            issues.push(Issue::new(
                format!("linkLibraries[{index}]"),
                "Use a bare library name such as m or sqlite3.",
            ));
        }
    }

    let mut libraries: Vec<(String, Vec<String>, Vec<String>)> = Vec::new();
    let mut names = BTreeSet::new();
    if input.libraries.len() > 16 {
        issues.push(Issue::new(
            "libraries",
            "At most 16 shared libraries are supported.",
        ));
    } else {
        for (index, library) in input.libraries.iter().enumerate() {
            let base = format!("libraries[{index}]");
            let Some(name) = library.name.as_deref().map(str::trim) else {
                issues.push(Issue::new(
                    format!("{base}.name"),
                    "A library name is required.",
                ));
                continue;
            };
            if !valid_library_name(name) {
                issues.push(Issue::new(
                    format!("{base}.name"),
                    "Use 1–40 letters, digits, underscores or dashes.",
                ));
                continue;
            }
            if !names.insert(name.to_string()) {
                issues.push(Issue::new(
                    format!("{base}.name"),
                    format!("Duplicate library \"{name}\"."),
                ));
                continue;
            }
            let sources = path_list(&library.sources, &format!("{base}.sources"), &mut issues);
            if sources.is_empty() {
                issues.push(Issue::new(
                    format!("{base}.sources"),
                    "A shared library needs at least one source file.",
                ));
                continue;
            }
            let includes = path_list(
                &library.include_dirs,
                &format!("{base}.includeDirs"),
                &mut issues,
            );
            libraries.push((name.to_string(), sources, includes));
        }
    }

    let mut run_args = Vec::new();
    if input.run_args.len() > 16 {
        issues.push(Issue::new(
            "runArgs",
            "At most 16 run arguments are supported.",
        ));
    } else {
        for (index, value) in input.run_args.iter().enumerate() {
            if valid_run_arg(value) {
                run_args.push(value.clone());
            } else {
                issues.push(Issue::new(
                    format!("runArgs[{index}]"),
                    "Arguments must be non-empty strings without control characters.",
                ));
            }
        }
    }

    let mut entry = None;
    let mut sources = Vec::new();
    match language {
        Language::C => {
            sources = path_list(&input.sources, "sources", &mut issues);
            if sources.is_empty() {
                issues.push(Issue::new(
                    "sources",
                    "A C build needs at least one source file.",
                ));
            }
        }
        Language::Python | Language::Node => match input.entry.as_deref() {
            Some(value) => entry = project_path(value, "entry", &mut issues),
            None => issues.push(Issue::new("entry", "An entry file is required.")),
        },
        Language::Rust => {}
    }

    let default_output = if kind == "shared" {
        format!("{LIBRARY_DIR}/libapp.so")
    } else {
        "build/app".to_string()
    };
    let output = match input.output.as_deref() {
        None => Some(default_output),
        Some(value) => match project_path(value, "output", &mut issues) {
            Some(resolved) if resolved.starts_with("build/") => Some(resolved),
            Some(_) => {
                issues.push(Issue::new(
                    "output",
                    "Build output must stay inside build/.",
                ));
                None
            }
            None => None,
        },
    };

    if !issues.is_empty() {
        return Err(issues
            .iter()
            .map(Issue::render)
            .collect::<Vec<_>>()
            .join("; "));
    }
    let output = output.ok_or_else(|| "Invalid build manifest: missing output.".to_string())?;

    let mut steps = Vec::new();
    let mut run = None;
    let mut library_dir = None;

    match language {
        Language::C => {
            library_dir = Some(LIBRARY_DIR.to_string());
            let mut include_args = Vec::new();
            for dir in &include_dirs {
                include_args.push("-I".to_string());
                include_args.push(dir.clone());
            }
            let mut define_args = Vec::new();
            for define in &defines {
                define_args.push("-D".to_string());
                define_args.push(define.clone());
            }

            for (name, library_sources, library_includes) in &libraries {
                let mut args = vec!["-shared".to_string(), "-fPIC".to_string()];
                let mut combined = include_dirs.clone();
                for dir in library_includes {
                    if !combined.contains(dir) {
                        combined.push(dir.clone());
                    }
                }
                for dir in &combined {
                    args.push("-I".to_string());
                    args.push(dir.clone());
                }
                args.extend(define_args.iter().cloned());
                args.push("-o".to_string());
                args.push(format!("{LIBRARY_DIR}/lib{name}.so"));
                args.extend(library_sources.iter().cloned());
                steps.push(Step {
                    label: format!("Build lib{name}.so"),
                    args,
                });
            }

            let mut args = Vec::new();
            if kind == "shared" {
                args.push("-shared".to_string());
                args.push("-fPIC".to_string());
            }
            args.extend(include_args);
            args.extend(define_args);
            args.push("-o".to_string());
            args.push(output.clone());
            args.extend(sources);
            args.push("-L".to_string());
            args.push(LIBRARY_DIR.to_string());
            for (name, _, _) in &libraries {
                args.push(format!("-l{name}"));
            }
            for library in &link_libraries {
                args.push(format!("-l{library}"));
            }
            let rpath = relative_from(&directory_of(&output), LIBRARY_DIR);
            args.push(format!("-Wl,-rpath,$ORIGIN/{rpath}"));
            steps.push(Step {
                label: if kind == "shared" {
                    "Link shared library".to_string()
                } else {
                    "Compile and link".to_string()
                },
                args,
            });

            if kind == "executable" {
                let mut env = BTreeMap::new();
                env.insert("LD_LIBRARY_PATH".to_string(), LIBRARY_DIR.to_string());
                run = Some(RunSpec {
                    kind: RunKind::Artifact,
                    args: run_args,
                    env,
                });
            }
        }
        Language::Python | Language::Node => {
            let kind = if language == Language::Python {
                RunKind::Python
            } else {
                RunKind::Node
            };
            run = Some(RunSpec {
                kind,
                args: run_args,
                env: BTreeMap::new(),
            });
        }
        Language::Rust => {
            run = Some(RunSpec {
                kind: RunKind::Cargo,
                args: run_args,
                env: BTreeMap::new(),
            });
        }
    }

    Ok(Plan {
        language,
        entry,
        output: Some(output),
        library_dir,
        steps,
        run,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const C_MANIFEST: &str = r#"{
        "version": 1,
        "language": "c",
        "sources": ["src/main.c"],
        "includeDirs": ["lib"],
        "libraries": [{ "name": "greeter", "sources": ["lib/greeter.c"], "includeDirs": ["lib"] }],
        "output": "build/app"
    }"#;

    #[test]
    fn plans_libraries_and_an_rpath_link() {
        let plan = plan(C_MANIFEST).unwrap();
        assert_eq!(plan.language, Language::C);
        assert_eq!(plan.steps.len(), 2);
        assert!(plan.steps[0]
            .args
            .contains(&"build/lib/libgreeter.so".to_string()));
        assert!(plan.steps[0].args.contains(&"-shared".to_string()));
        assert!(plan.steps[1].args.contains(&"-lgreeter".to_string()));
        assert!(plan.steps[1]
            .args
            .contains(&"-Wl,-rpath,$ORIGIN/lib".to_string()));
        assert_eq!(plan.output.as_deref(), Some("build/app"));
        assert_eq!(plan.library_dir.as_deref(), Some(LIBRARY_DIR));
        let run = plan.run.unwrap();
        assert_eq!(run.kind, RunKind::Artifact);
        assert_eq!(
            run.env.get("LD_LIBRARY_PATH").map(String::as_str),
            Some(LIBRARY_DIR)
        );
    }

    #[test]
    fn keeps_rpath_relative_for_nested_outputs() {
        let plan = plan(
            r#"{ "version": 1, "language": "c", "sources": ["main.c"], "output": "build/bin/app" }"#,
        )
        .unwrap();
        assert!(plan.steps[0]
            .args
            .contains(&"-Wl,-rpath,$ORIGIN/../lib".to_string()));
    }

    #[test]
    fn rejects_escaping_paths_and_outputs() {
        assert!(plan(
            r#"{ "version": 1, "language": "c", "sources": ["../main.c"], "output": "dist/app" }"#
        )
        .is_err());
        assert!(plan(
            r#"{ "version": 1, "language": "c", "sources": ["main.c"], "output": "../app" }"#
        )
        .is_err());
    }

    #[test]
    fn rejects_bad_library_names_and_duplicates() {
        let error = plan(
            r#"{
                "version": 1, "language": "c", "sources": ["main.c"],
                "libraries": [
                    { "name": "-lm", "sources": ["a.c"] },
                    { "name": "twice", "sources": ["b.c"] },
                    { "name": "twice", "sources": ["c.c"] }
                ]
            }"#,
        )
        .unwrap_err();
        assert!(error.contains("libraries[0].name"));
        assert!(error.contains("Duplicate library"));
    }

    #[test]
    fn requires_a_version_and_language() {
        assert!(plan("{}").is_err());
        assert!(plan(r#"{ "version": 2, "language": "c", "sources": ["m.c"] }"#).is_err());
        assert!(plan(r#"{ "version": 1, "language": "jai" }"#).is_err());
    }

    #[test]
    fn plans_scripts_and_cargo() {
        let python =
            plan(r#"{ "version": 1, "language": "python", "entry": "tools/report.py" }"#).unwrap();
        assert_eq!(python.run.unwrap().kind, RunKind::Python);
        assert!(python.steps.is_empty());

        let node = plan(r#"{ "version": 1, "language": "node", "entry": "index.js" }"#).unwrap();
        assert_eq!(node.run.unwrap().kind, RunKind::Node);

        let rust = plan(r#"{ "version": 1, "language": "rust" }"#).unwrap();
        assert_eq!(rust.run.unwrap().kind, RunKind::Cargo);
    }

    #[test]
    fn shared_kind_has_no_run_step() {
        let plan =
            plan(r#"{ "version": 1, "language": "c", "kind": "shared", "sources": ["lib.c"] }"#)
                .unwrap();
        assert_eq!(plan.output.as_deref(), Some("build/lib/libapp.so"));
        assert!(plan.run.is_none());
        assert!(plan.steps[0].args.contains(&"-shared".to_string()));
    }
}
