use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::paths::normalize_rel;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ProjectType {
    Website,
    Webapp,
    Cli,
    Extension,
    Api,
    Script,
    Code,
}

impl ProjectType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Website => "website",
            Self::Webapp => "webapp",
            Self::Cli => "cli",
            Self::Extension => "extension",
            Self::Api => "api",
            Self::Script => "script",
            Self::Code => "code",
        }
    }

    pub fn from_str(value: &str) -> Option<Self> {
        match value {
            "website" => Some(Self::Website),
            "webapp" => Some(Self::Webapp),
            "cli" => Some(Self::Cli),
            "extension" => Some(Self::Extension),
            "api" => Some(Self::Api),
            "script" => Some(Self::Script),
            "code" => Some(Self::Code),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub project_type: ProjectType,
    pub root: PathBuf,
    pub created_at: u64,
    pub updated_at: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct ProjectIndex {
    pub projects: Vec<Project>,
}

impl ProjectIndex {
    pub fn load(path: &Path) -> Self {
        if let Ok(text) = fs::read_to_string(path) {
            serde_json::from_str(&text).unwrap_or_default()
        } else {
            Self::default()
        }
    }

    pub fn save(&self, path: &Path) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)
                .map_err(|error| format!("Could not create {}: {error}", parent.display()))?;
        }
        let text = serde_json::to_string_pretty(self)
            .map_err(|error| format!("Could not serialize projects: {error}"))?;
        fs::write(path, text)
            .map_err(|error| format!("Could not write {}: {error}", path.display()))
    }
}

pub fn create_project(
    root: &Path,
    index_path: &Path,
    name: &str,
    project_type: ProjectType,
) -> Result<Project, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Project name must not be empty.".to_string());
    }
    if trimmed.len() > 64 {
        return Err("Project name must be at most 64 characters.".to_string());
    }
    let mut index = ProjectIndex::load(index_path);
    let id = format!(
        "{}-{}",
        project_type.as_str(),
        index.projects.len() + 1
    );
    let project_root = root.join(&id);
    fs::create_dir_all(&project_root)
        .map_err(|error| format!("Could not create project directory: {error}"))?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    let project = Project {
        id,
        name: trimmed.to_string(),
        project_type,
        root: project_root,
        created_at: now,
        updated_at: now,
    };
    index.projects.push(project.clone());
    index.save(index_path)?;
    Ok(project)
}

pub fn list_projects(index_path: &Path) -> Vec<Project> {
    ProjectIndex::load(index_path).projects
}

pub fn find_project(index_path: &Path, id: &str) -> Option<Project> {
    ProjectIndex::load(index_path)
        .projects
        .into_iter()
        .find(|project| project.id == id)
}

pub fn update_project(index_path: &Path, project: &Project) -> Result<(), String> {
    let mut index = ProjectIndex::load(index_path);
    if let Some(existing) = index.projects.iter_mut().find(|p| p.id == project.id) {
        *existing = project.clone();
        index.save(index_path)
    } else {
        Err(format!("Project {} not found.", project.id))
    }
}

pub fn delete_project(index_path: &Path, id: &str) -> Result<(), String> {
    let mut index = ProjectIndex::load(index_path);
    let position = index
        .projects
        .iter()
        .position(|project| project.id == id)
        .ok_or_else(|| format!("Project {id} not found."))?;
    let project = index.projects.remove(position);
    if project.root.exists() {
        let _ = fs::remove_dir_all(&project.root);
    }
    index.save(index_path)
}

pub fn scaffold_project(project: &Project) -> Result<(), String> {
    match project.project_type {
        ProjectType::Website | ProjectType::Webapp => {
            let src = project.root.join("src");
            fs::create_dir_all(&src)
                .map_err(|error| format!("Could not scaffold: {error}"))?;
            fs::write(project.root.join("index.html"), "<!DOCTYPE html>\n<html>\n<body>\n</body>\n</html>\n")
                .map_err(|error| format!("Could not scaffold: {error}"))?;
        }
        ProjectType::Cli | ProjectType::Api | ProjectType::Script => {
            let src = project.root.join("src");
            fs::create_dir_all(&src)
                .map_err(|error| format!("Could not scaffold: {error}"))?;
        }
        ProjectType::Code => {
            let src = project.root.join("src");
            fs::create_dir_all(&src)
                .map_err(|error| format!("Could not scaffold: {error}"))?;
            fs::write(
                project.root.join("forge.build.json"),
                r#"{
  "version": 1,
  "language": "c",
  "sources": ["src/main.c"],
  "output": "build/app"
}"#,
            )
            .map_err(|error| format!("Could not scaffold: {error}"))?;
            fs::write(
                project.root.join("src/main.c"),
                "#include <stdio.h>\n\nint main(void) {\n    puts(\"Hello from Forge\");\n    return 0;\n}\n",
            )
            .map_err(|error| format!("Could not scaffold: {error}"))?;
        }
        ProjectType::Extension => {
            let src = project.root.join("src");
            fs::create_dir_all(&src)
                .map_err(|error| format!("Could not scaffold: {error}"))?;
        }
    }
    Ok(())
}

