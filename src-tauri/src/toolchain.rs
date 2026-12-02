use std::path::PathBuf;
use std::sync::Mutex;

use serde::Serialize;
use tauri::State;

use crate::paths::normalize_rel;
use crate::project::{self, Project, ProjectType};
use crate::toolchains::catalog::Catalog;
use crate::toolchains::install::Installer;
use crate::toolchains::manifest;

pub struct AppState {
    pub toolchain_root: PathBuf,
    pub project_root: PathBuf,
    pub project_index: PathBuf,
    pub catalog: Catalog,
    pub installer: Installer,
    pub running_process: Mutex<Option<u32>>,
}

#[derive(Serialize)]
pub struct ToolchainEntry {
    pub id: String,
    pub label: String,
    pub language: String,
    pub version: String,
    pub installed: bool,
}

#[tauri::command]
pub fn toolchains_list(state: State<'_, AppState>) -> Result<Vec<ToolchainEntry>, String> {
    let catalog = &state.catalog;
    let installer = &state.installer;
    Ok(catalog
        .entries()
        .iter()
        .map(|entry| ToolchainEntry {
            id: entry.id.clone(),
            label: entry.label.clone(),
            language: entry.language.clone(),
            version: entry.version.clone(),
            installed: installer.is_installed(&entry.id),
        })
        .collect())
}

#[tauri::command]
pub fn toolchain_install(
    state: State<'_, AppState>,
    id: String,
) -> Result<String, String> {
    let entry = state
        .catalog
        .find(&id)
        .ok_or_else(|| format!("Unknown toolchain: {id}"))?
        .clone();
    let bytes = crate::toolchains::install::Installer::download(&entry)?;
    let report = state.installer.install(&entry, &bytes)?;
    let mut output = format!("Installed {} to {}\n", entry.label, report.install_dir.display());
    for (name, path) in &report.binary_paths {
        output.push_str(&format!("  {name}: {}\n", path.display()));
    }
    Ok(output)
}

#[tauri::command]
pub fn toolchain_remove(state: State<'_, AppState>, id: String) -> Result<String, String> {
    state.installer.remove(&id)?;
    Ok(format!("Removed {id}."))
}

#[tauri::command]
pub fn toolchain_run(
    state: State<'_, AppState>,
    id: String,
    args: Vec<String>,
) -> Result<String, String> {
    let entry = state
        .catalog
        .find(&id)
        .ok_or_else(|| format!("Unknown toolchain: {id}"))?
        .clone();
    let binary = entry
        .binaries
        .values()
        .next()
        .ok_or("No binary defined.")?;
    let program = state.installer.install_dir(&id).join(binary);
    if !program.exists() {
        return Err(format!("Toolchain {id} is not installed."));
    }
    let result = crate::toolchains::exec::run(
        &program,
        &args,
        &state.project_root,
        &[],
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
        return Err("Timed out.".to_string());
    }
    Ok(output)
}

#[tauri::command]
pub fn toolchain_stop(state: State<'_, AppState>) -> Result<(), String> {
    let mut guard = state.running_process.lock().map_err(|e| e.to_string())?;
    if let Some(pid) = guard.take() {
        #[cfg(unix)]
        {
            let _ = std::process::Command::new("kill")
                .arg(pid.to_string())
                .output();
        }
    }
    Ok(())
}

#[tauri::command]
pub fn project_build(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<String, String> {
    let project = project::find_project(&state.project_index, &project_id)
        .ok_or_else(|| format!("Project {project_id} not found."))?;
    project::build_project(&project, &state.toolchain_root)
}

#[tauri::command]
pub fn project_run(
    state: State<'_, AppState>,
    project_id: String,
    args: Vec<String>,
) -> Result<String, String> {
    let project = project::find_project(&state.project_index, &project_id)
        .ok_or_else(|| format!("Project {project_id} not found."))?;
    let plan = project::plan_build(&project)?;
    let env = plan.run.map(|r| r.env).unwrap_or_default();
    let _ = env;
    project::run_project(&project, &args)
}

#[tauri::command]
pub fn project_stop(state: State<'_, AppState>) -> Result<(), String> {
    let mut guard = state.running_process.lock().map_err(|e| e.to_string())?;
    if let Some(pid) = guard.take() {
        #[cfg(unix)]
        {
            let _ = std::process::Command::new("kill")
                .arg(pid.to_string())
                .output();
        }
    }
    Ok(())
}

#[tauri::command]
pub fn project_plan(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<String, String> {
    let project = project::find_project(&state.project_index, &project_id)
        .ok_or_else(|| format!("Project {project_id} not found."))?;
    let plan = project::plan_build(&project)?;
    let mut output = String::new();
    output.push_str(&format!("Language: {}\n", plan.language.as_str()));
    if let Some(entry) = &plan.entry {
        output.push_str(&format!("Entry: {entry}\n"));
    }
    if let Some(output_path) = &plan.output {
        output.push_str(&format!("Output: {output_path}\n"));
    }
    if let Some(lib_dir) = &plan.library_dir {
        output.push_str(&format!("Library dir: {lib_dir}\n"));
    }
    for step in &plan.steps {
        output.push_str(&format!("\n# {}\n", step.label));
        for arg in &step.args {
            output.push_str(&format!("  {arg}\n"));
        }
    }
    if let Some(run) = &plan.run {
        output.push_str(&format!("\nRun: {:?}\n", run.kind));
        for (k, v) in &run.env {
            output.push_str(&format!("  {k}={v}\n"));
        }
    }
    Ok(output)
}

#[tauri::command]
pub fn project_read_manifest(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<String, String> {
    let project = project::find_project(&state.project_index, &project_id)
        .ok_or_else(|| format!("Project {project_id} not found."))?;
    project::read_manifest(&project)
}

#[tauri::command]
pub fn project_write_manifest(
    state: State<'_, AppState>,
    project_id: String,
    content: String,
) -> Result<(), String> {
    let project = project::find_project(&state.project_index, &project_id)
        .ok_or_else(|| format!("Project {project_id} not found."))?;
    // Validate before writing
    manifest::plan(&content)?;
    project::write_manifest(&project, &content)
}

#[tauri::command]
pub fn project_create(
    state: State<'_, AppState>,
    name: String,
    project_type: String,
) -> Result<String, String> {
    let pt = ProjectType::from_str(&project_type)
        .ok_or_else(|| format!("Unknown project type: {project_type}"))?;
    let project = project::create_project(&state.project_root, &state.project_index, &name, pt)?;
    project::scaffold_project(&project)?;
    serde_json::to_string(&project).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn project_list(state: State<'_, AppState>) -> Result<Vec<Project>, String> {
    Ok(project::list_projects(&state.project_index))
}

#[tauri::command]
pub fn project_delete(state: State<'_, AppState>, project_id: String) -> Result<(), String> {
    project::delete_project(&state.project_index, &project_id)
}

// Helper to validate a relative path string coming from the WebView.
#[allow(dead_code)]
pub fn validate_path(value: &str) -> Result<String, String> {
    normalize_rel(value)
}
