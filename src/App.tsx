import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  FolderOpen,
  GitBranch,
  PanelLeft,
  Plus,
  RefreshCw,
  Settings,
  Terminal as TerminalIcon,
  X,
} from "lucide-react";
import { TerminalPane } from "./components/TerminalPane";
import { FileTreeDrawer } from "./components/FileTreeDrawer";
import { DiffCodePanel } from "./components/DiffCodePanel";
import { CustomLaunchModal } from "./components/CustomLaunchModal";
import { SettingsModal } from "./components/SettingsModal";
import type {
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
        (harness === "zsh" ? `zsh #${count}` : `${harness} #${count}`);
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
      startSession("zsh", "zsh • main", "");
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

  const handleOpenFile = async (fullPath: string) => {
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
      setRightPanel({ mode: "file", filePath: fullPath, content });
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
            <div className="branch-badge mono" title="Текущая Git-ветка">
              <GitBranch size={12} />
              <span>{gitOverview.branch}</span>
            </div>
          )}

          <button
            className={`pill-btn ${showFiles ? "active" : ""}`}
            onClick={() => setShowFiles((v) => !v)}
            title="Показать/скрыть структуру проекта (Ctrl+B)"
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
                + zsh
              </button>
            </div>
          </div>

          <div className="section-block">
            <div className="section-title">
              <span>Active Sessions ({sessions.length})</span>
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
                    onClick={() => setActiveSessionId(s.id)}
                  >
                    <div className="session-meta">
                      <div className="session-name-row">
                        <span
                          className={`status-dot ${
                            s.status === "active" ? "dot-active" : "dot-exited"
                          }`}
                        />
                        <span className="mono">{s.title}</span>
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
              <span>Git Changes ({gitOverview.files.length})</span>
              <button
                className="icon-btn"
                onClick={refreshGit}
                title="Обновить Git-статус"
              >
                <RefreshCw size={12} />
              </button>
            </div>

            {!gitOverview.is_repo ? (
              <div style={{ fontSize: 12, color: "#6e7681" }}>
                Не Git-репозиторий
              </div>
            ) : gitOverview.files.length === 0 ? (
              <div style={{ fontSize: 12, color: "#6e7681" }}>
                Нет изменённых файлов
              </div>
            ) : (
              <div className="git-list">
                {gitOverview.files.map((f) => (
                  <div
                    key={f.path}
                    className={`git-item ${
                      rightPanel?.mode === "diff" &&
                      rightPanel.filePath === f.path
                        ? "active"
                        : ""
                    }`}
                    onClick={() => handleOpenGitDiff(f.path)}
                    onDoubleClick={() => {
                      const fullPath = `${projectPath}/${f.path}`;
                      setShowFiles(true);
                      handleOpenFile(fullPath);
                    }}
                    title={`${f.path} (двойной клик — открыть файл)`}
                  >
                    <span className={`git-badge mono git-${f.status}`}>
                      {f.status}
                    </span>
                    <span className="git-path mono">{f.path}</span>
                  </div>
                ))}
              </div>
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
                onClick={() => setActiveSessionId(s.id)}
              >
                <span
                  className={`status-dot ${
                    s.status === "active" ? "dot-active" : "dot-exited"
                  }`}
                />
                <span>{s.title}</span>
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
              title="Открыть новую вкладку терминала (zsh)"
            >
              <Plus size={14} />
            </button>
          </div>

          <div className="terminal-viewport">
            {sessions.length === 0 ? (
              <div className="empty-center">
                <div>Нет активных вкладок терминала</div>
                <button
                  className="pill-btn active"
                  onClick={() => startSession("zsh")}
                >
                  <Plus size={14} />
                  Открыть терминал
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
    </div>
  );
}
export default App;
