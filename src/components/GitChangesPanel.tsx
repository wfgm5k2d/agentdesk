import { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  GitBranch,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { GitFileStatus, GitRepoOverview } from "../types";

interface GitChangesPanelProps {
  projectPath: string;
  files: GitFileStatus[];
  repos?: GitRepoOverview[];
  activeFilePath?: string;
  selectedFiles?: Set<string>;
  onToggleFile?: (filePath: string) => void;
  onToggleGroup?: (filePaths: string[]) => void;
  onClearSelection?: () => void;
  partialFiles?: Record<string, { selected: Set<number>; diffText: string }>;
  onClearPartial?: (filePath: string) => void;
  onOpenDiff: (filePath: string) => void;
  onOpenFile: (filePath: string) => void;
  onRevert?: (filePath: string) => void;
  onRefreshGit?: () => void;
  onOpenPush?: (target?: {
    repoRelPath: string;
    repoName: string;
    branch: string;
  }) => void;
}

interface FolderGroup {
  dir: string;
  items: { file: GitFileStatus; name: string }[];
}

function groupByFolder(
  files: GitFileStatus[],
  stripPrefix?: string
): FolderGroup[] {
  const map = new Map<string, { file: GitFileStatus; name: string }[]>();

  for (const file of files) {
    let rel = file.path;
    if (stripPrefix && rel.startsWith(`${stripPrefix}/`)) {
      rel = rel.slice(stripPrefix.length + 1);
    }
    const idx = rel.lastIndexOf("/");
    const dir = idx === -1 ? "" : rel.slice(0, idx);
    const name = idx === -1 ? rel : rel.slice(idx + 1);
    const list = map.get(dir) ?? [];
    list.push({ file, name });
    map.set(dir, list);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dir, items]) => ({
      dir,
      items: items.sort((a, b) => a.name.localeCompare(b.name)),
    }));
}

function FolderList({
  files,
  stripPrefix,
  activeFilePath,
  selectedFiles,
  partialFiles,
  onToggleFile,
  onOpenDiff,
  onOpenFile,
  onContextMenuFile,
}: {
  files: GitFileStatus[];
  stripPrefix?: string;
  activeFilePath?: string;
  selectedFiles: Set<string>;
  partialFiles?: Record<string, { selected: Set<number>; diffText: string }>;
  onToggleFile: (filePath: string) => void;
  onOpenDiff: (filePath: string) => void;
  onOpenFile: (filePath: string) => void;
  onContextMenuFile: (e: React.MouseEvent, file: GitFileStatus) => void;
}) {
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>(
    {}
  );
  const groups = useMemo(
    () => groupByFolder(files, stripPrefix),
    [files, stripPrefix]
  );

  const toggleDir = (dir: string) => {
    setCollapsedDirs((prev) => ({ ...prev, [dir]: !prev[dir] }));
  };

  return (
    <>
      {groups.map((group) => {
        const isRoot = group.dir === "";
        const isCollapsed = !!collapsedDirs[group.dir];

        return (
          <div key={group.dir || "__root__"} className="git-folder-group">
            {!isRoot && (
              <div
                className="git-folder-header"
                onClick={() => toggleDir(group.dir)}
                title={group.dir}
              >
                {isCollapsed ? (
                  <ChevronRight size={12} />
                ) : (
                  <ChevronDown size={12} />
                )}
                {isCollapsed ? (
                  <Folder size={13} className="git-folder-icon" />
                ) : (
                  <FolderOpen size={13} className="git-folder-icon" />
                )}
                <span className="git-folder-name mono">{group.dir}</span>
                <span className="git-section-count">{group.items.length}</span>
              </div>
            )}

            {!isCollapsed &&
              group.items.map(({ file, name }) => (
                <div
                  key={file.path}
                  className={`git-item ${!isRoot ? "git-item-nested" : ""} ${
                    activeFilePath === file.path ? "active" : ""
                  }`}
                  onClick={() => onOpenDiff(file.path)}
                  onDoubleClick={() => onOpenFile(file.path)}
                  onContextMenu={(e) => onContextMenuFile(e, file)}
                  title={`${file.path} (двойной клик — открыть файл)`}
                >
                  <input
                    type="checkbox"
                    className="git-checkbox"
                    ref={(el) => {
                      if (el) {
                        el.indeterminate =
                          !selectedFiles.has(file.path) &&
                          !!partialFiles?.[file.path] &&
                          partialFiles[file.path].selected.size > 0;
                      }
                    }}
                    checked={selectedFiles.has(file.path)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => onToggleFile(file.path)}
                  />
                  <span className={`git-badge mono git-${file.status}`}>
                    {file.status}
                  </span>
                  <span
                    className={`git-path mono ${
                      file.status === "U"
                        ? "git-name-U"
                        : file.status === "D"
                        ? "git-name-D"
                        : file.staged || file.status === "A"
                        ? "git-name-staged"
                        : file.status === "M"
                        ? "git-name-M"
                        : ""
                    }`}
                  >
                    {name}
                  </span>
                </div>
              ))}
          </div>
        );
      })}
    </>
  );
}

