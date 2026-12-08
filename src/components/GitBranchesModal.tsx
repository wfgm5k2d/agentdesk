import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { codeToTokens, type ThemedToken } from "shiki";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  FolderGit2,
  GitBranch,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  BranchSyncStatus,
  GitRepoOverview,
  PushPreview,
  RepoBranches,
} from "../types";

interface GitBranchesModalProps {
  projectPath: string;
  repos: GitRepoOverview[];
  initialPushTarget?: {
    repoRelPath: string;
    repoName: string;
    branch: string;
  } | null;
  anchor?: { top: number; left: number } | null;
  onStartPush?: (repoRelPath: string, repoName: string, branch: string) => void;
  onClose: () => void;
  onRefreshGit: () => void;
}

export function GitBranchesModal({
  projectPath,
  repos,
  initialPushTarget = null,
  anchor = null,
  onStartPush,
  onClose,
  onRefreshGit,
}: GitBranchesModalProps) {
  const [query, setQuery] = useState("");
  const [expandedRepos, setExpandedRepos] = useState<Record<string, boolean>>(
    () => (repos.length === 1 ? { [repos[0].rel_path]: true } : {})
  );
  const [remoteExpanded, setRemoteExpanded] = useState<Record<string, boolean>>(
    {}
  );
  const [localShowAll, setLocalShowAll] = useState<Record<string, boolean>>({});
  const [branchesMap, setBranchesMap] = useState<Record<string, RepoBranches>>(
    {}
  );
  const [syncMap, setSyncMap] = useState<
    Record<string, Record<string, BranchSyncStatus>>
  >({});
  const [fetching, setFetching] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    repoRelPath: string;
    repoName: string;
    baseBranch: string;
    isRemote: boolean;
    isCurrent: boolean;
    ahead: number;
    behind: number;
  } | null>(null);
  const [pushModal, setPushModal] = useState<{
    repoRelPath: string;
    repoName: string;
    branch: string;
    preview: PushPreview | null;
    loading: boolean;
    pushing: boolean;
    selectedFile: string | null;
    fileDiff: string;
    diffLoading: boolean;
  } | null>(null);
  const [pushDiffTokens, setPushDiffTokens] = useState<ThemedToken[][] | null>(
    null
  );

  useEffect(() => {
    if (!pushModal?.selectedFile || !pushModal.fileDiff) {
      setPushDiffTokens(null);
      return;
    }
    let cancelled = false;
    const ext = pushModal.selectedFile.split(".").pop()?.toLowerCase() || "txt";
    const langMap: Record<string, string> = {
      ts: "typescript",
      tsx: "tsx",
      js: "javascript",
      jsx: "jsx",
      php: "php",
      rs: "rust",
      py: "python",
      json: "json",
      css: "css",
      html: "html",
      md: "markdown",
      yaml: "yaml",
      yml: "yaml",
      sh: "bash",
      zsh: "bash",
    };
    const lang = langMap[ext] || "text";
    const isLight =
      document.documentElement.getAttribute("data-theme") === "light";
    const shikiTheme = isLight ? "github-light" : "github-dark";

    const cleanCode = pushModal.fileDiff
      .split("\n")
      .map((line) =>
        (line.startsWith("+") && !line.startsWith("+++")) ||
        (line.startsWith("-") && !line.startsWith("---")) ||
        line.startsWith(" ")
          ? line.slice(1)
          : line
      )
      .join("\n");

    codeToTokens(cleanCode, { lang: lang as any, theme: shikiTheme })
      .then((res) => {
        if (!cancelled) setPushDiffTokens(res.tokens);
      })
      .catch(() => {
        if (!cancelled) setPushDiffTokens(null);
      });

    return () => {
      cancelled = true;
    };
  }, [pushModal?.selectedFile, pushModal?.fileDiff]);
  const [createTarget, setCreateTarget] = useState<{
    repoRelPath: string;
    baseBranch: string;
  } | null>(null);
  const [newBranchName, setNewBranchName] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchInputRef.current?.focus();
    if (initialPushTarget) {
      openPushModal(
        initialPushTarget.repoRelPath,
        initialPushTarget.repoName,
        initialPushTarget.branch
      );
    }
  }, []);

  const loadBranches = async (repoRelPath: string) => {
    try {
      const [res, sync] = await Promise.all([
        invoke<RepoBranches>("list_repo_branches", {
          cwd: projectPath,
          repoRelPath,
        }),
        invoke<Record<string, BranchSyncStatus>>("get_repo_sync_status", {
          cwd: projectPath,
          repoRelPath,
        }),
      ]);
      setBranchesMap((prev) => ({ ...prev, [repoRelPath]: res }));
      setSyncMap((prev) => ({ ...prev, [repoRelPath]: sync }));
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleFetchAll = async () => {
    setFetching(true);
    setErrorMsg(null);
    try {
      const targets = repos.filter((r) => expandedRepos[r.rel_path]);
      const list = targets.length > 0 ? targets : repos;
      await Promise.all(
        list.map((r) =>
          invoke<string>("fetch_repo", {
            cwd: projectPath,
            repoRelPath: r.rel_path,
          })
        )
      );
      await Promise.all(list.map((r) => loadBranches(r.rel_path)));
      onRefreshGit();
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setFetching(false);
    }
  };

  const handlePull = async (repoRelPath: string) => {
    setBusyAction(`pull:${repoRelPath}`);
    setErrorMsg(null);
    try {
      await invoke<string>("pull_git_branch", {
        cwd: projectPath,
        repoRelPath,
      });
      await loadBranches(repoRelPath);
      onRefreshGit();
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const openPushModal = async (
    repoRelPath: string,
    repoName: string,
    branch: string
  ) => {
    setPushModal({
      repoRelPath,
      repoName,
      branch,
      preview: null,
      loading: true,
      pushing: false,
      selectedFile: null,
      fileDiff: "",
      diffLoading: false,
    });
    try {
      const preview = await invoke<PushPreview>("get_push_preview", {
        cwd: projectPath,
        repoRelPath,
        branch,
      });
      const firstFile = preview.files[0]?.path ?? null;
      setPushModal((prev) =>
        prev
          ? {
              ...prev,
              preview,
              loading: false,
              selectedFile: firstFile,
              diffLoading: !!firstFile,
            }
          : null
      );
      if (firstFile) {
        const diff = await invoke<string>("get_push_file_diff", {
          cwd: projectPath,
          repoRelPath,
          branch,
          filePath: firstFile,
        });
        setPushModal((prev) =>
          prev && prev.selectedFile === firstFile
            ? { ...prev, fileDiff: diff, diffLoading: false }
            : prev
        );
      }
    } catch (err) {
      setErrorMsg(String(err));
      setPushModal(null);
    }
  };

  const selectPushFile = async (filePath: string) => {
    if (!pushModal) return;
    const { repoRelPath, branch } = pushModal;
    setPushModal((prev) =>
      prev ? { ...prev, selectedFile: filePath, diffLoading: true, fileDiff: "" } : null
    );
    try {
      const diff = await invoke<string>("get_push_file_diff", {
        cwd: projectPath,
        repoRelPath,
        branch,
        filePath,
      });
      setPushModal((prev) =>
        prev && prev.selectedFile === filePath
          ? { ...prev, fileDiff: diff, diffLoading: false }
          : prev
      );
    } catch {
      setPushModal((prev) =>
        prev && prev.selectedFile === filePath
          ? { ...prev, diffLoading: false }
          : prev
      );
    }
  };

  const confirmPush = async () => {
    if (!pushModal) return;
    const { repoRelPath, repoName, branch } = pushModal;
    if (onStartPush) {
      setPushModal(null);
      onClose();
      onStartPush(repoRelPath, repoName, branch);
      return;
    }
    setPushModal((prev) => (prev ? { ...prev, pushing: true } : null));
    setErrorMsg(null);
    try {
      await invoke<string>("push_git_branch", {
        cwd: projectPath,
        repoRelPath,
        branch,
      });
      setPushModal(null);
      await loadBranches(repoRelPath);
      onRefreshGit();
    } catch (err) {
      setErrorMsg(String(err));
      setPushModal((prev) => (prev ? { ...prev, pushing: false } : null));
    }
  };

  useEffect(() => {
    for (const repo of repos) {
      if (!syncMap[repo.rel_path]) {
        invoke<Record<string, BranchSyncStatus>>("get_repo_sync_status", {
          cwd: projectPath,
          repoRelPath: repo.rel_path,
        })
          .then((sync) =>
            setSyncMap((prev) => ({ ...prev, [repo.rel_path]: sync }))
          )
          .catch(() => {});
      }
      if (expandedRepos[repo.rel_path] && !branchesMap[repo.rel_path]) {
        loadBranches(repo.rel_path);
      }
    }
  }, [expandedRepos, repos]);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener("click", closeMenu);
    return () => window.removeEventListener("click", closeMenu);
  }, []);

  const toggleRepo = (relPath: string) => {
    setExpandedRepos((prev) => ({ ...prev, [relPath]: !prev[relPath] }));
  };

  const handleCheckout = async (
    repoRelPath: string,
    branch: string,
    isRemote: boolean
  ) => {
    setErrorMsg(null);
    try {
      await invoke<string>("checkout_git_branch", {
        cwd: projectPath,
        repoRelPath,
        branch,
        isRemote,
      });
      await loadBranches(repoRelPath);
      onRefreshGit();
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleCreateBranch = async () => {
    if (!createTarget || !newBranchName.trim()) return;
    setErrorMsg(null);
    try {
      await invoke<string>("create_git_branch", {
        cwd: projectPath,
        repoRelPath: createTarget.repoRelPath,
        newBranch: newBranchName.trim(),
        baseBranch: createTarget.baseBranch,
      });
      const relPath = createTarget.repoRelPath;
      setCreateTarget(null);
      setNewBranchName("");
      await loadBranches(relPath);
      onRefreshGit();
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const q = query.trim().toLowerCase();

  const filteredRepos = useMemo(() => {
    if (!q) return repos;
    return repos.filter((r) => {
      if (r.name.toLowerCase().includes(q) || r.branch.toLowerCase().includes(q)) {
        return true;
      }
      const b = branchesMap[r.rel_path];
      if (!b) return false;
      return (
        b.local.some((name) => name.toLowerCase().includes(q)) ||
        b.remote.some((name) => name.toLowerCase().includes(q))
      );
    });
  }, [repos, q, branchesMap]);

  return (
    <div
      className="search-modal-backdrop"
      style={
        anchor && !pushModal
          ? { background: "transparent", paddingTop: 0 }
          : undefined
      }
      onClick={onClose}
    >
      <div
        className="search-modal branches-modal"
        style={
          anchor && !pushModal
            ? {
                position: "fixed",
                top: anchor.top,
                left: Math.min(anchor.left, window.innerWidth - 640),
                maxHeight: `calc(100vh - ${anchor.top + 16}px)`,
              }
            : undefined
        }
        onClick={(e) => {
          e.stopPropagation();
          setContextMenu(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <div className="search-modal-header">
          <Search size={15} className="search-modal-icon" />
          <input
            ref={searchInputRef}
            className="search-modal-input"
            placeholder="Поиск репозитория или ветки..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {busyAction && (
            <Loader2 size={14} className="spin-icon" style={{ color: "#58a6ff" }} />
          )}
          <button
            className="icon-btn"
            onClick={handleFetchAll}
            disabled={fetching}
            title="Обновить (git fetch)"
          >
            <RefreshCw size={14} className={fetching ? "spin-icon" : ""} />
          </button>
          <button className="icon-btn" onClick={onClose} title="Закрыть">
            <X size={14} />
          </button>
        </div>

        {errorMsg && (
          <div className="branches-error-banner">
            <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            <span className="branches-error-text">{errorMsg}</span>
            <button
              className="icon-btn"
              onClick={() => setErrorMsg(null)}
              title="Скрыть"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {createTarget && (
          <div className="branches-create-bar">
            <Plus size={13} />
            <span className="branches-create-label">
              Новая ветка от{" "}
              <strong className="mono">{createTarget.baseBranch}</strong>:
            </span>
            <input
              autoFocus
              className="branches-create-input mono"
              placeholder="feature/my-branch"
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreateBranch();
                if (e.key === "Escape") setCreateTarget(null);
              }}
            />
            <button className="btn-primary-sm" onClick={handleCreateBranch}>
              Создать
            </button>
            <button
              className="icon-btn"
              onClick={() => setCreateTarget(null)}
              title="Отмена"
            >
              <X size={13} />
            </button>
          </div>
        )}

        <div className="search-modal-results">
          {filteredRepos.length === 0 ? (
            <div className="search-modal-empty">Ничего не найдено</div>
          ) : (
            filteredRepos.map((repo) => {
              const isOpen = !!expandedRepos[repo.rel_path];
              const b = branchesMap[repo.rel_path];
              const isRemoteOpen = !!remoteExpanded[repo.rel_path];

              const sortedLocal = [...(b?.local ?? [])].sort((a, bName) => {
                if (a === b?.current) return -1;
                if (bName === b?.current) return 1;
                if (a === "master") return -1;
                if (bName === "master") return 1;
                return a.localeCompare(bName);
              });
              const localList = sortedLocal.filter(
                (name) => !q || name.toLowerCase().includes(q)
              );
              const showAllLocal = !!localShowAll[repo.rel_path] || !!q;
              const visibleLocal = showAllLocal
                ? localList
                : localList.slice(0, 5);
              const hasMoreLocal = !q && localList.length > 5;
              const remoteList = (b?.remote ?? []).filter(
                (name) => !q || name.toLowerCase().includes(q)
              );

              return (
                <div key={repo.rel_path || "__root__"} className="branches-repo">
                  <div
                    className="branches-repo-header"
                    onClick={() => toggleRepo(repo.rel_path)}
                  >
                    {isOpen ? (
                      <ChevronDown size={13} />
                    ) : (
                      <ChevronRight size={13} />
                    )}
                    <FolderGit2 size={14} className="git-folder-icon" />
                    <span className="branches-repo-name">{repo.name}</span>
                    {(() => {
                      const activeBranch = b?.current || repo.branch;
                      const st = syncMap[repo.rel_path]?.[activeBranch];
                      if (!st) return null;
                      return (
                        <span className="branches-sync-icons">
                          {st.behind > 0 && (
                            <span className="sync-arrow-pull" title={`Pull (${st.behind})`}>
                              <ArrowDownLeft size={13} />
                            </span>
                          )}
                          {st.ahead > 0 && (
                            <span className="sync-arrow-push" title={`Push (${st.ahead})`}>
                              <ArrowUpRight size={13} />
                            </span>
                          )}
                        </span>
                      );
                    })()}
                    <span className="git-repo-branch mono">
                      <GitBranch size={10} />
                      {b?.current || repo.branch}
                    </span>
                  </div>

                  {isOpen && (
                    <div className="branches-repo-body">
                      {!b ? (
                        <div className="branches-loading">Загрузка веток...</div>
                      ) : (
                        <>
                          <div className="branches-group-title">
                            Local ({localList.length})
                          </div>
                          {visibleLocal.map((branch) => {
                            const isCurrent = branch === b.current;
                            const sync = syncMap[repo.rel_path]?.[branch];
                            const ahead = sync?.ahead ?? 0;
                            const behind = sync?.behind ?? 0;
                            return (
                              <div
                                key={branch}
                                className={`branches-item ${
                                  isCurrent ? "current" : ""
                                }`}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  setContextMenu({
                                    x: e.clientX,
                                    y: e.clientY,
                                    repoRelPath: repo.rel_path,
                                    repoName: repo.name,
                                    baseBranch: branch,
                                    isRemote: false,
                                    isCurrent,
                                    ahead,
                                    behind,
                                  });
                                }}
                                title="ПКМ — действия с веткой"
                              >
                                <GitBranch size={12} />
                                <span className="mono">{branch}</span>
                                <span className="branches-sync-icons">
                                  {behind > 0 && (
                                    <span
                                      className="sync-arrow-pull"
                                      title={`Можно запулить (${behind})`}
                                    >
                                      <ArrowDownLeft size={13} />
                                    </span>
                                  )}
                                  {ahead > 0 && (
                                    <span
                                      className="sync-arrow-push"
                                      title={`Есть незапушенные коммиты (${ahead})`}
                                    >
                                      <ArrowUpRight size={13} />
                                    </span>
                                  )}
                                </span>
                                {isCurrent && (
                                  <Check
                                    size={12}
                                    className="branches-check-icon"
                                  />
                                )}
                              </div>
                            );
                          })}

                          {hasMoreLocal && (
                            <button
                              className="branches-show-more"
                              onClick={() =>
                                setLocalShowAll((prev) => ({
                                  ...prev,
                                  [repo.rel_path]: !prev[repo.rel_path],
                                }))
                              }
                            >
                              {showAllLocal
                                ? "Свернуть"
                                : `Показать все (${localList.length})`}
                            </button>
                          )}

                          <div
                            className="branches-group-title branches-group-toggle"
                            onClick={() =>
                              setRemoteExpanded((prev) => ({
                                ...prev,
                                [repo.rel_path]: !prev[repo.rel_path],
                              }))
                            }
                          >
                            {isRemoteOpen ? (
                              <ChevronDown size={12} />
                            ) : (
                              <ChevronRight size={12} />
                            )}
                            <span>Remote ({remoteList.length})</span>
                          </div>

                          {isRemoteOpen &&
                            remoteList.map((branch) => (
                              <div
                                key={branch}
                                className="branches-item"
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  setContextMenu({
                                    x: e.clientX,
                                    y: e.clientY,
                                    repoRelPath: repo.rel_path,
                                    repoName: repo.name,
                                    baseBranch: branch,
                                    isRemote: true,
                                    isCurrent: false,
                                    ahead: 0,
                                    behind: 0,
                                  });
                                }}
                                title="ПКМ — переключиться или создать ветку"
                              >
                                <GitBranch size={12} />
                                <span className="mono">{branch}</span>
                              </div>
                            ))}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {contextMenu && (
          <div
            className="branches-context-menu"
            style={{ top: contextMenu.y, left: contextMenu.x }}
            onClick={(e) => e.stopPropagation()}
          >
            {!contextMenu.isCurrent && (
              <button
                className="branches-context-item"
                onClick={() => {
                  const { repoRelPath, baseBranch, isRemote } = contextMenu;
                  setContextMenu(null);
                  handleCheckout(repoRelPath, baseBranch, isRemote);
                }}
              >
                <GitBranch size={13} />
                <span>
                  Переключиться на <strong>{contextMenu.baseBranch}</strong>
                </span>
              </button>
            )}
            {contextMenu.isCurrent && contextMenu.behind > 0 && (
              <button
                className="branches-context-item"
                onClick={() => {
                  const { repoRelPath } = contextMenu;
                  setContextMenu(null);
                  handlePull(repoRelPath);
                }}
              >
                <ArrowDownLeft size={13} color="#58a6ff" />
                <span>
                  Pull ({contextMenu.behind})
                </span>
              </button>
            )}
            {!contextMenu.isRemote && contextMenu.ahead > 0 && (
              <button
                className="branches-context-item"
                onClick={() => {
                  const { repoRelPath, repoName, baseBranch } = contextMenu;
                  setContextMenu(null);
                  openPushModal(repoRelPath, repoName, baseBranch);
                }}
              >
                <ArrowUpRight size={13} color="#3fb950" />
                <span>
                  Push ({contextMenu.ahead})...
                </span>
              </button>
            )}
            <button
              className="branches-context-item"
              onClick={() => {
                setCreateTarget({
                  repoRelPath: contextMenu.repoRelPath,
                  baseBranch: contextMenu.baseBranch,
                });
                setNewBranchName("");
                setContextMenu(null);
              }}
            >
              <Plus size={13} />
              <span>
                Создать ветку от <strong>{contextMenu.baseBranch}</strong>
              </span>
            </button>
          </div>
        )}
        {pushModal && (
          <div
            className="search-modal-backdrop"
            style={{ zIndex: 1200 }}
            onClick={() => !pushModal.pushing && setPushModal(null)}
          >
            <div
              className="search-modal push-confirm-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="search-modal-header">
                <ArrowUpRight size={15} color="#3fb950" />
                <span style={{ fontWeight: 600, fontSize: 13.5, flex: 1 }}>
                  Push: <span className="mono">{pushModal.repoName}</span> →{" "}
                  <span className="mono" style={{ color: "#58a6ff" }}>
                    {pushModal.branch}
                  </span>
                </span>
                <button
                  className="icon-btn"
                  disabled={pushModal.pushing}
                  onClick={() => setPushModal(null)}
                >
                  <X size={14} />
                </button>
              </div>

              <div className="push-split-body">
                {pushModal.loading ? (
                  <div className="branches-loading" style={{ display: "flex", alignItems: "center", gap: 8, padding: 14 }}>
                    <Loader2 size={14} className="spin-icon" />
                    <span>Загрузка изменений...</span>
                  </div>
                ) : (
                  <>
                    <div className="push-split-left">
                      <div className="branches-group-title">
                        Коммиты ({pushModal.preview?.commits.length ?? 0})
                      </div>
                      {(pushModal.preview?.commits ?? []).map((c, i) => (
                        <div key={i} className="push-commit-item mono" title={c}>
                          {c}
                        </div>
                      ))}

                      <div
                        className="branches-group-title"
                        style={{ marginTop: 10 }}
                      >
                        Изменённые файлы ({pushModal.preview?.files.length ?? 0})
                      </div>
                      {(pushModal.preview?.files ?? []).map((f) => (
                        <div
                          key={f.path}
                          className={`git-item ${
                            pushModal.selectedFile === f.path ? "active" : ""
                          }`}
                          onClick={() => selectPushFile(f.path)}
                          title={f.path}
                        >
                          <span className={`git-badge mono git-${f.status}`}>
                            {f.status}
                          </span>
                          <span className="git-path mono">{f.path}</span>
                        </div>
                      ))}
                    </div>

                    <div className="push-split-right mono">
                      {!pushModal.selectedFile ? (
                        <div className="search-modal-empty">
                          Выберите файл для просмотра изменений
                        </div>
                      ) : pushModal.diffLoading ? (
                        <div className="branches-loading" style={{ display: "flex", alignItems: "center", gap: 8, padding: 14 }}>
                          <Loader2 size={14} className="spin-icon" />
                          <span>Загрузка diff...</span>
                        </div>
                      ) : pushModal.fileDiff ? (
                        pushModal.fileDiff.split("\n").map((line, i) => {
                          let cls = "diff-line";
                          if (line.startsWith("+") && !line.startsWith("+++")) {
                            cls += " diff-add";
                          } else if (line.startsWith("-") && !line.startsWith("---")) {
                            cls += " diff-del";
                          } else if (line.startsWith("@@")) {
                            cls += " diff-hunk";
                          }
                          const toks = pushDiffTokens?.[i];
                          return (
                            <div key={i} className={cls}>
                              {toks
                                ? toks.map((t, ti) => (
                                    <span key={ti} style={{ color: t.color }}>
                                      {t.content}
                                    </span>
                                  ))
                                : line || " "}
                            </div>
                          );
                        })
                      ) : (
                        <div className="search-modal-empty">Нет diff</div>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="push-modal-footer">
                <button
                  className="btn-cancel-sm"
                  disabled={pushModal.pushing}
                  onClick={() => setPushModal(null)}
                >
                  Отмена
                </button>
                <button
                  className="btn-push-sm"
                  disabled={pushModal.loading || pushModal.pushing}
                  onClick={confirmPush}
                >
                  {pushModal.pushing && (
                    <Loader2 size={13} className="spin-icon" />
                  )}
                  <span>{pushModal.pushing ? "Отправка..." : "Push"}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
