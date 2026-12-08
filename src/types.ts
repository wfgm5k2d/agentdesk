export type HarnessKind = "claude" | "agy" | "codex" | "zsh" | "custom";

export interface TerminalSession {
  id: string;
  title: string;
  harness: HarnessKind;
  command: string;
  cwd: string;
  status: "active" | "exited";
  createdAt: number;
}

export interface GitFileStatus {
  path: string;
  status: string;
  staged: boolean;
}

export interface GitOverview {
  is_repo: boolean;
  branch: string;
  files: GitFileStatus[];
}

export interface FileEntry {
  name: string;
  path: string;
  is_dir: boolean;
}

export type RightPanelView =
  | { mode: "diff"; filePath: string; diffText: string }
  | { mode: "file"; filePath: string; content: string }
  | { mode: "image"; filePath: string; dataUrl: string }
  | null;
