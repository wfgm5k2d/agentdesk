mod fs_tree;
mod git;
mod grammars;
mod pty;

use pty::PtyManager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(PtyManager::default())
        .invoke_handler(tauri::generate_handler![
            pty::spawn_pty,
            pty::write_pty,
            pty::resize_pty,
            pty::kill_pty,
            git::get_git_overview,
            git::get_git_diff,
            git::stage_git_file,
            git::revert_git_file,
            fs_tree::list_dir,
            fs_tree::read_file_content,
            fs_tree::read_file_base64,
            fs_tree::write_file_content,
            fs_tree::create_file,
            fs_tree::create_dir,
            fs_tree::get_default_workspace,
            grammars::list_installed_grammars,
            grammars::get_grammar_code,
            grammars::install_grammar,
            grammars::remove_grammar,
        ])
        .run(tauri::generate_context!())
        .expect("error while running AgentDesk");
}
