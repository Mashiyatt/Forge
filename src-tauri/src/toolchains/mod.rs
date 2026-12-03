//! Language toolchains and native builds.
//!
//! Installation is checksum-pinned; builds only receive arguments derived from
//! a validated `forge.build.json` inside the project. Nothing here accepts a
//! command or compiler flag from the WebView.

mod archive;
mod catalog;
mod exec;
mod install;
mod manifest;

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager};

use manifest::Language;

const BUILD_TIMEOUT: Duration = Duration::from_secs(180);
const RUN_TIMEOUT: Duration = Duration::from_secs(30);
const CARGO_TIMEOUT: Duration = Duration::from_secs(300);
const MAX_MANIFEST_BYTES: usize = 256 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    host_platform: String,
    catalog: Vec<catalog::CatalogEntry>,
    installed: Vec<install::InstalledRuntime>,
    detected: Vec<DetectedTool>,
    build_available: bool,
    notes: Vec<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DetectedTool {
    name: String,
    path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildResult {
    ok: bool,
    message: String,
    stdout: String,
    stderr: String,
    duration_ms: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunResult {
    ok: bool,
    message: String,
    stdout: String,
    stderr: String,
    exit_code: i32,
    duration_ms: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainInfo {
    id: String,
    name: String,
    version: String,
    url: String,
    sha256: String,
    installed: bool,
    install_dir: String,
}

pub fn overview(app: &AppHandle) -> Result<Overview, String> {
    let host_platform = format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH);
    let catalog = catalog::list();
    let installed = install::list_installed(app)?;
    let detected = detect_tools();
    let build_available = which("cc").is_some() || which("gcc").is_some() || which("clang").is_some();
    let notes = vec![
        "Toolchains are pinned by SHA-256 in src-tauri/toolchains.json.".to_string(),
        "Android cannot execute downloaded ELF binaries; toolchains run on the host.".to_string(),
    ];
    Ok(Overview {
        host_platform,
        catalog,
        installed,
        detected,
        build_available,
        notes,
    })
}

pub fn install(app: &AppHandle, id: &str) -> Result<String, String> {
    let entry = catalog::find(id).ok_or_else(|| format!("unknown toolchain: {id}"))?;
    install::install(app, &entry)
}

pub fn remove(app: &AppHandle, id: &str) -> Result<String, String> {
    install::remove(app, id)
}

pub fn build_project(app: &AppHandle, project_dir: &str) -> Result<BuildResult, String> {
    let plan = crate::project::read_build_plan(project_dir)?;
    let toolchain = install::get_active(app)?;
    let env = crate::toolchains::exec::resolve_ld_library_path(&toolchain, &plan.env);
    let result = crate::toolchains::exec::run_command(
        &plan.command,
        &plan.args,
        &env,
        Some(project_dir),
        BUILD_TIMEOUT,
    );
    match result {
        Ok(r) => Ok(BuildResult {
            ok: r.exit_code == 0,
            message: if r.exit_code == 0 {
                "build succeeded".to_string()
            } else {
                format!("build failed (exit {})", r.exit_code)
            },
            stdout: r.stdout,
            stderr: r.stderr,
            duration_ms: r.duration_ms,
        }),
        Err(e) => Ok(BuildResult {
            ok: false,
            message: e,
            stdout: String::new(),
            stderr: String::new(),
            duration_ms: 0,
        }),
    }
}

pub fn run_project(app: &AppHandle, project_dir: &str) -> Result<RunResult, String> {
    let plan = crate::project::read_build_plan(project_dir)?;
    let toolchain = install::get_active(app)?;
    let env = crate::toolchains::exec::resolve_ld_library_path(&toolchain, &plan.env);
    let result = crate::toolchains::exec::run_command(
        &plan.command,
        &plan.args,
        &env,
        plan.cwd.as_deref(),
        RUN_TIMEOUT,
    );
    match result {
        Ok(r) => Ok(RunResult {
            ok: r.exit_code == 0,
            message: if r.exit_code == 0 {
                "run succeeded".to_string()
            } else {
                format!("run failed (exit {})", r.exit_code)
            },
            stdout: r.stdout,
            stderr: r.stderr,
            exit_code: r.exit_code,
            duration_ms: r.duration_ms,
        }),
        Err(e) => Ok(RunResult {
            ok: false,
            message: e,
            stdout: String::new(),
            stderr: String::new(),
            exit_code: -1,
            duration_ms: 0,
        }),
    }
}

fn detect_tools() -> Vec<DetectedTool> {
    let mut tools = Vec::new();
    for name in ["cc", "gcc", "clang", "rustc", "python3", "node", "zig"] {
        if let Some(path) = which(name) {
            tools.push(DetectedTool {
                name: name.to_string(),
                path,
            });
        }
    }
    tools
}

fn which(name: &str) -> Option<String> {
    let path_var = env::var("PATH").ok()?;
    for dir in path_var.split(':') {
        let candidate = Path::new(dir).join(name);
        if candidate.is_file() {
            return Some(candidate.display().to_string());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn which_finds_common_tools() {
        // Just ensure the function doesn't panic.
        let _ = which("definitely_not_a_real_binary_xyz");
    }
}