function GitSection({
  title,
  files,
  repos,
  isMultiRepo,
  activeFilePath,
  selectedFiles,
  partialFiles,
  onToggleFile,
  onToggleGroup,
  onOpenDiff,
  onOpenFile,
  onContextMenuFile,
}: {
  title: string;
  files: GitFileStatus[];
  repos: GitRepoOverview[];
  isMultiRepo: boolean;
  activeFilePath?: string;
  selectedFiles: Set<string>;
  partialFiles?: Record<string, { selected: Set<number>; diffText: string }>;
  onToggleFile: (filePath: string) => void;
  onToggleGroup: (filePaths: string[]) => void;
  onOpenDiff: (filePath: string) => void;
  onOpenFile: (filePath: string) => void;
  onContextMenuFile: (e: React.MouseEvent, file: GitFileStatus) => void;
}) {
  const [sectionOpen, setSectionOpen] = useState(true);
  const [collapsedRepos, setCollapsedRepos] = useState<Record<string, boolean>>(
    {}
  );

  if (files.length === 0) return null;

  const toggleRepo = (name: string) => {
    setCollapsedRepos((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  return (
    <div className="git-section">
      <div
        className="git-section-header"
        onClick={() => setSectionOpen((v) => !v)}
      >
        {!isMultiRepo && (
          <input
            type="checkbox"
            className="git-checkbox"
            ref={(el) => {
              if (el) {
                const paths = files.map((f) => f.path);
                const all = paths.length > 0 && paths.every((p) => selectedFiles.has(p));
                const some =
                  !all &&
                  paths.some(
                    (p) =>
                      selectedFiles.has(p) ||
                      (!!partialFiles?.[p] && partialFiles[p].selected.size > 0)
                  );
                el.indeterminate = some;
              }
            }}
            checked={files.length > 0 && files.every((f) => selectedFiles.has(f.path))}
            onClick={(e) => e.stopPropagation()}
            onChange={() => onToggleGroup(files.map((f) => f.path))}
          />
        )}
        {sectionOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <span className="git-section-title">{title}</span>
        <span className="git-section-count">{files.length}</span>
      </div>

      {sectionOpen && (
        <div className="git-section-body">
          {isMultiRepo ? (
            repos.map((repo) => {
              const repoFiles =
                repo.rel_path === ""
                  ? files.filter(
                      (f) =>
                        !repos.some(
                          (other) =>
                            other.rel_path !== "" &&
                            f.path.startsWith(`${other.rel_path}/`)
                        )
                    )
                  : files.filter((f) => f.path.startsWith(`${repo.rel_path}/`));
              if (repoFiles.length === 0) return null;
              const isCollapsed = !!collapsedRepos[repo.name];

              const repoPaths = repoFiles.map((f) => f.path);
              const allChecked =
                repoPaths.length > 0 &&
                repoPaths.every((p) => selectedFiles.has(p));
              const someChecked =
                !allChecked &&
                repoPaths.some(
                  (p) =>
                    selectedFiles.has(p) ||
                    (!!partialFiles?.[p] && partialFiles[p].selected.size > 0)
                );

              return (
                <div key={repo.name} className="git-repo-group">
                  <div
                    className="git-repo-header"
                    onClick={() => toggleRepo(repo.name)}
                  >
                    <input
                      type="checkbox"
                      className="git-checkbox"
                      ref={(el) => {
                        if (el) el.indeterminate = someChecked;
                      }}
                      checked={allChecked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => onToggleGroup(repoPaths)}
                    />
                    {isCollapsed ? (
                      <ChevronRight size={12} />
                    ) : (
                      <ChevronDown size={12} />
                    )}
                    <span className="git-repo-name">{repo.name}</span>
                    <span className="git-section-count">
                      {repoFiles.length}
                    </span>
                    <span className="git-repo-branch mono">
                      <GitBranch size={10} />
                      {repo.branch}
                    </span>
                  </div>

                  {!isCollapsed && (
                    <div className="git-repo-body">
                      <FolderList
                        files={repoFiles}
                        stripPrefix={repo.rel_path}
                        activeFilePath={activeFilePath}
                        selectedFiles={selectedFiles}
                        partialFiles={partialFiles}
                        onToggleFile={onToggleFile}
                        onOpenDiff={onOpenDiff}
                        onOpenFile={onOpenFile}
                        onContextMenuFile={onContextMenuFile}
                      />
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <FolderList
              files={files}
              activeFilePath={activeFilePath}
              selectedFiles={selectedFiles}
              partialFiles={partialFiles}
              onToggleFile={onToggleFile}
              onOpenDiff={onOpenDiff}
              onOpenFile={onOpenFile}
              onContextMenuFile={onContextMenuFile}
            />
          )}
        </div>
      )}
    </div>
  );
}

export function GitChangesPanel({
  projectPath,
  files,
  repos = [],
  activeFilePath,
  selectedFiles: propSelectedFiles,
  onToggleFile: propToggleFile,
  onToggleGroup: propToggleGroup,
  onClearSelection,
  partialFiles = {},
  onClearPartial,
  onOpenDiff,
  onOpenFile,
  onRevert,
  onRefreshGit,
  onOpenPush,
}: GitChangesPanelProps) {
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    file: GitFileStatus;
  } | null>(null);
  const [localSelectedFiles, setLocalSelectedFiles] = useState<Set<string>>(new Set());
  const selectedFiles = propSelectedFiles ?? localSelectedFiles;
  const [commitMsg, setCommitMsg] = useState("");
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);

  const toggleFile = (filePath: string) => {
    if (propToggleFile) {
      propToggleFile(filePath);
      return;
    }
    onClearPartial?.(filePath);
    setLocalSelectedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(filePath)) next.delete(filePath);
      else next.add(filePath);
      return next;
    });
  };

  const toggleGroup = (filePaths: string[]) => {
    if (propToggleGroup) {
      propToggleGroup(filePaths);
      return;
    }
    for (const p of filePaths) {
      onClearPartial?.(p);
    }
    setLocalSelectedFiles((prev) => {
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

  const partialCount = Object.values(partialFiles).filter(
    (p) => p.selected.size > 0
  ).length;
  const totalSelectedCount = selectedFiles.size + partialCount;

  const buildPartialPatch = (
    diffText: string,
    selectedSet: Set<number>
  ): string | null => {
    const lines = diffText.split("\n");
    const headerLines: string[] = [];
    const bodyLines: string[] = [];
    let rowIdx = 0;
    let inBody = false;

    for (const line of lines) {
      if (!inBody) {
        if (line.startsWith("@@")) {
          inBody = true;
          rowIdx++;
        } else {
          headerLines.push(line);
        }
        continue;
      }
      if (line.startsWith("-")) {
        if (selectedSet.has(rowIdx)) {
          bodyLines.push(line);
        } else {
          bodyLines.push(" " + line.slice(1));
        }
        rowIdx++;
      } else if (line.startsWith("+")) {
        if (selectedSet.has(rowIdx)) {
          bodyLines.push(line);
        }
        rowIdx++;
      } else if (line.startsWith(" ")) {
        bodyLines.push(line);
        rowIdx++;
      }
    }

    if (bodyLines.length === 0) return null;
    const oldCount = bodyLines.filter((l) => l.startsWith(" ") || l.startsWith("-")).length;
    const newCount = bodyLines.filter((l) => l.startsWith(" ") || l.startsWith("+")).length;
    return [
      ...headerLines,
      `@@ -1,${oldCount} +1,${newCount} @@`,
      ...bodyLines,
      "",
    ].join("\n");
  };

  const handleCommit = async (andPush: boolean) => {
    if (totalSelectedCount === 0 || !commitMsg.trim()) return;
    setCommitting(true);
    setCommitError(null);
    try {
      const patches: { path: string; patch: string }[] = [];
      for (const [path, info] of Object.entries(partialFiles)) {
        if (!selectedFiles.has(path) && info.selected.size > 0) {
          const patch = buildPartialPatch(info.diffText, info.selected);
          if (patch) patches.push({ path, patch });
        }
      }

      await invoke<string>("commit_git_files", {
        cwd: projectPath,
        files: Array.from(selectedFiles),
        patches: patches.length > 0 ? patches : null,
        message: commitMsg.trim(),
      });
      if (onClearSelection) onClearSelection();
      else setLocalSelectedFiles(new Set());
      for (const p of Object.keys(partialFiles)) {
        onClearPartial?.(p);
      }
      setCommitMsg("");
      onRefreshGit?.();
      if (andPush) {
        const firstPath =
          Array.from(selectedFiles)[0] ||
          Object.keys(partialFiles)[0] ||
          "";
        const matchedRepo =
          repos.find(
            (r) => r.rel_path !== "" && firstPath.startsWith(`${r.rel_path}/`)
          ) || repos[0];
        onOpenPush?.(
          matchedRepo
            ? {
                repoRelPath: matchedRepo.rel_path,
                repoName: matchedRepo.name,
                branch: matchedRepo.branch,
              }
            : undefined
        );
      }
    } catch (err) {
      setCommitError(String(err));
    } finally {
      setCommitting(false);
    }
  };

  const changes = useMemo(
    () => files.filter((f) => f.status !== "U"),
    [files]
  );
  const unversioned = useMemo(
    () => files.filter((f) => f.status === "U"),
    [files]
  );

  const isMultiRepo =
    repos.length > 1 || (repos.length === 1 && repos[0].rel_path !== "");

  const handleContextMenuFile = (e: React.MouseEvent, file: GitFileStatus) => {
    if (file.status === "U" || !onRevert) return;
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, file });
  };

  return (
    <div
      className="git-list"
      onClick={() => ctxMenu && setCtxMenu(null)}
    >
      <GitSection
        title="Changes"
        files={changes}
        repos={repos}
        isMultiRepo={isMultiRepo}
        activeFilePath={activeFilePath}
        selectedFiles={selectedFiles}
        partialFiles={partialFiles}
        onToggleFile={toggleFile}
        onToggleGroup={toggleGroup}
        onOpenDiff={onOpenDiff}
        onOpenFile={onOpenFile}
        onContextMenuFile={handleContextMenuFile}
      />
      <GitSection
        title="Unversioned Files"
        files={unversioned}
        repos={repos}
        isMultiRepo={isMultiRepo}
        activeFilePath={activeFilePath}
        selectedFiles={selectedFiles}
        partialFiles={partialFiles}
        onToggleFile={toggleFile}
        onToggleGroup={toggleGroup}
        onOpenDiff={onOpenDiff}
        onOpenFile={onOpenFile}
        onContextMenuFile={handleContextMenuFile}
      />
      <div className="git-commit-box">
        {commitError && (
          <div className="git-commit-error">{commitError}</div>
        )}
        <textarea
          className="git-commit-input"
          placeholder="Сообщение коммита..."
          rows={2}
          value={commitMsg}
          onChange={(e) => setCommitMsg(e.target.value)}
        />
        <div className="git-commit-actions">
          <button
            className="btn-commit-sm"
            disabled={committing || totalSelectedCount === 0 || !commitMsg.trim()}
            onClick={() => handleCommit(false)}
          >
            {committing && <Loader2 size={12} className="spin-icon" />}
            <span>Commit ({totalSelectedCount})</span>
          </button>
          <button
            className="btn-push-sm"
            disabled={committing || totalSelectedCount === 0 || !commitMsg.trim()}
            onClick={() => handleCommit(true)}
          >
            {committing && <Loader2 size={12} className="spin-icon" />}
            <span>Commit & Push</span>
          </button>
        </div>
      </div>
      {ctxMenu && (
        <div
          className="branches-context-menu"
          style={{ top: ctxMenu.y, left: ctxMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="branches-context-item"
            onClick={() => {
              const target = ctxMenu.file.path;
              setCtxMenu(null);
              onRevert?.(target);
            }}
          >
            <RotateCcw size={13} />
            <span>Checkout (откатить изменения)</span>
          </button>
        </div>
      )}
    </div>
  );
}