pub fn read_manifest(project: &Project) -> Result<String, String> {
    let path = project.root.join("forge.build.json");
    if !path.exists() {
        return Err("No forge.build.json found.".to_string());
    }
    fs::read_to_string(&path)
        .map_err(|error| format!("Could not read manifest: {error}"))
}

pub fn write_manifest(project: &Project, content: &str) -> Result<(), String> {
    let path = project.root.join("forge.build.json");
    fs::write(&path, content)
        .map_err(|error| format!("Could not write manifest: {error}"))
}

pub fn plan_build(project: &Project) -> Result<crate::toolchains::manifest::Plan, String> {
    let raw = read_manifest(project)?;
    crate::toolchains::manifest::plan(&raw)
}

pub fn build_project(
    project: &Project,
    toolchain_root: &Path,
) -> Result<String, String> {
    let plan = plan_build(project)?;
    let mut output = String::new();
    for step in &plan.steps {
        output.push_str(&format!("# {}\n", step.label));
        let (program, args) = resolve_compiler(&plan.language, toolchain_root)?;
        let mut full_args = step.args.clone();
        let mut env = Vec::new();
        let cwd = project.root.clone();
        if let Some(dir) = &plan.library_dir {
            let lib_dir = project.root.join(dir);
            fs::create_dir_all(&lib_dir)
                .map_err(|error| format!("Could not create {}: {error}", lib_dir.display()))?;
            env.push(("LD_LIBRARY_PATH".to_string(), lib_dir.display().to_string()));
        }
        let result = crate::toolchains::exec::run(
            &program,
            &full_args,
            &cwd,
            &env,
            std::time::Duration::from_secs(300),
        )?;
        if let Some(code) = result.exit_code {
            output.push_str(&format!("exit code: {code}\n"));
        }
        if !result.stdout.is_empty() {
            output.push_str(&result.stdout);
            output.push('\n');
        }
        if !result.stderr.is_empty() {
            output.push_str(&result.stderr);
            output.push('\n');
        }
        if result.timed_out {
            return Err(format!("Build timed out: {}", step.label));
        }
        if result.exit_code != Some(0) {
            return Err(format!("Build failed: {}", step.label));
        }
        // Suppress unused warning for toolchain_root in non-c paths
        let _ = toolchain_root;
    }
    Ok(output)
}

fn resolve_compiler(
    language: &crate::toolchains::manifest::Language,
    toolchain_root: &Path,
) -> Result<(PathBuf, Vec<String>), String> {
    match language {
        crate::toolchains::manifest::Language::C => {
            // Prefer zig from installed toolchains
            let zig_path = toolchain_root
                .join("zig-0.17")
                .join("zig");
            if zig_path.exists() {
                let mut args = vec!["cc".to_string()];
                Ok((zig_path, args))
            } else {
                Ok((PathBuf::from("cc"), Vec::new()))
            }
        }
        _ => Err("No compiler for this language.".to_string()),
    }
}

pub fn run_project(project: &Project, args: &[String]) -> Result<String, String> {
    let plan = plan_build(project)?;
    let run_spec = plan.run.ok_or("No run step defined.")?;
    let output_path = plan.output.unwrap_or_else(|| "build/app".to_string());
    let full_path = project.root.join(&output_path);
    if !full_path.exists() {
        return Err(format!("Build output not found: {}", full_path.display()));
    }
    let mut env: Vec<(String, String)> = run_spec
        .env
        .iter()
        .map(|(k, v)| (k.clone(), project.root.join(v).display().to_string()))
        .collect();
    // Resolve LD_LIBRARY_PATH to absolute path
    for (k, v) in &mut env {
        if k == "LD_LIBRARY_PATH" {
            *v = project.root.join(v).display().to_string();
        }
    }
    let result = crate::toolchains::exec::run(
        &full_path,
        args,
        &project.root,
        &env,
        std::time::Duration::from_secs(60),
    )?;
    let mut output = String::new();
    if let Some(code) = result.exit_code {
        output.push_str(&format!("exit code: {code}\n"));
    }
    if !result.stdout.is_empty() {
        output.push_str(&result.stdout);
    }
    if !result.stderr.is_empty() {
        output.push_str(&result.stderr);
    }
    if result.timed_out {
        return Err("Run timed out.".to_string());
    }
    Ok(output)
}

pub fn stop_project(_project: &Project) -> Result<(), String> {
    Ok(())
}

#[derive(Serialize)]
pub struct ToolchainInfo {
    pub id: String,
    pub label: String,
    pub language: String,
    pub version: String,
    pub installed: bool,
}

pub fn list_toolchains(
    catalog: &crate::toolchains::catalog::Catalog,
    installer: &crate::toolchains::install::Installer,
) -> Vec<ToolchainInfo> {
    catalog
        .entries()
        .iter()
        .map(|entry| ToolchainInfo {
            id: entry.id.clone(),
            label: entry.label.clone(),
            language: entry.language.clone(),
            version: entry.version.clone(),
            installed: installer.is_installed(&entry.id),
        })
        .collect()
}

pub fn _unused_btreemap() -> BTreeMap<String, String> {
    BTreeMap::new()
}
