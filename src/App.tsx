import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Check,
  FolderOpen,
  GitBranch,
  Loader2,
  Moon,
  PanelLeft,
  Plus,
  Settings,
  Sun,
  Terminal as TerminalIcon,
  X,
} from "lucide-react";
import { TerminalPane } from "./components/TerminalPane";
import { FileTreeDrawer } from "./components/FileTreeDrawer";
import { DiffCodePanel } from "./components/DiffCodePanel";
import { GitChangesPanel } from "./components/GitChangesPanel";
import { FileSearchModal, TextSearchModal } from "./components/SearchModals";
import { GitBranchesModal } from "./components/GitBranchesModal";
import { getStoredLocale, t, type Locale } from "./i18n";
import {
  getStoredKeybindings,
  matchesShortcut,
  type KeybindingsMap,
} from "./keybindings";
import { CustomLaunchModal } from "./components/CustomLaunchModal";
import { SettingsModal } from "./components/SettingsModal";
import type {
  DiffReviewComment,
  GitOverview,
  HarnessKind,
  RightPanelView,
  TerminalSession,
} from "./types";

function makeId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function App() {
  const [projectPath, setProjectPath] = useState<string>("");
  const [sessions, setSessions] = useState<TerminalSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [showFiles, setShowFiles] = useState<boolean>(false);
  const [gitOverview, setGitOverview] = useState<GitOverview>({
    is_repo: false,
    branch: "",
    files: [],
  });
  const [rightPanel, setRightPanel] = useState<RightPanelView>(null);
  const [selectedTreeFile, setSelectedTreeFile] = useState<string | null>(null);
  const [showCustomModal, setShowCustomModal] = useState<boolean>(false);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [showFileSearch, setShowFileSearch] = useState<boolean>(false);
  const [showTextSearch, setShowTextSearch] = useState<boolean>(false);
  const [showBranchesModal, setShowBranchesModal] = useState<boolean>(false);
  const [branchesAnchor, setBranchesAnchor] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const branchBtnRef = useRef<HTMLButtonElement>(null);
  const [initialPushTarget, setInitialPushTarget] = useState<{
    repoRelPath: string;
    repoName: string;
    branch: string;
  } | null>(null);
  const [reviewComments, setReviewComments] = useState<DiffReviewComment[]>([]);
  const [pushStatus, setPushStatus] = useState<{
    state: "pushing" | "done" | "error";
    label: string;
    detail?: string;
  } | null>(null);
  const [pushErrorExpanded, setPushErrorExpanded] = useState(false);
  const [pushErrorAnchor, setPushErrorAnchor] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const pushPillRef = useRef<HTMLDivElement>(null);
  const [sessionMenu, setSessionMenu] = useState<{
    x: number;
    y: number;
    sessionId: string;
    title: string;
    source: "sidebar" | "tab";
  } | null>(null);
  const [renamingSession, setRenamingSession] = useState<{
    id: string;
    source: "sidebar" | "tab";
  } | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  useEffect(() => {
    const close = () => setSessionMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  const saveSessionRename = (id: string, nextTitle: string) => {
    const trimmed = nextTitle.trim();
    if (!trimmed) {
      setRenamingSession(null);
      return;
    }
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title: trimmed } : s))
    );
    try {
      const raw = localStorage.getItem("agentdesk.sessionTitles");
      const map = raw ? JSON.parse(raw) : {};
      map[id] = trimmed;
      localStorage.setItem("agentdesk.sessionTitles", JSON.stringify(map));
    } catch {
      // ignore storage errors
    }
    setRenamingSession(null);
  };

  const changeSessionFolder = async (sessionId: string) => {
    const target = sessions.find((s) => s.id === sessionId);
    const selected = await open({
      directory: true,
      multiple: false,
      defaultPath: target?.cwd || projectPath,
    });
    if (!selected || typeof selected !== "string") return;
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, cwd: selected } : s))
    );
    invoke("write_pty", {
      id: sessionId,
      data: `cd "${selected}"\r`,
    }).catch(() => {});
    if (sessionId === activeSessionId) {
      setProjectPath(selected);
    }
  };

  const handleBackgroundPush = async (
    repoRelPath: string,
    repoName: string,
    branch: string
  ) => {
    setPushErrorExpanded(false);
    setPushStatus({ state: "pushing", label: `Push ${repoName}/${branch}...` });
    try {
      await invoke<string>("push_git_branch", {
        cwd: projectPath,
        repoRelPath,
        branch,
      });
      setPushStatus({ state: "done", label: `Pushed ${branch}` });
      refreshGit();
      setTimeout(() => {
        setPushStatus((cur) => (cur?.state === "done" ? null : cur));
      }, 3000);
    } catch (err) {
      const msg = String(err);
      setPushStatus({
        state: "error",
        label: `Push error: ${msg}`,
        detail: msg,
      });
    }
  };
  const [selectedGitFiles, setSelectedGitFiles] = useState<Set<string>>(
    new Set()
  );
  const [partialFiles, setPartialFiles] = useState<
    Record<string, { selected: Set<number>; diffText: string }>
  >({});

  const clearPartialFor = (filePath: string) => {
    setPartialFiles((prev) => {
      if (!prev[filePath]) return prev;
      const copy = { ...prev };
      delete copy[filePath];
      return copy;
    });
  };

  const handleToggleGitFile = (filePath: string) => {
    clearPartialFor(filePath);
    setSelectedGitFiles((prev) => {
      const next = new Set(prev);
      if (next.has(filePath)) next.delete(filePath);
      else next.add(filePath);
      return next;
    });
  };

  const handleToggleGitGroup = (filePaths: string[]) => {
    for (const p of filePaths) clearPartialFor(p);
    setSelectedGitFiles((prev) => {
      const next = new Set(prev);
      const allSelected = filePaths.every((p) => next.has(p));
      if (allSelected) {
        for (const p of filePaths) next.delete(p);
      } else {
        for (const p of filePaths) next.add(p);
      }
      return next;
    });
  };

  const handleToggleDiffLine = (
    filePath: string,
    rowIdx: number,
    allChangedIndices: number[],
    diffText: string
  ) => {
    if (selectedGitFiles.has(filePath)) {
      setSelectedGitFiles((prev) => {
        const next = new Set(prev);
        next.delete(filePath);
        return next;
      });
      const remaining = new Set(allChangedIndices.filter((i) => i !== rowIdx));
      if (remaining.size > 0) {
        setPartialFiles((prev) => ({
          ...prev,
          [filePath]: { selected: remaining, diffText },
        }));
      }
      return;
    }

    const cur = partialFiles[filePath]?.selected ?? new Set<number>();
    const next = new Set(cur);
    if (next.has(rowIdx)) next.delete(rowIdx);
    else next.add(rowIdx);

    if (next.size === 0) {
      clearPartialFor(filePath);
    } else if (
      allChangedIndices.length > 0 &&
      next.size === allChangedIndices.length
    ) {
      clearPartialFor(filePath);
      setSelectedGitFiles((prev) => new Set(prev).add(filePath));
    } else {
      setPartialFiles((prev) => ({
        ...prev,
        [filePath]: { selected: next, diffText },
      }));
    }
  };

  const sendReviewToAgent = () => {
    if (reviewComments.length === 0 || !activeSessionId) return;
    const body = reviewComments
      .map((c, idx) => {
        const lines =
          c.startLine === c.endLine
            ? `${c.startLine}`
            : `${c.startLine}-${c.endLine}`;
        return `${idx + 1}. File: ${c.filePath}\n   Lines: ${lines}\n   Comment: ${c.text}`;
      })
      .join("\n\n");
    const payload = `Code review comments:\n\n${body}\n`;
    invoke("write_pty", { id: activeSessionId, data: payload }).catch(() => {});
    setReviewComments([]);
  };
  const [theme, setTheme] = useState<"light" | "dark">(
    () => (localStorage.getItem("agentdesk.theme") as "light" | "dark") || "light"
  );
  const [locale, setLocale] = useState<Locale>(getStoredLocale);
  const [keybindings, setKeybindings] = useState<KeybindingsMap>(
    getStoredKeybindings
  );

  useEffect(() => {
    const onKbChange = (e: Event) => {
      const next = (e as CustomEvent<KeybindingsMap>).detail;
      if (next) setKeybindings(next);
    };
    window.addEventListener("agentdesk-keybindings-change", onKbChange);
    return () =>
      window.removeEventListener("agentdesk-keybindings-change", onKbChange);
  }, []);

  useEffect(() => {
    const onLocaleChange = (e: Event) => {
      const next = (e as CustomEvent<Locale>).detail;
      if (next === "ru" || next === "en") setLocale(next);
    };
    window.addEventListener("agentdesk-locale-change", onLocaleChange);
    return () =>
      window.removeEventListener("agentdesk-locale-change", onLocaleChange);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("agentdesk.theme", theme);
  }, [theme]);

  const switchSession = (id: string) => {
    setActiveSessionId(id);
    const target = sessions.find((s) => s.id === id);
    if (target?.cwd && target.cwd !== projectPath) {
      setProjectPath(target.cwd);
    }
  };

  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  useEffect(() => {
    let lastShiftTime = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (matchesShortcut(e, keybindings.textSearch)) {
        e.preventDefault();
        setShowFileSearch(false);
        setShowTextSearch(true);
        return;
      }

      if (matchesShortcut(e, keybindings.toggleFiles)) {
        e.preventDefault();
        setShowFiles((v) => !v);
        return;
      }

      if (matchesShortcut(e, keybindings.revertFile)) {
        const target =
          rightPanel?.mode === "diff"
            ? rightPanel.filePath
            : selectedTreeFile?.startsWith(projectPath + "/")
            ? selectedTreeFile.slice(projectPath.length + 1)
            : null;
        if (target) {
          e.preventDefault();
          handleRevertFile(target);
        }
        return;
      }

      if (matchesShortcut(e, keybindings.stageFile)) {
        const target =
          rightPanel?.mode === "diff"
            ? rightPanel.filePath
            : selectedTreeFile?.startsWith(projectPath + "/")
            ? selectedTreeFile.slice(projectPath.length + 1)
            : null;
        if (target) {
          e.preventDefault();
          handleStageFile(target);
        }
        return;
      }

      if (e.key === "Shift" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.repeat) return;
        const now = Date.now();
        if (now - lastShiftTime < 350) {
          lastShiftTime = 0;
          setShowTextSearch(false);
          setShowFileSearch(true);
        } else {
          lastShiftTime = now;
        }
      } else {
        lastShiftTime = 0;
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
  const [leftWidth, setLeftWidth] = useState<number>(264);
  const [filesWidth, setFilesWidth] = useState<number>(215);
  const [rightWidth, setRightWidth] = useState<number>(430);

  const startResize = useCallback(
    (panel: "left" | "files" | "right", startX: number) => {
      const initial =
        panel === "left" ? leftWidth : panel === "files" ? filesWidth : rightWidth;
      document.body.style.cursor = "col-resize";

      const onMove = (e: MouseEvent) => {
        const delta = e.clientX - startX;
        const winW = window.innerWidth;
        const filesSpace = showFiles ? filesWidth + 4 : 0;
        const rightSpace = rightPanel ? rightWidth + 4 : 0;

        if (panel === "left") {
          const max = Math.max(50, winW - filesSpace - 50 - rightSpace - 4);
          setLeftWidth(Math.min(max, Math.max(50, initial + delta)));
        } else if (panel === "files") {
          const max = Math.max(50, winW - leftWidth - 4 - 50 - rightSpace - 4);
          setFilesWidth(Math.min(max, Math.max(50, initial + delta)));
        } else {
          const max = Math.max(50, winW - leftWidth - 4 - filesSpace - 50 - 4);
          setRightWidth(Math.min(max, Math.max(50, initial - delta)));
        }
      };

      const onUp = () => {
        document.body.style.cursor = "";
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [leftWidth, filesWidth, rightWidth]
  );

  useEffect(() => {
    const saved = localStorage.getItem("agentdesk.lastProject");
    if (saved) {
      setProjectPath(saved);
      return;
    }
    invoke<string>("get_default_workspace")
      .then((dir) => setProjectPath(dir))
      .catch(() => setProjectPath("/"));
  }, []);

  const refreshGit = useCallback(async () => {
    if (!projectPath) return;
    try {
      const overview = await invoke<GitOverview>("get_git_overview", {
        cwd: projectPath,
      });
      setGitOverview(overview);
    } catch {
      setGitOverview({ is_repo: false, branch: "", files: [] });
    }
  }, [projectPath]);

  useEffect(() => {
    refreshGit();
    const timer = setInterval(refreshGit, 2500);
    return () => clearInterval(timer);
  }, [refreshGit]);

  const startSession = useCallback(
    (harness: HarnessKind, customTitle?: string, customCommand?: string) => {
      if (!projectPath) return;
      const count = sessions.filter((s) => s.harness === harness).length + 1;
      const commandMap: Record<HarnessKind, string> = {
        claude: "claude",
        agy: "agy",
        codex: "codex",
        zsh: "",
        custom: customCommand || "",
      };
      const title =
        customTitle ||
        (harness === "zsh" ? `Terminal #${count}` : `${harness} #${count}`);
      const newSession: TerminalSession = {
        id: makeId(),
        title,
        harness,
        command: customCommand ?? commandMap[harness],
        cwd: projectPath,
        status: "active",
        createdAt: Date.now(),
      };
      setSessions((prev) => [...prev, newSession]);
      setActiveSessionId(newSession.id);
    },
    [projectPath, sessions]
  );

  // Open an initial zsh tab once projectPath is loaded
  useEffect(() => {
    if (projectPath && sessions.length === 0) {
      startSession("zsh", "Terminal • main", "");
    }
  }, [projectPath]);

  // Ctrl+B / Cmd+B shortcut to toggle Files drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setShowFiles((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const closeSession = async (id: string) => {
    await invoke("kill_pty", { id }).catch(() => {});
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeSessionId === id) {
        setActiveSessionId(next.length > 0 ? next[next.length - 1].id : null);
      }
      return next;
    });
  };

  const handleSessionExit = useCallback((id: string) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, status: "exited" } : s))
    );
  }, []);

  const handlePickProject = async () => {
    const selected = await open({
      directory: true,
      multiple: false,
      defaultPath: projectPath || undefined,
      title: "Выберите папку проекта",
    });
    if (typeof selected === "string" && selected) {
      localStorage.setItem("agentdesk.lastProject", selected);
      setProjectPath(selected);
      if (activeSessionId) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSessionId ? { ...s, cwd: selected } : s
          )
        );
      }
      setRightPanel(null);
      setSelectedTreeFile(null);
    }
  };

  const handleOpenGitDiff = async (filePath: string) => {
    try {
      const diffText = await invoke<string>("get_git_diff", {
        cwd: projectPath,
        filePath,
      });
      setSelectedTreeFile(null);
      setRightPanel({ mode: "diff", filePath, diffText });
    } catch (err) {
      setRightPanel({
        mode: "diff",
        filePath,
        diffText: `Ошибка получения diff: ${String(err)}`,
      });
    }
  };

  const handleOpenFile = async (fullPath: string, line?: number) => {
    const ext = fullPath.split(".").pop()?.toLowerCase() || "";
    const mimeMap: Record<string, string> = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      svg: "image/svg+xml",
      webp: "image/webp",
      ico: "image/x-icon",
    };
    if (mimeMap[ext]) {
      try {
        const b64 = await invoke<string>("read_file_base64", { filePath: fullPath });
        setSelectedTreeFile(fullPath);
        setRightPanel({
          mode: "image",
          filePath: fullPath,
          dataUrl: `data:${mimeMap[ext]};base64,${b64}`,
        });
      } catch (err) {
        setSelectedTreeFile(fullPath);
        setRightPanel({
          mode: "file",
          filePath: fullPath,
          content: `Не удалось открыть изображение: ${String(err)}`,
        });
      }
      return;
    }

    try {
      const content = await invoke<string>("read_file_content", {
        filePath: fullPath,
      });
      setSelectedTreeFile(fullPath);
      setRightPanel({ mode: "file", filePath: fullPath, content, line });
    } catch (err) {
      setSelectedTreeFile(fullPath);
      setRightPanel({
        mode: "file",
        filePath: fullPath,
        content: `Не удалось прочитать файл: ${String(err)}`,
      });
    }
  };

  const handleStageFile = async (filePath: string) => {
    await invoke("stage_git_file", { cwd: projectPath, filePath }).catch(() => {});
    await refreshGit();
    await handleOpenGitDiff(filePath);
  };

  const handleRevertFile = async (filePath: string) => {
    await invoke("revert_git_file", { cwd: projectPath, filePath }).catch(() => {});
    await refreshGit();
    setRightPanel(null);
  };

  const handleSaveFile = async (filePath: string, content: string) => {
    await invoke("write_file_content", { filePath, content });
    await refreshGit();
  };

  const projectName = projectPath.split("/").filter(Boolean).pop() || projectPath;

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <button
            className="pill-btn"
            onClick={handlePickProject}
            title={projectPath}
          >
            <FolderOpen size={14} color="#58a6ff" />
            <span>{projectName}</span>
          </button>

          {gitOverview.is_repo && (
            <button
              ref={branchBtnRef}
              className="branch-badge mono"
              style={{ cursor: "pointer" }}
              onClick={() => {
                const rect = branchBtnRef.current?.getBoundingClientRect();
                setBranchesAnchor(
                  rect ? { top: rect.bottom + 6, left: rect.left } : null
                );
                setInitialPushTarget(null);
                setShowBranchesModal(true);
              }}
              title={t(locale, "manageBranches")}
            >
              <GitBranch size={12} />
              <span>{gitOverview.branch}</span>
            </button>
          )}

          <button
            className={`pill-btn ${showFiles ? "active" : ""}`}
            onClick={() => setShowFiles((v) => !v)}
            title={t(locale, "showHideFiles")}
          >
            <PanelLeft size={14} />
            <span>Files (⌃B)</span>
          </button>
        </div>

        <div className="topbar-right">
          <button
            className="pill-btn"
            onClick={() => setShowCustomModal(true)}
            title="Запустить свою CLI-команду или API-агента"
          >
            <TerminalIcon size={13} />
            <span>Custom / API</span>
          </button>
          {pushStatus && (
            <div
              ref={pushPillRef}
              className={`push-status-pill mono ${pushStatus.state}`}
              title={pushStatus.state === "error" ? "Нажмите, чтобы увидеть полный текст ошибки" : pushStatus.label}
              onClick={() => {
                if (pushStatus.state === "error") {
                  const rect = pushPillRef.current?.getBoundingClientRect();
                  setPushErrorAnchor(
                    rect ? { top: rect.bottom + 6, left: rect.left } : null
                  );
                  setPushErrorExpanded((v) => !v);
                }
              }}
            >
              {pushStatus.state === "pushing" && (
                <Loader2 size={12} className="spin-icon" />
              )}
              {pushStatus.state === "done" && <Check size={12} />}
              <span className="push-status-label">{pushStatus.label}</span>
              {(pushStatus.state === "pushing" || pushStatus.state === "error") && (
                <button
                  className="push-pill-close"
                  title={pushStatus.state === "pushing" ? "Отменить Push" : "Закрыть"}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (pushStatus.state === "pushing") {
                      invoke("cancel_git_push").catch(() => {});
                    } else {
                      setPushStatus(null);
                      setPushErrorExpanded(false);
                    }
                  }}
                >
                  <X size={11} />
                </button>
              )}
            </div>
          )}
          {reviewComments.length > 0 && (
            <button
              className="btn-send-review"
              disabled={!activeSessionId}
              onClick={sendReviewToAgent}
              title={t(locale, "sendToAgentTitle")}
            >
              {t(locale, "sendToAgent")} ({reviewComments.length})
            </button>
          )}
          <button
            className="pill-btn"
            onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
            title={
              theme === "light"
                ? t(locale, "switchToDark")
                : t(locale, "switchToLight")
            }
          >
            {theme === "light" ? <Moon size={14} /> : <Sun size={14} />}
          </button>
          <button
            className="pill-btn"
            onClick={() => setShowSettings(true)}
            title="Настройки языков подсветки"
          >
            <Settings size={13} />
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="workspace">
        {/* Left Sidebar: Quick Start + Active Sessions + Git */}
        <aside className="left-sidebar" style={{ width: leftWidth }}>
          <div className="section-block">
            <div className="section-title">Quick Start</div>
            <div className="quick-grid">
              <button
                className="launch-btn launch-claude mono"
                onClick={() => startSession("claude")}
              >
                + claude
              </button>
              <button
                className="launch-btn launch-agy mono"
                onClick={() => startSession("agy")}
              >
                + agy
              </button>
              <button
                className="launch-btn launch-codex mono"
                onClick={() => startSession("codex")}
              >
                + codex
              </button>
              <button
                className="launch-btn mono"
                onClick={() => startSession("zsh")}
              >
                + Terminal
              </button>
            </div>
          </div>

          <div className="section-block">
            <div className="section-title">
              <span>
                {t(locale, "activeSessions")} ({sessions.length})
              </span>
            </div>
            <div className="session-list">
              {sessions.map((s) => {
                const folderName = s.cwd.split("/").filter(Boolean).pop() || "/";
                return (
                  <div
                    key={s.id}
                    className={`session-item ${
                      s.id === activeSessionId ? "active" : ""
                    }`}
                    onClick={() => switchSession(s.id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setSessionMenu({
                        x: e.clientX,
                        y: e.clientY,
                        sessionId: s.id,
                        title: s.title,
                        source: "sidebar",
                      });
                    }}
                  >
                    <div className="session-meta">
                      <div className="session-name-row">
                        <span
                          className={`status-dot ${
                            s.status === "active" ? "dot-active" : "dot-exited"
                          }`}
                        />
                        {renamingSession?.id === s.id &&
                        renamingSession.source === "sidebar" ? (
                          <input
                            autoFocus
                            className="inline-rename-input mono"
                            value={renameDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                saveSessionRename(s.id, renameDraft);
                              } else if (e.key === "Escape") {
                                setRenamingSession(null);
                              }
                            }}
                            onBlur={() => setRenamingSession(null)}
                          />
                        ) : (
                          <span className="mono">{s.title}</span>
                        )}
                      </div>
                      <div className="session-sub mono">{folderName}</div>
                    </div>
                    <button
                      className="icon-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeSession(s.id);
                      }}
                      title="Закрыть сессию"
                    >
                      <X size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="section-block" style={{ borderBottom: "none" }}>
            <div className="section-title">
              <span>
                {t(locale, "gitChanges")} ({gitOverview.files.length})
              </span>
            </div>

            {!gitOverview.is_repo ? (
              <div style={{ fontSize: 12, color: "#6e7681" }}>
                {t(locale, "notGitRepo")}
              </div>
            ) : gitOverview.files.length === 0 ? (
              <div style={{ fontSize: 12, color: "#6e7681" }}>
                {t(locale, "noChangedFiles")}
              </div>
            ) : (
              <GitChangesPanel
                projectPath={projectPath}
                files={gitOverview.files}
                repos={gitOverview.repos}
                activeFilePath={
                  rightPanel?.mode === "diff" ? rightPanel.filePath : undefined
                }
                selectedFiles={selectedGitFiles}
                onToggleFile={handleToggleGitFile}
                onToggleGroup={handleToggleGitGroup}
                onClearSelection={() => setSelectedGitFiles(new Set())}
                partialFiles={partialFiles}
                onClearPartial={clearPartialFor}
                onOpenDiff={handleOpenGitDiff}
                onOpenFile={(filePath) => {
                  const fullPath = `${projectPath}/${filePath}`;
                  setShowFiles(true);
                  handleOpenFile(fullPath);
                }}
                onRevert={handleRevertFile}
                onRefreshGit={refreshGit}
                onOpenPush={(target) => {
                  setInitialPushTarget(target ?? null);
                  setShowBranchesModal(true);
                }}
              />
            )}
          </div>
        </aside>

        <div
          className="resizer"
          onMouseDown={(e) => {
            e.preventDefault();
            startResize("left", e.clientX);
          }}
        />

        {/* Collapsible Safari-style Project Files Drawer */}
        {showFiles && projectPath && (
          <>
            <FileTreeDrawer
              projectPath={projectPath}
              selectedFile={selectedTreeFile}
              gitFiles={gitOverview.files}
              width={filesWidth}
              onSelectFile={handleOpenFile}
              onRevertFile={handleRevertFile}
              onClose={() => setShowFiles(false)}
            />
            <div
              className="resizer"
              onMouseDown={(e) => {
                e.preventDefault();
                startResize("files", e.clientX);
              }}
            />
          </>
        )}

        {/* Center: Multi-tab Native PTY Terminal */}
        <main className="terminal-area">
          <div className="terminal-tabs">
            {sessions.map((s) => (
              <div
                key={s.id}
                className={`term-tab mono ${
                  s.id === activeSessionId ? "active" : ""
                }`}
                onClick={() => switchSession(s.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setSessionMenu({
                    x: e.clientX,
                    y: e.clientY,
                    sessionId: s.id,
                    title: s.title,
                    source: "tab",
                  });
                }}
              >
                <span
                  className={`status-dot ${
                    s.status === "active" ? "dot-active" : "dot-exited"
                  }`}
                />
                {renamingSession?.id === s.id &&
                renamingSession.source === "tab" ? (
                  <input
                    autoFocus
                    className="inline-rename-input mono"
                    value={renameDraft}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        saveSessionRename(s.id, renameDraft);
                      } else if (e.key === "Escape") {
                        setRenamingSession(null);
                      }
                    }}
                    onBlur={() => setRenamingSession(null)}
                  />
                ) : (
                  <span>{s.title}</span>
                )}
                <button
                  className="icon-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeSession(s.id);
                  }}
                  title="Закрыть вкладку"
                >
                  <X size={12} />
                </button>
              </div>
            ))}

            <button
              className="new-tab-btn"
              onClick={() => startSession("zsh")}
              title={t(locale, "openTerminal")}
            >
              <Plus size={14} />
            </button>
          </div>

          <div className="terminal-viewport">
            {sessions.length === 0 ? (
              <div className="empty-center">
                <div>{t(locale, "noTerminalTabs")}</div>
                <button
                  className="pill-btn active"
                  onClick={() => startSession("zsh")}
                >
                  <Plus size={14} />
                  {t(locale, "openTerminal")}
                </button>
              </div>
            ) : (
              sessions.map((s) => (
                <TerminalPane
                  key={s.id}
                  session={s}
                  isActive={s.id === activeSessionId}
                  onExit={handleSessionExit}
                />
              ))
            )}
          </div>
        </main>

        {/* Right Panel: Live Git Diff / File Viewer */}
        {rightPanel && (
          <>
            <div
              className="resizer"
              onMouseDown={(e) => {
                e.preventDefault();
                startResize("right", e.clientX);
              }}
            />
            <DiffCodePanel
              view={rightPanel}
              width={rightWidth}
              projectPath={projectPath}
              reviewComments={reviewComments}
              onAddReviewComment={(c) =>
                setReviewComments((prev) => [
                  ...prev,
                  { ...c, id: `${Date.now()}-${Math.random()}` },
                ])
              }
              onRemoveReviewComment={(id) =>
                setReviewComments((prev) => prev.filter((c) => c.id !== id))
              }
              selectedDiffLines={
                rightPanel.mode === "diff"
                  ? partialFiles[rightPanel.filePath]?.selected
                  : undefined
              }
              isFullFileSelected={
                rightPanel.mode === "diff" &&
                selectedGitFiles.has(rightPanel.filePath)
              }
              onToggleDiffLine={handleToggleDiffLine}
              hasPrevFile={
                rightPanel.mode === "diff" &&
                gitOverview.files.findIndex((f) => f.path === rightPanel.filePath) > 0
              }
              hasNextFile={
                rightPanel.mode === "diff" &&
                (() => {
                  const idx = gitOverview.files.findIndex(
                    (f) => f.path === rightPanel.filePath
                  );
                  return idx >= 0 && idx < gitOverview.files.length - 1;
                })()
              }
              onPrevFile={() => {
                if (rightPanel.mode !== "diff") return;
                const idx = gitOverview.files.findIndex(
                  (f) => f.path === rightPanel.filePath
                );
                if (idx > 0) handleOpenGitDiff(gitOverview.files[idx - 1].path);
              }}
              onNextFile={() => {
                if (rightPanel.mode !== "diff") return;
                const idx = gitOverview.files.findIndex(
                  (f) => f.path === rightPanel.filePath
                );
                if (idx >= 0 && idx < gitOverview.files.length - 1) {
                  handleOpenGitDiff(gitOverview.files[idx + 1].path);
                }
              }}
              onStage={handleStageFile}
              onRevert={handleRevertFile}
              onSaveFile={handleSaveFile}
              onClose={() => setRightPanel(null)}
            />
          </>
        )}
      </div>

      {showCustomModal && (
        <CustomLaunchModal
          onClose={() => setShowCustomModal(false)}
          onLaunch={(title, cmd) => startSession("custom", title, cmd)}
        />
      )}

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}

      {showFileSearch && (
        <FileSearchModal
          projectPath={projectPath}
          onClose={() => setShowFileSearch(false)}
          onSelectFile={(fullPath) => {
            setShowFiles(true);
            handleOpenFile(fullPath);
          }}
        />
      )}

      {showTextSearch && (
        <TextSearchModal
          projectPath={projectPath}
          onClose={() => setShowTextSearch(false)}
          onSelectFile={(fullPath, line) => {
            setShowFiles(true);
            handleOpenFile(fullPath, line);
          }}
        />
      )}

      {pushErrorExpanded && pushStatus?.state === "error" && (
        <div
          className="search-modal-backdrop"
          style={{ background: "transparent", paddingTop: 0 }}
          onClick={() => setPushErrorExpanded(false)}
        >
          <div
            className="search-modal"
            style={{
              width: 560,
              minHeight: 140,
              ...(pushErrorAnchor
                ? {
                    position: "fixed",
                    top: pushErrorAnchor.top,
                    left: Math.min(pushErrorAnchor.left, window.innerWidth - 580),
                  }
                : {}),
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="search-modal-header">
              <span style={{ fontWeight: 600, fontSize: 13, color: "var(--accent-red)", flex: 1 }}>
                Ошибка Push
              </span>
              <button
                className="icon-btn"
                onClick={() => setPushErrorExpanded(false)}
              >
                <X size={14} />
              </button>
            </div>
            <div
              className="mono"
              style={{
                padding: 14,
                fontSize: 12,
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                color: "var(--text-primary)",
                maxHeight: 320,
                overflow: "auto",
              }}
            >
              {pushStatus.detail || pushStatus.label}
            </div>
          </div>
        </div>
      )}

      {sessionMenu && (
        <div
          className="branches-context-menu"
          style={{ top: sessionMenu.y, left: sessionMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="branches-context-item"
            onClick={() => {
              const id = sessionMenu.sessionId;
              setSessionMenu(null);
              changeSessionFolder(id);
            }}
          >
            <FolderOpen size={13} />
            <span>{t(locale, "changeFolder")}</span>
          </button>
          <button
            className="branches-context-item"
            onClick={() => {
              setRenamingSession({
                id: sessionMenu.sessionId,
                source: sessionMenu.source,
              });
              setRenameDraft(sessionMenu.title);
              setSessionMenu(null);
            }}
          >
            <span>{t(locale, "rename")}</span>
          </button>
        </div>
      )}

      {showBranchesModal && (
        <GitBranchesModal
          projectPath={projectPath}
          repos={gitOverview.repos ?? []}
          initialPushTarget={initialPushTarget}
          anchor={branchesAnchor}
          onStartPush={handleBackgroundPush}
          onClose={() => {
            setShowBranchesModal(false);
            setInitialPushTarget(null);
            setBranchesAnchor(null);
          }}
          onRefreshGit={refreshGit}
        />
      )}
    </div>
  );
}
export default App;
