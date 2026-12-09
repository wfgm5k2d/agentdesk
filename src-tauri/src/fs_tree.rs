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
    "var",
    "cache",
    ".cache",
    ".idea",
    "build",
    "coverage",
    "tmp",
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
pub fn delete_path(target_path: String) -> Result<(), String> {
    let path = Path::new(&target_path);
    if !path.exists() {
        return Err("Path does not exist".to_string());
    }
    if path.is_dir() {
        fs::remove_dir_all(path).map_err(|e| e.to_string())
    } else {
        fs::remove_file(path).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn rename_path(old_path: String, new_path: String) -> Result<(), String> {
    let old = Path::new(&old_path);
    let new = Path::new(&new_path);
    if !old.exists() {
        return Err("Source path does not exist".to_string());
    }
    if new.exists() {
        return Err("Target path already exists".to_string());
    }
    fs::rename(old, new).map_err(|e| e.to_string())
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

#[derive(Serialize)]
pub struct TextSearchMatch {
    pub path: String,
    pub line: usize,
    pub preview: String,
}

fn fuzzy_matches(haystack_lower: &str, query_lower: &str) -> bool {
    if query_lower.is_empty() {
        return true;
    }
    if haystack_lower.contains(query_lower) {
        return true;
    }
    let mut q_chars = query_lower.chars();
    let mut current = q_chars.next();
    for c in haystack_lower.chars() {
        if let Some(qc) = current {
            if c == qc {
                current = q_chars.next();
            }
        } else {
            return true;
        }
    }
    current.is_none()
}

fn search_files_recursive(
    root: &Path,
    dir: &Path,
    query_lower: &str,
    out: &mut Vec<String>,
    limit: usize,
) {
    if out.len() >= limit {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= limit {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);

        if is_dir {
            if IGNORED_DIRS.contains(&name.as_str()) {
                continue;
            }
            search_files_recursive(root, &path, query_lower, out, limit);
        } else if let Ok(rel) = path.strip_prefix(root) {
            let rel_str = rel.to_string_lossy().to_string();
            if fuzzy_matches(&rel_str.to_lowercase(), query_lower) {
                out.push(rel_str);
            }
        }
    }
}

#[tauri::command]
pub async fn search_project_files(root: String, query: String) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root_path = Path::new(&root);
        if !root_path.is_dir() {
            return Ok(vec![]);
        }

        let q = query.trim().to_lowercase();
        let mut matched = Vec::new();
        search_files_recursive(root_path, root_path, &q, &mut matched, 200);

        // Prioritize filename matches over directory-only matches
        if !q.is_empty() {
            matched.sort_by_key(|p| {
                let fname = Path::new(p)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                if fname == q {
                    0
                } else if fname.starts_with(&q) {
                    1
                } else if fname.contains(&q) {
                    2
                } else {
                    3
                }
            });
        }

        matched.truncate(100);
        Ok(matched)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn matches_mask(file_path: &str, mask: &str) -> bool {
    let trimmed = mask.trim();
    if trimmed.is_empty() || trimmed == "*.*" || trimmed == "*" {
        return true;
    }
    let file_lower = file_path.to_lowercase();
    for part in trimmed.split([',', ';', ' ']) {
        let p = part.trim().to_lowercase();
        if p.is_empty() {
            continue;
        }
        if p == "*.*" || p == "*" {
            return true;
        }
        if let Some(ext) = p.strip_prefix('*') {
            if file_lower.ends_with(ext) {
                return true;
            }
        } else if file_lower.ends_with(&p) {
            return true;
        }
    }
    false
}

fn search_in_files_recursive(
    root: &Path,
    dir: &Path,
    q_lower: &str,
    file_mask: &str,
    results: &mut Vec<TextSearchMatch>,
    limit: usize,
) {
    if results.len() >= limit {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if results.len() >= limit {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);

        if is_dir {
            if IGNORED_DIRS.contains(&name.as_str()) {
                continue;
            }
            search_in_files_recursive(root, &path, q_lower, file_mask, results, limit);
        } else if let Ok(rel) = path.strip_prefix(root) {
            let rel_str = rel.to_string_lossy().to_string();
            if !matches_mask(&rel_str, file_mask) {
                continue;
            }
            let Ok(meta) = fs::metadata(&path) else {
                continue;
            };
            if meta.len() > 1_000_000 {
                continue;
            }
            let Ok(content) = fs::read_to_string(&path) else {
                continue;
            };
            for (idx, line_str) in content.lines().enumerate() {
                if line_str.to_lowercase().contains(q_lower) {
                    let preview = line_str.trim();
                    let preview = if preview.len() > 160 {
                        format!("{}…", &preview[..160])
                    } else {
                        preview.to_string()
                    };
                    results.push(TextSearchMatch {
                        path: rel_str.clone(),
                        line: idx + 1,
                        preview,
                    });
                    if results.len() >= limit {
                        break;
                    }
                }
            }
        }
    }
}

#[tauri::command]
pub async fn search_in_files(
    root: String,
    query: String,
    file_mask: String,
) -> Result<Vec<TextSearchMatch>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let q = query.trim();
        if q.len() < 2 {
            return Ok(vec![]);
        }
        let root_path = Path::new(&root);
        if !root_path.is_dir() {
            return Ok(vec![]);
        }

        let q_lower = q.to_lowercase();
        let mut results = Vec::new();
        search_in_files_recursive(root_path, root_path, &q_lower, &file_mask, &mut results, 200);

        Ok(results)
    })
    .await
    .map_err(|e| e.to_string())?
}
