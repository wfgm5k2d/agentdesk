mod fs_tree;
mod git;
mod grammars;
mod pty;

use pty::PtyManager;
use serde::{Deserialize, Serialize};
use std::fs;
use tauri::Manager;

#[derive(Serialize, Deserialize)]
struct WindowSizeState {
    width: f64,
    height: f64,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(PtyManager::default())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(data_dir) = app.path().app_data_dir() {
                    let state_path = data_dir.join("window-state.json");
                    if let Ok(raw) = fs::read_to_string(&state_path) {
                        if let Ok(saved) = serde_json::from_str::<WindowSizeState>(&raw) {
                            if saved.width >= 1000.0 && saved.height >= 640.0 {
                                let _ = window.set_size(tauri::LogicalSize::new(
                                    saved.width,
                                    saved.height,
                                ));
                            }
                        }
                    }

                    let win_clone = window.clone();
                    window.on_window_event(move |event| {
                        if let tauri::WindowEvent::Resized(size) = event {
                            let scale = win_clone.scale_factor().unwrap_or(1.0);
                            let logical = size.to_logical::<f64>(scale);
                            if logical.width >= 1000.0 && logical.height >= 640.0 {
                                let _ = fs::create_dir_all(&data_dir);
                                if let Ok(json) = serde_json::to_string(&WindowSizeState {
                                    width: logical.width,
                                    height: logical.height,
                                }) {
                                    let _ = fs::write(&state_path, json);
                                }
                            }
                        }
                    });
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            pty::spawn_pty,
            pty::write_pty,
            pty::resize_pty,
            pty::kill_pty,
            git::get_git_overview,
            git::get_git_diff,
            git::stage_git_file,
            git::revert_git_file,
            git::list_repo_branches,
            git::checkout_git_branch,
            git::create_git_branch,
            git::get_repo_sync_status,
            git::fetch_repo,
            git::pull_git_branch,
            git::get_push_preview,
            git::get_push_file_diff,
            git::push_git_branch,
            git::cancel_git_push,
            git::commit_git_files,
            fs_tree::list_dir,
            fs_tree::search_project_files,
            fs_tree::search_in_files,
            fs_tree::read_file_content,
            fs_tree::read_file_base64,
            fs_tree::write_file_content,
            fs_tree::create_file,
            fs_tree::create_dir,
            fs_tree::delete_path,
            fs_tree::rename_path,
            fs_tree::get_default_workspace,
            grammars::list_installed_grammars,
            grammars::get_grammar_code,
            grammars::install_grammar,
            grammars::remove_grammar,
        ])
        .run(tauri::generate_context!())
        .expect("error while running AgentDesk");
}
