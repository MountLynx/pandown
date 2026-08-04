mod commands;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_log::Builder::new().build())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            commands::git::check_git,
            commands::git::git_status,
            commands::git::git_init,
            commands::git::git_add,
            commands::git::git_commit,
            commands::git::git_diff,
            commands::git::git_log,
            commands::file::read_file,
            commands::file::write_file,
            commands::export::check_pandoc,
            commands::export::export_document,
            commands::export::default_export_profiles,
            commands::preview::pandoc_to_html,
            commands::preview::pandoc_to_html_default,
            commands::preview::locate_csl,
            commands::preview::write_csl_cache,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
