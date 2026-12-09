import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileImage,
  FileJson,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { FileEntry, GitFileStatus } from "../types";

interface FileTreeDrawerProps {
  projectPath: string;
  selectedFile: string | null;
  gitFiles?: GitFileStatus[];
  width?: number;
  onSelectFile: (fullPath: string) => void;
  onRevertFile?: (relPath: string) => void;
  onClose: () => void;
}

interface TreeNodeProps {
  entry: FileEntry;
  depth: number;
  projectPath: string;
  selectedFile: string | null;
  selectedNodePath: string | null;
  revealPath?: string | null;
  gitMap: Map<string, GitFileStatus>;
  refreshKey: number;
  onSelectFile: (fullPath: string) => void;
  onSelectNode: (fullPath: string) => void;
  onContextMenu: (e: React.MouseEvent, targetDir: string) => void;
}

function parentDir(fullPath: string): string {
  const idx = fullPath.lastIndexOf("/");
  return idx > 0 ? fullPath.slice(0, idx) : "/";
}

function getFileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  if (["png", "jpg", "jpeg", "gif", "svg", "webp", "ico"].includes(ext)) {
    return <FileImage size={13} color="#bc8cff" />;
  }
  if (["json", "yaml", "yml", "toml", "env", "ini"].includes(ext)) {
    return <FileJson size={13} color="#d29922" />;
  }
  if (
    ["rs", "ts", "tsx", "js", "jsx", "py", "go", "php", "cpp", "c", "h", "java", "rb", "swift", "kt", "css", "html", "sql"].includes(ext)
  ) {
    return <FileCode2 size={13} color="#58a6ff" />;
  }
  return <FileText size={13} color="#8b949e" />;
}

