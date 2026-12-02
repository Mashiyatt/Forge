mod paths;
mod project;
mod toolchain;
mod toolchains;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            toolchain::toolchains_list,
            toolchain::toolchain_install,
            toolchain::toolchain_remove,
            toolchain::toolchain_run,
            toolchain::toolchain_stop,
            toolchain::project_build,
            toolchain::project_run,
            toolchain::project_stop,
            toolchain::project_plan,
            toolchain::project_read_manifest,
            toolchain::project_write_manifest,
        ])
        .setup(|app| {
            #[cfg(desktop)]
            {
                let window = app.get_webview_window("main").unwrap();
                window.maximize().ok();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
