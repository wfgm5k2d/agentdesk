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
pub struct GitRepoOverview {
    pub name: String,
    pub rel_path: String,
    pub branch: String,
    pub files: Vec<GitFileStatus>,
}

#[derive(Serialize)]
pub struct GitOverview {
    pub is_repo: bool,
    pub branch: String,
    pub files: Vec<GitFileStatus>,
    pub repos: Vec<GitRepoOverview>,
}

fn read_repo_status(repo_dir: &Path, prefix: &str) -> Option<(String, Vec<GitFileStatus>)> {
    let branch_res = Command::new("git")
        .args(["rev-parse", "--abbrev-ref", "HEAD"])
        .current_dir(repo_dir)
        .output()
        .ok()?;

    if !branch_res.status.success() {
        return None;
    }

    let branch = String::from_utf8_lossy(&branch_res.stdout)
        .trim()
        .to_string();

    let status_res = Command::new("git")
        .args(["status", "--porcelain=v1", "-uall"])
        .current_dir(repo_dir)
        .output()
        .ok()?;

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
        let rel_path = path_part
            .split(" -> ")
            .last()
            .unwrap_or(path_part)
            .trim_matches('"')
            .to_string();

        let path = if prefix.is_empty() {
            rel_path
        } else {
            format!("{prefix}/{rel_path}")
        };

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

    Some((branch, files))
}

fn resolve_git_target(cwd: &str, file_path: &str) -> (String, String) {
    let cwd_path = Path::new(cwd);
    if let Some((repo, rest)) = file_path.split_once('/') {
        let repo_path = cwd_path.join(repo);
        if repo_path.join(".git").exists() {
            return (repo_path.to_string_lossy().to_string(), rest.to_string());
        }
    }
    (cwd.to_string(), file_path.to_string())
}

#[tauri::command]
pub fn get_git_overview(cwd: String) -> Result<GitOverview, String> {
    let root = Path::new(&cwd);
    let mut repos = Vec::new();
    let mut all_files = Vec::new();

    if let Some((branch, files)) = read_repo_status(root, "") {
        let name = root
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("repo")
            .to_string();
        for f in &files {
            all_files.push(GitFileStatus {
                path: f.path.clone(),
                status: f.status.clone(),
                staged: f.staged,
            });
        }
        repos.push(GitRepoOverview {
            name,
            rel_path: String::new(),
            branch,
            files,
        });
    }

    if let Ok(entries) = std::fs::read_dir(root) {
        let mut dirs: Vec<_> = entries
            .filter_map(|e| e.ok())
            .filter(|e| e.path().is_dir())
            .collect();
        dirs.sort_by_key(|e| e.file_name());

        for entry in dirs {
            let dir_path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name == "node_modules" || !dir_path.join(".git").exists() {
                continue;
            }
            if let Some((branch, files)) = read_repo_status(&dir_path, &name) {
                for f in &files {
                    all_files.push(GitFileStatus {
                        path: f.path.clone(),
                        status: f.status.clone(),
                        staged: f.staged,
                    });
                }
                repos.push(GitRepoOverview {
                    name: name.clone(),
                    rel_path: name,
                    branch,
                    files,
                });
            }
        }
    }

    if repos.is_empty() {
        return Ok(GitOverview {
            is_repo: false,
            branch: String::new(),
            files: vec![],
            repos: vec![],
        });
    }

    let branch = if repos.len() == 1 {
        repos[0].branch.clone()
    } else {
        format!("{} repos", repos.len())
    };

    Ok(GitOverview {
        is_repo: true,
        branch,
        files: all_files,
        repos,
    })
}