function TreeNode({
  entry,
  depth,
  projectPath,
  selectedFile,
  selectedNodePath,
  revealPath,
  gitMap,
  refreshKey,
  onSelectFile,
  onSelectNode,
  onContextMenu,
}: TreeNodeProps) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<FileEntry[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (entry.is_dir && selectedFile && selectedFile.startsWith(entry.path + "/")) {
      setExpanded(true);
      if (!loaded) {
        invoke<FileEntry[]>("list_dir", { dirPath: entry.path })
          .then((res) => {
            setChildren(res);
            setLoaded(true);
          })
          .catch(() => {});
      }
    }
  }, [selectedFile, entry.is_dir, entry.path, loaded]);

  useEffect(() => {
    if (entry.is_dir && expanded) {
      invoke<FileEntry[]>("list_dir", { dirPath: entry.path })
        .then((res) => {
          setChildren(res);
          setLoaded(true);
        })
        .catch(() => {});
    }
  }, [refreshKey]);

  useEffect(() => {
    if (
      entry.is_dir &&
      revealPath &&
      revealPath.startsWith(`${entry.path}/`)
    ) {
      if (!loaded) {
        invoke<FileEntry[]>("list_dir", { dirPath: entry.path })
          .then((items) => {
            setChildren(items);
            setLoaded(true);
            setExpanded(true);
          })
          .catch(() => {});
      } else {
        setExpanded(true);
      }
    }
  }, [revealPath, entry.is_dir, entry.path, loaded]);

  const toggle = async () => {
    onSelectNode(entry.path);
    if (!entry.is_dir) {
      onSelectFile(entry.path);
      return;
    }
    const next = !expanded;
    setExpanded(next);
    if (next && !loaded) {
      try {
        const res = await invoke<FileEntry[]>("list_dir", { dirPath: entry.path });
        setChildren(res);
        setLoaded(true);
      } catch {
        setChildren([]);
      }
    }
  };

  const isSelected = selectedFile === entry.path;
  const relPath = entry.path.startsWith(projectPath + "/")
    ? entry.path.slice(projectPath.length + 1)
    : entry.name;
  const gitInfo = gitMap.get(relPath);
  const gitStatus = gitInfo?.status;
  const nameColor =
    gitStatus === "U"
      ? "#f85149"
      : gitStatus === "M"
      ? "#d29922"
      : gitStatus === "A"
      ? "#3fb950"
      : undefined;

  return (
    <div>
      <div
        className={`tree-row mono ${isSelected ? "active" : ""}`}
        style={{ paddingLeft: `${8 + depth * 14}px`, color: nameColor }}
        onClick={toggle}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContextMenu(e, entry.is_dir ? entry.path : parentDir(entry.path));
        }}
        title={entry.path}
      >
        {entry.is_dir ? (
          expanded ? (
            <ChevronDown size={13} color="#8b949e" />
          ) : (
            <ChevronRight size={13} color="#8b949e" />
          )
        ) : (
          <span style={{ width: 13, display: "inline-block" }} />
        )}
        {entry.is_dir ? (
          <Folder size={13} color="#58a6ff" />
        ) : (
          getFileIcon(entry.name)
        )}
        <span
          className={
            gitInfo?.status === "U"
              ? "git-name-U"
              : gitInfo?.status === "D"
              ? "git-name-D"
              : gitInfo?.staged || gitInfo?.status === "A"
              ? "git-name-staged"
              : gitInfo?.status === "M"
              ? "git-name-M"
              : ""
          }
          style={{ overflow: "hidden", textOverflow: "ellipsis" }}
        >
          {entry.name}
        </span>
      </div>

      {entry.is_dir && expanded && (
        <div>
          {children.map((child) => (
            <TreeNode
              key={child.path}
              entry={child}
              depth={depth + 1}
              projectPath={projectPath}
              selectedFile={selectedFile}
              selectedNodePath={selectedNodePath}
              revealPath={revealPath}
              gitMap={gitMap}
              refreshKey={refreshKey}
              onSelectFile={onSelectFile}
              onSelectNode={onSelectNode}
              onContextMenu={onContextMenu}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function FileTreeDrawer({
  projectPath,
  selectedFile,
  gitFiles = [],
  width = 215,
  onSelectFile,
  onRevertFile,
  onClose,
}: FileTreeDrawerProps) {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedNodePath, setSelectedNodePath] = useState<string | null>(
    selectedFile
  );
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  useEffect(() => {
    const timer = setInterval(() => {
      setRefreshKey((k) => k + 1);
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (selectedFile) {
      setSelectedNodePath(selectedFile);
    }
  }, [selectedFile]);
  const [menu, setMenu] = useState<{ x: number; y: number; targetDir: string } | null>(null);
  const [creating, setCreating] = useState<{ kind: "file" | "dir"; targetDir: string } | null>(null);
  const [newName, setNewName] = useState("");
  const gitMap = new Map(gitFiles.map((f) => [f.path, f]));

  useEffect(() => {
    invoke<FileEntry[]>("list_dir", { dirPath: projectPath })
      .then(setEntries)
      .catch(() => setEntries([]));
  }, [projectPath, refreshKey]);

  useEffect(() => {
    const closeMenu = () => setMenu(null);
    window.addEventListener("click", closeMenu);
    return () => window.removeEventListener("click", closeMenu);
  }, []);

  const handleContextMenu = (e: React.MouseEvent, targetDir: string) => {
    setMenu({ x: e.clientX, y: e.clientY, targetDir });
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creating || !newName.trim()) {
      setCreating(null);
      return;
    }
    const fullPath = `${creating.targetDir}/${newName.trim()}`;
    try {
      if (creating.kind === "file") {
        await invoke("create_file", { filePath: fullPath });
        setRefreshKey((k) => k + 1);
        onSelectFile(fullPath);
      } else {
        await invoke("create_dir", { dirPath: fullPath });
        setRefreshKey((k) => k + 1);
      }
    } catch {
      // ignore if exists
    } finally {
      setCreating(null);
      setNewName("");
    }
  };

  return (
    <aside
      className="files-drawer"
      style={{ width }}
      tabIndex={-1}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
          const sel = window.getSelection()?.toString();
          if (!sel && selectedNodePath) {
            e.preventDefault();
            navigator.clipboard.writeText(selectedNodePath).catch(() => {});
          }
        }
      }}
    >
      <div className="panel-header">
        <span>PROJECT FILES</span>
        <button className="icon-btn" onClick={onClose} title="Свернуть (Ctrl+B)">
          <X size={14} />
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleCreateSubmit}
          style={{
            padding: "6px 8px",
            borderBottom: "1px solid #30363d",
            background: "#161b22",
          }}
        >
          <input
            className="modal-input mono"
            style={{ height: 26, fontSize: 12 }}
            placeholder={creating.kind === "file" ? "filename.ext" : "folder-name"}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onBlur={() => setCreating(null)}
            autoFocus
          />
        </form>
      )}

      {renamingPath && (
        <div
          style={{
            padding: "6px 8px",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            gap: 4,
          }}
        >
          <input
            autoFocus
            className="inline-rename-input mono"
            style={{ flex: 1, width: "auto" }}
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={async (e) => {
              if (e.key === "Enter" && renameValue.trim()) {
                const slash = renamingPath.lastIndexOf("/");
                const parent = slash === -1 ? projectPath : renamingPath.slice(0, slash);
                const newPath = `${parent}/${renameValue.trim()}`;
                try {
                  await invoke("rename_path", {
                    oldPath: renamingPath,
                    newPath,
                  });
                  setRefreshKey((k) => k + 1);
                } catch {
                  // ignore
                }
                setRenamingPath(null);
              } else if (e.key === "Escape") {
                setRenamingPath(null);
              }
            }}
            onBlur={() => setRenamingPath(null)}
          />
        </div>
      )}

      <div
        className="tree-scroll"
        onContextMenu={(e) => {
          e.preventDefault();
          handleContextMenu(e, projectPath);
        }}
      >
        {entries.map((entry) => (
          <TreeNode
            key={entry.path}
            entry={entry}
            depth={0}
            projectPath={projectPath}
            selectedFile={selectedFile}
            selectedNodePath={selectedNodePath}
            revealPath={selectedFile}
            gitMap={gitMap}
            refreshKey={refreshKey}
            onSelectFile={onSelectFile}
            onSelectNode={setSelectedNodePath}
            onContextMenu={handleContextMenu}
          />
        ))}
      </div>

      {menu && (
        <div
          style={{
            position: "fixed",
            left: menu.x,
            top: menu.y,
            zIndex: 100,
            background: "var(--bg-header)",
            border: "1px solid var(--border)",
            borderRadius: 7,
            padding: 4,
            minWidth: 155,
            boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="tree-row"
            onClick={() => {
              setCreating({ kind: "file", targetDir: menu.targetDir });
              setNewName("");
              setMenu(null);
            }}
          >
            <FilePlus size={13} color="#58a6ff" />
            <span>Новый файл</span>
          </div>
          <div
            className="tree-row"
            onClick={() => {
              setCreating({ kind: "dir", targetDir: menu.targetDir });
              setNewName("");
              setMenu(null);
            }}
          >
            <FolderPlus size={13} color="#3fb950" />
            <span>Новая папка</span>
          </div>
          {(() => {
            const target = selectedNodePath || selectedFile;
            if (!target) return null;
            const name = target.split("/").pop() || target;
            return (
              <>
                <div
                  className="tree-row"
                  onClick={() => {
                    setRenamingPath(target);
                    setRenameValue(name);
                    setMenu(null);
                  }}
                >
                  <Pencil size={13} color="#58a6ff" />
                  <span>Переименовать</span>
                </div>
                <div
                  className="tree-row"
                  onClick={async () => {
                    setMenu(null);
                    try {
                      await invoke("delete_path", { targetPath: target });
                      setRefreshKey((k) => k + 1);
                    } catch {
                      // ignore
                    }
                  }}
                >
                  <Trash2 size={13} color="#f85149" />
                  <span>Удалить</span>
                </div>
              </>
            );
          })()}
          {(() => {
            const target = selectedNodePath || selectedFile;
            if (!target || !onRevertFile) return null;
            const rel = target.startsWith(projectPath + "/")
              ? target.slice(projectPath.length + 1)
              : target;
            const st = gitMap.get(rel)?.status;
            if (!st || st === "U") return null;
            return (
              <div
                className="tree-row"
                onClick={() => {
                  setMenu(null);
                  onRevertFile(rel);
                }}
              >
                <RotateCcw size={13} color="#f85149" />
                <span>Checkout (откатить)</span>
              </div>
            );
          })()}
        </div>
      )}
    </aside>
  );
}
