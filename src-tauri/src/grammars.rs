use std::fs;
use std::path::PathBuf;
use std::process::Command;
use tauri::{AppHandle, Manager};

fn grammars_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("grammars");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(dir)
}

#[tauri::command]
pub fn list_installed_grammars(app: AppHandle) -> Result<Vec<String>, String> {
    let dir = grammars_dir(&app)?;
    let mut langs = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) == Some("js") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    langs.push(stem.to_string());
                }
            }
        }
    }
    Ok(langs)
}

#[tauri::command]
pub fn get_grammar_code(app: AppHandle, lang_id: String) -> Result<String, String> {
    let path = grammars_dir(&app)?.join(format!("{lang_id}.js"));
    fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn install_grammar(app: AppHandle, lang_id: String, url: String) -> Result<String, String> {
    let path = grammars_dir(&app)?.join(format!("{lang_id}.js"));
    let out = Command::new("curl")
        .args(["-fsSL", "--max-time", "20", &url, "-o"])
        .arg(&path)
        .output()
        .map_err(|e| format!("Failed to run curl: {e}"))?;

    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Download failed: {err}"));
    }

    fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn remove_grammar(app: AppHandle, lang_id: String) -> Result<(), String> {
    let path = grammars_dir(&app)?.join(format!("{lang_id}.js"));
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}
