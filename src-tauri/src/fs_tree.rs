use serde::Serialize;
use std::fs;
use std::path::Path;

#[derive(Serialize)]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

const IGNORED_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    ".next",
    "dist",
    ".venv",
    "__pycache__",
];

#[tauri::command]
pub fn list_dir(dir_path: String) -> Result<Vec<FileEntry>, String> {
    let path = Path::new(&dir_path);
    if !path.is_dir() {
        return Err("Not a directory".to_string());
    }

    let entries = fs::read_dir(path).map_err(|e| e.to_string())?;
    let mut items = Vec::new();

    for entry in entries.flatten() {
        let file_name = entry.file_name().to_string_lossy().to_string();
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);

        if is_dir && IGNORED_DIRS.contains(&file_name.as_str()) {
            continue;
        }

        items.push(FileEntry {
            name: file_name,
            path: entry.path().to_string_lossy().to_string(),
            is_dir,
        });
    }

    items.sort_by(|a, b| match (a.is_dir, b.is_dir) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });

    Ok(items)
}

#[tauri::command]
pub fn read_file_content(file_path: String) -> Result<String, String> {
    let path = Path::new(&file_path);
    let metadata = fs::metadata(path).map_err(|e| e.to_string())?;
    if metadata.len() > 1_000_000 {
        return Err("File is too large to preview (>1 MB)".to_string());
    }
    fs::read_to_string(path).map_err(|e| format!("Cannot read file as UTF-8: {e}"))
}

#[tauri::command]
pub fn write_file_content(file_path: String, content: String) -> Result<(), String> {
    fs::write(Path::new(&file_path), content).map_err(|e| format!("Cannot write file: {e}"))
}

#[tauri::command]
pub fn create_file(file_path: String) -> Result<(), String> {
    let path = Path::new(&file_path);
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }
    if path.exists() {
        return Err("File already exists".to_string());
    }
    fs::write(path, "").map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_dir(dir_path: String) -> Result<(), String> {
    let path = Path::new(&dir_path);
    if path.exists() {
        return Err("Directory already exists".to_string());
    }
    fs::create_dir_all(path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn read_file_base64(file_path: String) -> Result<String, String> {
    let bytes = fs::read(Path::new(&file_path)).map_err(|e| e.to_string())?;
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[((triple >> 6) & 0x3F) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(triple & 0x3F) as usize] as char } else { '=' });
    }
    Ok(out)
}

#[tauri::command]
pub fn get_default_workspace() -> String {
    let home = std::env::var("HOME").unwrap_or_else(|_| "/".to_string());
    let git_dir = Path::new(&home).join("git");
    if git_dir.is_dir() {
        return git_dir.to_string_lossy().to_string();
    }
    home
}
