use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const MAX_CAPTURE: usize = 64 * 1024;
const POLL_INTERVAL: Duration = Duration::from_millis(25);

#[derive(Debug)]
pub struct Captured {
    pub exit_code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
    pub timed_out: bool,
}

fn read_capped<R: Read>(reader: Option<R>) -> String {
    let Some(mut stream) = reader else {
        return String::new();
    };
    let mut collected = Vec::new();
    let mut buffer = [0u8; 8192];
    let mut truncated = false;
    loop {
        match stream.read(&mut buffer) {
            Ok(0) => break,
            Ok(count) => {
                let room = MAX_CAPTURE.saturating_sub(collected.len());
                collected.extend_from_slice(&buffer[..count.min(room)]);
                if collected.len() >= MAX_CAPTURE {
                    truncated = true;
                }
            }
            Err(_) => break,
        }
    }
    let mut text = String::from_utf8_lossy(&collected).to_string();
    if truncated {
        text.push_str("\n… output truncated …");
    }
    text
}

pub fn run(
    program: &Path,
    args: &[String],
    cwd: &Path,
    env: &[(String, String)],
    timeout: Duration,
) -> Result<Captured, String> {
    let mut command = Command::new(program);
    command
        .args(args)
        .current_dir(cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env_remove("LD_PRELOAD")
        .env_remove("LD_LIBRARY_PATH");
    for (key, value) in env {
        command.env(key, value);
    }

    let mut child = command
        .spawn()
        .map_err(|error| format!("Could not start {}: {error}", program.display()))?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let stdout_thread = thread::spawn(move || read_capped(stdout));
    let stderr_thread = thread::spawn(move || read_capped(stderr));

    let started = Instant::now();
    let mut timed_out = false;
    let exit_code = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status.code(),
            Ok(None) => {
                if started.elapsed() >= timeout {
                    timed_out = true;
                    let _ = child.kill();
                    let _ = child.wait();
                    break None;
                }
                thread::sleep(POLL_INTERVAL);
            }
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("Could not wait for {}: {error}", program.display()));
            }
        }
    };

    let stdout = stdout_thread.join().unwrap_or_default();
    let stderr = stderr_thread.join().unwrap_or_default();
    Ok(Captured {
        exit_code,
        stdout,
        stderr,
        timed_out,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn arg(value: &str) -> String {
        value.to_string()
    }

    #[cfg(unix)]
    #[test]
    fn captures_output_and_exit_codes() {
        let cwd = std::env::temp_dir();
        let ok = run(
            Path::new("/bin/echo"),
            &[arg("hello"), arg("forge")],
            &cwd,
            &[],
            Duration::from_secs(5),
        )
        .unwrap();
        assert_eq!(ok.exit_code, Some(0));
        assert_eq!(ok.stdout.trim(), "hello forge");
        assert!(!ok.timed_out);

        let failed = run(
            Path::new("/bin/sh"),
            &[arg("-c"), arg("exit 3")],
            &cwd,
            &[],
            Duration::from_secs(5),
        )
        .unwrap();
        assert_eq!(failed.exit_code, Some(3));
    }

    #[cfg(unix)]
    #[test]
    fn kills_processes_that_exceed_the_timeout() {
        let cwd = std::env::temp_dir();
        let result = run(
            Path::new("/bin/sleep"),
            &[arg("5")],
            &cwd,
            &[],
            Duration::from_millis(250),
        )
        .unwrap();
        assert!(result.timed_out);
        assert_eq!(result.exit_code, None);
    }
}