#[tauri::command]
pub fn get_git_diff(cwd: String, file_path: String) -> Result<String, String> {
    let (repo_cwd, rel_file) = resolve_git_target(&cwd, &file_path);
    let diff_out = Command::new("git")
        .args(["diff", "-U99999", "HEAD", "--", &rel_file])
        .current_dir(&repo_cwd)
        .output()
        .map_err(|e| e.to_string())?;

    let diff_text = String::from_utf8_lossy(&diff_out.stdout).to_string();
    if !diff_text.trim().is_empty() {
        return Ok(diff_text);
    }

    let staged_out = Command::new("git")
        .args(["diff", "-U99999", "--cached", "--", &rel_file])
        .current_dir(&repo_cwd)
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
    let (repo_cwd, rel_file) = resolve_git_target(&cwd, &file_path);
    let out = Command::new("git")
        .args(["add", "--", &rel_file])
        .current_dir(&repo_cwd)
        .output()
        .map_err(|e| e.to_string())?;

    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn revert_git_file(cwd: String, file_path: String) -> Result<(), String> {
    let (repo_cwd, rel_file) = resolve_git_target(&cwd, &file_path);
    let full_path = Path::new(&repo_cwd).join(&rel_file);
    let ls_out = Command::new("git")
        .args(["ls-files", "--error-unmatch", &rel_file])
        .current_dir(&repo_cwd)
        .output()
        .map_err(|e| e.to_string())?;

    if ls_out.status.success() {
        let out = Command::new("git")
            .args(["checkout", "HEAD", "--", &rel_file])
            .current_dir(&repo_cwd)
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

#[derive(Serialize)]
pub struct RepoBranches {
    pub current: String,
    pub local: Vec<String>,
    pub remote: Vec<String>,
}

fn resolve_repo_dir(cwd: &str, repo_rel_path: &str) -> std::path::PathBuf {
    let base = Path::new(cwd);
    if repo_rel_path.is_empty() {
        base.to_path_buf()
    } else {
        base.join(repo_rel_path)
    }
}

#[tauri::command]
pub fn list_repo_branches(cwd: String, repo_rel_path: String) -> Result<RepoBranches, String> {
    let repo_dir = resolve_repo_dir(&cwd, &repo_rel_path);

    let current_out = Command::new("git")
        .args(["rev-parse", "--abbrev-ref", "HEAD"])
        .current_dir(&repo_dir)
        .output()
        .map_err(|e| e.to_string())?;
    let current = String::from_utf8_lossy(&current_out.stdout)
        .trim()
        .to_string();

    let local_out = Command::new("git")
        .args(["branch", "--format=%(refname:short)"])
        .current_dir(&repo_dir)
        .output()
        .map_err(|e| e.to_string())?;
    let local: Vec<String> = String::from_utf8_lossy(&local_out.stdout)
        .lines()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    let remote_out = Command::new("git")
        .args(["branch", "-r", "--format=%(refname:short)"])
        .current_dir(&repo_dir)
        .output()
        .map_err(|e| e.to_string())?;
    let remote: Vec<String> = String::from_utf8_lossy(&remote_out.stdout)
        .lines()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && !s.ends_with("/HEAD"))
        .collect();

    Ok(RepoBranches {
        current,
        local,
        remote,
    })
}

#[tauri::command]
pub fn checkout_git_branch(
    cwd: String,
    repo_rel_path: String,
    branch: String,
    is_remote: bool,
) -> Result<String, String> {
    let repo_dir = resolve_repo_dir(&cwd, &repo_rel_path);

    let out = if is_remote {
        let local_name = branch.split_once('/').map(|(_, r)| r).unwrap_or(&branch);
        Command::new("git")
            .args(["checkout", "-B", local_name, "--track", &branch])
            .current_dir(&repo_dir)
            .output()
            .map_err(|e| e.to_string())?
    } else {
        Command::new("git")
            .args(["checkout", &branch])
            .current_dir(&repo_dir)
            .output()
            .map_err(|e| e.to_string())?
    };

    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();

    if !out.status.success() {
        return Err(if stderr.is_empty() { stdout } else { stderr });
    }

    Ok(if stderr.is_empty() { stdout } else { stderr })
}

#[tauri::command]
pub fn create_git_branch(
    cwd: String,
    repo_rel_path: String,
    new_branch: String,
    base_branch: String,
) -> Result<String, String> {
    let repo_dir = resolve_repo_dir(&cwd, &repo_rel_path);
    let out = Command::new("git")
        .args(["checkout", "-b", new_branch.trim(), &base_branch])
        .current_dir(&repo_dir)
        .output()
        .map_err(|e| e.to_string())?;

    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();

    if !out.status.success() {
        return Err(if stderr.is_empty() { stdout } else { stderr });
    }

    Ok(if stderr.is_empty() { stdout } else { stderr })
}

#[derive(Serialize, Clone, Default)]
pub struct BranchSyncStatus {
    pub ahead: usize,
    pub behind: usize,
}

#[derive(Serialize)]
pub struct PushPreview {
    pub commits: Vec<String>,
    pub files: Vec<GitFileStatus>,
}

fn parse_track_counts(track: &str) -> BranchSyncStatus {
    let mut status = BranchSyncStatus::default();
    let inner = track.trim().trim_start_matches('[').trim_end_matches(']');
    for part in inner.split(',') {
        let p = part.trim();
        if let Some(num) = p.strip_prefix("ahead ") {
            status.ahead = num.trim().parse().unwrap_or(0);
        } else if let Some(num) = p.strip_prefix("behind ") {
            status.behind = num.trim().parse().unwrap_or(0);
        }
    }
    status
}

#[tauri::command]
pub async fn get_repo_sync_status(
    cwd: String,
    repo_rel_path: String,
) -> Result<std::collections::HashMap<String, BranchSyncStatus>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = resolve_repo_dir(&cwd, &repo_rel_path);
        let out = Command::new("git")
            .args([
                "for-each-ref",
                "--format=%(refname:short)|%(upstream:short)|%(upstream:track)",
                "refs/heads",
            ])
            .current_dir(&repo_dir)
            .output()
            .map_err(|e| e.to_string())?;

        let mut map = std::collections::HashMap::new();
        for line in String::from_utf8_lossy(&out.stdout).lines() {
            let parts: Vec<&str> = line.splitn(3, '|').collect();
            if parts.len() < 3 {
                continue;
            }
            let branch = parts[0].trim();
            let upstream = parts[1].trim();
            let track = parts[2].trim();

            let mut st = if !upstream.is_empty() {
                parse_track_counts(track)
            } else {
                BranchSyncStatus::default()
            };

            if upstream.is_empty() && branch != "master" && branch != "main" {
                let rev_out = Command::new("git")
                    .args(["rev-list", "--count", &format!("origin/master..{branch}")])
                    .current_dir(&repo_dir)
                    .output();
                if let Ok(r) = rev_out {
                    if r.status.success() {
                        let cnt: usize = String::from_utf8_lossy(&r.stdout)
                            .trim()
                            .parse()
                            .unwrap_or(0);
                        if cnt > 0 {
                            st.ahead = cnt;
                        }
                    }
                }
            }

            if st.ahead > 0 || st.behind > 0 {
                map.insert(branch.to_string(), st);
            }
        }
        Ok(map)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn fetch_repo(cwd: String, repo_rel_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = resolve_repo_dir(&cwd, &repo_rel_path);
        let out = Command::new("git")
            .args(["fetch", "--prune"])
            .current_dir(&repo_dir)
            .output()
            .map_err(|e| e.to_string())?;

        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        if !out.status.success() {
            return Err(if stderr.is_empty() { stdout } else { stderr });
        }
        Ok(if stderr.is_empty() { stdout } else { stderr })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn pull_git_branch(
    cwd: String,
    repo_rel_path: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = resolve_repo_dir(&cwd, &repo_rel_path);
        let out = Command::new("git")
            .args(["pull"])
            .current_dir(&repo_dir)
            .output()
            .map_err(|e| e.to_string())?;

        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        if !out.status.success() {
            return Err(if stderr.is_empty() { stdout } else { stderr });
        }
        Ok(if stderr.is_empty() { stdout } else { stderr })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_push_preview(
    cwd: String,
    repo_rel_path: String,
    branch: String,
) -> Result<PushPreview, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = resolve_repo_dir(&cwd, &repo_rel_path);
        let remote_ref = format!("origin/{branch}");
        let has_remote = Command::new("git")
            .args(["rev-parse", "--verify", &remote_ref])
            .current_dir(&repo_dir)
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        let base_ref = if has_remote {
            remote_ref
        } else {
            "origin/master".to_string()
        };
        let range = format!("{base_ref}..{branch}");

        let log_out = Command::new("git")
            .args(["log", &range, "--oneline"])
            .current_dir(&repo_dir)
            .output()
            .map_err(|e| e.to_string())?;

        let commits: Vec<String> = String::from_utf8_lossy(&log_out.stdout)
            .lines()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        let diff_out = Command::new("git")
            .args(["diff", "--name-status", &range])
            .current_dir(&repo_dir)
            .output()
            .map_err(|e| e.to_string())?;

        let mut files = Vec::new();
        for line in String::from_utf8_lossy(&diff_out.stdout).lines() {
            let parts: Vec<&str> = line.split('\t').collect();
            if parts.len() >= 2 {
                files.push(GitFileStatus {
                    status: parts[0].chars().next().unwrap_or('M').to_string(),
                    path: parts.last().unwrap_or(&"").to_string(),
                    staged: false,
                });
            }
        }

        Ok(PushPreview { commits, files })
    })
    .await
    .map_err(|e| e.to_string())?
}

use std::sync::atomic::{AtomicBool, Ordering};

static PUSH_CANCELLED: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub fn cancel_git_push() {
    PUSH_CANCELLED.store(true, Ordering::Relaxed);
}

#[tauri::command]
pub async fn push_git_branch(
    cwd: String,
    repo_rel_path: String,
    branch: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::process::Stdio;
        use std::time::{Duration, Instant};

        let repo_dir = resolve_repo_dir(&cwd, &repo_rel_path);
        PUSH_CANCELLED.store(false, Ordering::Relaxed);
        let mut child = Command::new("git")
            .args(["push", "-u", "origin", &branch])
            .current_dir(&repo_dir)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;

        let deadline = Instant::now() + Duration::from_secs(30);
        loop {
            match child.try_wait().map_err(|e| e.to_string())? {
                Some(_) => {
                    let out = child.wait_with_output().map_err(|e| e.to_string())?;
                    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
                    if !out.status.success() {
                        return Err(if stderr.is_empty() { stdout } else { stderr });
                    }
                    return Ok(if stderr.is_empty() { stdout } else { stderr });
                }
                None => {
                    if PUSH_CANCELLED.load(Ordering::Relaxed) {
                        let _ = child.kill();
                        let _ = child.wait();
                        return Err("Push отменён".to_string());
                    }
                    if Instant::now() >= deadline {
                        let _ = child.kill();
                        let out = child.wait_with_output().map_err(|e| e.to_string())?;
                        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
                        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
                        let detail = if !stderr.is_empty() { stderr } else { stdout };
                        return Err(if detail.is_empty() {
                            "Таймаут Push (30 сек): git не ответил".to_string()
                        } else {
                            format!("Таймаут Push (30 сек):\n{detail}")
                        });
                    }
                    std::thread::sleep(Duration::from_millis(200));
                }
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(serde::Deserialize)]
pub struct PartialPatch {
    pub path: String,
    pub patch: String,
}

#[tauri::command]
pub async fn commit_git_files(
    cwd: String,
    files: Vec<String>,
    patches: Option<Vec<PartialPatch>>,
    message: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let msg = message.trim();
        if msg.is_empty() {
            return Err("Введите сообщение коммита".to_string());
        }
        let patch_list = patches.unwrap_or_default();
        if files.is_empty() && patch_list.is_empty() {
            return Err("Выберите хотя бы один файл или строку".to_string());
        }

        let mut by_repo_files: std::collections::BTreeMap<String, Vec<String>> =
            std::collections::BTreeMap::new();
        for f in files {
            let (repo_cwd, rel_file) = resolve_git_target(&cwd, &f);
            by_repo_files.entry(repo_cwd).or_default().push(rel_file);
        }

        let mut by_repo_patches: std::collections::BTreeMap<String, Vec<String>> =
            std::collections::BTreeMap::new();
        for p in patch_list {
            let (repo_cwd, _) = resolve_git_target(&cwd, &p.path);
            by_repo_patches.entry(repo_cwd).or_default().push(p.patch);
        }

        let mut all_repos: std::collections::BTreeSet<String> =
            by_repo_files.keys().cloned().collect();
        all_repos.extend(by_repo_patches.keys().cloned());

        for repo_cwd in all_repos {
            if let Some(repo_files) = by_repo_files.get(&repo_cwd) {
                let mut add_cmd = Command::new("git");
                add_cmd.arg("add").arg("--");
                for rf in repo_files {
                    add_cmd.arg(rf);
                }
                let add_out = add_cmd
                    .current_dir(&repo_cwd)
                    .output()
                    .map_err(|e| e.to_string())?;
                if !add_out.status.success() {
                    return Err(String::from_utf8_lossy(&add_out.stderr).trim().to_string());
                }
            }

            if let Some(repo_patches) = by_repo_patches.get(&repo_cwd) {
                use std::io::Write;
                use std::process::Stdio;
                for patch in repo_patches {
                    let mut apply_cmd = Command::new("git")
                        .args(["apply", "--cached", "--unidiff-zero", "-"])
                        .current_dir(&repo_cwd)
                        .stdin(Stdio::piped())
                        .stdout(Stdio::piped())
                        .stderr(Stdio::piped())
                        .spawn()
                        .map_err(|e| e.to_string())?;
                    if let Some(mut stdin) = apply_cmd.stdin.take() {
                        let _ = stdin.write_all(patch.as_bytes());
                    }
                    let apply_out = apply_cmd.wait_with_output().map_err(|e| e.to_string())?;
                    if !apply_out.status.success() {
                        return Err(String::from_utf8_lossy(&apply_out.stderr).trim().to_string());
                    }
                }
            }

            let commit_out = Command::new("git")
                .args(["commit", "-m", msg])
                .current_dir(&repo_cwd)
                .output()
                .map_err(|e| e.to_string())?;
            if !commit_out.status.success() {
                let err = String::from_utf8_lossy(&commit_out.stderr).trim().to_string();
                let out = String::from_utf8_lossy(&commit_out.stdout).trim().to_string();
                return Err(if err.is_empty() { out } else { err });
            }
        }

        Ok("Committed".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_push_file_diff(
    cwd: String,
    repo_rel_path: String,
    branch: String,
    file_path: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let repo_dir = resolve_repo_dir(&cwd, &repo_rel_path);
        let remote_ref = format!("origin/{branch}");
        let has_remote = Command::new("git")
            .args(["rev-parse", "--verify", &remote_ref])
            .current_dir(&repo_dir)
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        let base_ref = if has_remote {
            remote_ref
        } else {
            "origin/master".to_string()
        };
        let range = format!("{base_ref}..{branch}");

        let out = Command::new("git")
            .args(["diff", &range, "--", &file_path])
            .current_dir(&repo_dir)
            .output()
            .map_err(|e| e.to_string())?;

        Ok(String::from_utf8_lossy(&out.stdout).to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
