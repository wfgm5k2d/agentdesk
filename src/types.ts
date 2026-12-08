export type HarnessKind = "claude" | "agy" | "codex" | "zsh" | "custom";

export interface TerminalSession {
  id: string;
  title: string;
  harness: HarnessKind;
  command: string;
  cwd: string;
  status: "active" | "exited";
  createdAt: number;
  hasUnread?: boolean;
}

export interface GitFileStatus {
  path: string;
  status: string;
  staged: boolean;
}

export interface GitRepoOverview {
  name: string;
  rel_path: string;
  branch: string;
  files: GitFileStatus[];
}

export interface RepoBranches {
  current: string;
  local: string[];
  remote: string[];
}

export interface BranchSyncStatus {
  ahead: number;
  behind: number;
}

export interface PushPreview {
  commits: string[];
  files: GitFileStatus[];
}

export interface DiffReviewComment {
  id: string;
  filePath: string;
  relPath: string;
  startLine: number;
  endLine: number;
  text: string;
}

export interface GitOverview {
  is_repo: boolean;
  branch: string;
  files: GitFileStatus[];
  repos?: GitRepoOverview[];
}

export interface FileEntry {
  name: string;
  path: string;
  is_dir: boolean;
}

export interface TextSearchMatch {
  path: string;
  line: number;
  preview: string;
}

export type RightPanelView =
  | { mode: "diff"; filePath: string; diffText: string }
  | { mode: "file"; filePath: string; content: string; line?: number }
  | { mode: "image"; filePath: string; dataUrl: string }
  | null;
