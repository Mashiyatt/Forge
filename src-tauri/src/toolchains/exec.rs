use std::collections::BTreeMap;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use crate::toolchains::manifest::ToolchainManifest;

#[derive(Debug, Clone)]
pub struct ExecResult {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
    pub duration_ms: u64,
}

pub fn run_command(
    program: &str,
    args: &[&str],
    env: &BTreeMap<String, String>,
    cwd: Option<&str>,
    timeout: Duration,
) -> Result<ExecResult, String> {
    let start = Instant::now();
    let mut cmd = Command::new(program);
    cmd.args(args);
    for (k, v) in env {
        cmd.env(k, v);
    }
    if let Some(c) = cwd {
        cmd.current_dir(c);
    }
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());

    let mut child = cmd.spawn().map_err(|e| format!("spawn failed: {e}"))?;
    let timeout_result = wait_with_timeout(&mut child, timeout);
    let duration_ms = start.elapsed().as_millis() as u64;

    match timeout_result {
        Ok(status) => {
            let stdout = read_pipe(child.stdout.take());
            let stderr = read_pipe(child.stderr.take());
            Ok(ExecResult {
                exit_code: status.code().unwrap_or(-1),
                stdout,
                stderr,
                duration_ms,
            })
        }
        Err(e) => {
            let _ = child.kill();
            Err(e)
        }
    }
}

fn wait_with_timeout(
    child: &mut std::process::Child,
    timeout: Duration,
) -> Result<std::process::ExitStatus, String> {
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status),
            Ok(None) => {
                if start.elapsed() >= timeout {
                    return Err(format!("timed out after {}ms", timeout.as_millis()));
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(e) => return Err(format!("wait failed: {e}")),
        }
    }
}

fn read_pipe(pipe: Option<std::process::ChildStdout>) -> String {
    use std::io::Read;
    let mut buf = String::new();
    if let Some(mut p) = pipe {
        let _ = p.read_to_string(&mut buf);
    }
    buf
}

pub fn resolve_ld_library_path(
    toolchain: &ToolchainManifest,
    extra: &BTreeMap<String, String>,
) -> BTreeMap<String, String> {
    let mut env = extra.clone();
    let mut paths: Vec<String> = Vec::new();
    if let Some(p) = env.get("LD_LIBRARY_PATH") {
        paths.push(p.clone());
    }
    paths.push(format!("{}/lib", toolchain.install_dir));
    env.insert("LD_LIBRARY_PATH".to_string(), paths.join(":"));
    env
}
