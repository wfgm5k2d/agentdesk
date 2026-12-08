use serde::Serialize;
use std::path::Path;
use std::process::Command;

#[derive(Serialize)]
pub struct GitFileStatus {
    pub path: String,
    pub status: String,
    pub staged: bool,
}

#[derive(Serialize)]
pub struct GitOverview {
    pub is_repo: bool,
    pub branch: String,
    pub files: Vec<GitFileStatus>,
}

#[tauri::command]
pub fn get_git_overview(cwd: String) -> Result<GitOverview, String> {
    let branch_out = Command::new("git")
        .args(["rev-parse", "--abbrev-ref", "HEAD"])
        .current_dir(&cwd)
        .output();

    let Ok(branch_res) = branch_out else {
        return Ok(GitOverview {
            is_repo: false,
            branch: String::new(),
            files: vec![],
        });
    };

    if !branch_res.status.success() {
        return Ok(GitOverview {
            is_repo: false,
            branch: String::new(),
            files: vec![],
        });
    }

    let branch = String::from_utf8_lossy(&branch_res.stdout)
        .trim()
        .to_string();

    let status_res = Command::new("git")
        .args(["status", "--porcelain=v1", "-uall"])
        .current_dir(&cwd)
        .output()
        .map_err(|e| e.to_string())?;

    let raw = String::from_utf8_lossy(&status_res.stdout);
    let mut files = Vec::new();

    for line in raw.lines() {
        if line.len() < 4 {
            continue;
        }
        let bytes = line.as_bytes();
        let x = bytes[0] as char;
        let y = bytes[1] as char;
        let path_part = line[3..].trim();
        let path = path_part
            .split(" -> ")
            .last()
            .unwrap_or(path_part)
            .trim_matches('"')
            .to_string();

        let (status, staged) = if x == '?' && y == '?' {
            ("U".to_string(), false)
        } else if y != ' ' {
            (y.to_string(), false)
        } else {
            (x.to_string(), true)
        };

        files.push(GitFileStatus {
            path,
            status,
            staged,
        });
    }

    Ok(GitOverview {
        is_repo: true,
        branch,
        files,
    })
}

#[tauri::command]
pub fn get_git_diff(cwd: String, file_path: String) -> Result<String, String> {
    let diff_out = Command::new("git")
        .args(["diff", "HEAD", "--", &file_path])
        .current_dir(&cwd)
        .output()
        .map_err(|e| e.to_string())?;

    let diff_text = String::from_utf8_lossy(&diff_out.stdout).to_string();
    if !diff_text.trim().is_empty() {
        return Ok(diff_text);
    }

    let staged_out = Command::new("git")
        .args(["diff", "--cached", "--", &file_path])
        .current_dir(&cwd)
        .output()
        .map_err(|e| e.to_string())?;

    let staged_text = String::from_utf8_lossy(&staged_out.stdout).to_string();
    if !staged_text.trim().is_empty() {
        return Ok(staged_text);
    }

    let full_path = Path::new(&cwd).join(&file_path);
    if full_path.exists() && full_path.is_file() {
        if let Ok(content) = std::fs::read_to_string(&full_path) {
            let mut synthetic = format!("--- /dev/null\n+++ b/{file_path}\n@@ -0,0 +1,{} @@\n", content.lines().count());
            for line in content.lines() {
                synthetic.push('+');
                synthetic.push_str(line);
                synthetic.push('\n');
            }
            return Ok(synthetic);
        }
    }

    Ok(String::new())
}

#[tauri::command]
pub fn stage_git_file(cwd: String, file_path: String) -> Result<(), String> {
    let out = Command::new("git")
        .args(["add", "--", &file_path])
        .current_dir(&cwd)
        .output()
        .map_err(|e| e.to_string())?;

    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn revert_git_file(cwd: String, file_path: String) -> Result<(), String> {
    let full_path = Path::new(&cwd).join(&file_path);
    let ls_out = Command::new("git")
        .args(["ls-files", "--error-unmatch", &file_path])
        .current_dir(&cwd)
        .output()
        .map_err(|e| e.to_string())?;

    if ls_out.status.success() {
        let out = Command::new("git")
            .args(["checkout", "HEAD", "--", &file_path])
            .current_dir(&cwd)
            .output()
            .map_err(|e| e.to_string())?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
    } else if full_path.exists() {
        std::fs::remove_file(&full_path).map_err(|e| e.to_string())?;
    }
    Ok(())
}
