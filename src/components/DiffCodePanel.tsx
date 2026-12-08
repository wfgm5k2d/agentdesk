import { useEffect, useMemo, useRef, useState } from "react";
import { codeToTokens, type ThemedToken } from "shiki";
import CodeMirror, { EditorView, type Extension } from "@uiw/react-codemirror";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import {
  ArrowDown,
  ArrowUp,
  Code,
  Download,
  Eye,
  MessageSquarePlus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import {
  detectLang,
  downloadAndLoadGrammar,
  tryLoadInstalledGrammar,
  type LangSpec,
} from "../utils/langRegistry";
import type { DiffReviewComment, RightPanelView } from "../types";

const githubDarkTheme = EditorView.theme(
  {
    "&": { backgroundColor: "#1e1f22", color: "#bcbec4" },
    ".cm-gutters": { backgroundColor: "#1e1f22", color: "#4e5157", borderRight: "1px solid #2b2d30" },
    ".cm-activeLineGutter": { backgroundColor: "#26282e" },
    ".cm-activeLine": { backgroundColor: "rgba(43, 45, 48, 0.55)" },
    ".cm-cursor": { borderLeftColor: "#ced0d6" },
  },
  { dark: true }
);

const githubHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: [tags.keyword, tags.modifier, tags.controlKeyword, tags.operatorKeyword], color: "#cf8e6d" },
    { tag: [tags.string, tags.special(tags.string)], color: "#6aab73" },
    { tag: [tags.number, tags.bool, tags.atom, tags.null], color: "#2aacb8" },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.definition(tags.function(tags.variableName))], color: "#56a8f5" },
    { tag: [tags.typeName, tags.className, tags.namespace, tags.tagName], color: "#ffc66d" },
    { tag: [tags.propertyName, tags.attributeName], color: "#c77dbb" },
    { tag: [tags.variableName, tags.definition(tags.variableName)], color: "#bcbec4" },
    { tag: [tags.comment, tags.lineComment, tags.blockComment], color: "#7a7e85", fontStyle: "italic" },
    { tag: [tags.operator, tags.punctuation, tags.bracket], color: "#bcbec4" },
    { tag: tags.meta, color: "#bbb529" },
  ])
);
interface DiffCodePanelProps {
  view: RightPanelView;
  width?: number;
  projectPath?: string;
  reviewComments?: DiffReviewComment[];
  onAddReviewComment?: (comment: Omit<DiffReviewComment, "id">) => void;
  onRemoveReviewComment?: (id: string) => void;
  hasPrevFile?: boolean;
  hasNextFile?: boolean;
  onPrevFile?: () => void;
  onNextFile?: () => void;
  selectedDiffLines?: Set<number>;
  isFullFileSelected?: boolean;
  onToggleDiffLine?: (
    filePath: string,
    rowIdx: number,
    allChangedIndices: number[],
    diffText: string
  ) => void;
  onStage: (filePath: string) => void;
  onRevert: (filePath: string) => void;
  onSaveFile: (filePath: string, content: string) => Promise<void>;
  onClose: () => void;
}

interface DiffRow {
  kind: "context" | "del" | "add" | "mod" | "hunk";
  leftNum?: number;
  leftText?: string;
  rightNum?: number;
  rightText?: string;
}

function parseSideBySideDiff(diffText: string): DiffRow[] {
  const lines = diffText.split("\n");
  const rows: DiffRow[] = [];
  let leftLine = 0;
  let rightLine = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (
      line.startsWith("diff --git") ||
      line.startsWith("index ") ||
      line.startsWith("--- ") ||
      line.startsWith("+++ ")
    ) {
      i++;
      continue;
    }

    if (line.startsWith("@@")) {
      const m = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (m) {
        leftLine = parseInt(m[1], 10);
        rightLine = parseInt(m[2], 10);
      }
      rows.push({ kind: "hunk", leftText: line, rightText: line });
      i++;
      continue;
    }

    if (line.startsWith("-")) {
      const dels: string[] = [];
      while (i < lines.length && lines[i].startsWith("-") && !lines[i].startsWith("---")) {
        dels.push(lines[i].slice(1));
        i++;
      }
      const adds: string[] = [];
      while (i < lines.length && lines[i].startsWith("+") && !lines[i].startsWith("+++")) {
        adds.push(lines[i].slice(1));
        i++;
      }

      const paired = Math.min(dels.length, adds.length);
      for (let k = 0; k < paired; k++) {
        rows.push({
          kind: "mod",
          leftNum: leftLine++,
          leftText: dels[k],
          rightNum: rightLine++,
          rightText: adds[k],
        });
      }
      for (let k = paired; k < dels.length; k++) {
        rows.push({
          kind: "del",
          leftNum: leftLine++,
          leftText: dels[k],
        });
      }
      for (let k = paired; k < adds.length; k++) {
        rows.push({
          kind: "add",
          rightNum: rightLine++,
          rightText: adds[k],
        });
      }
      continue;
    }

    if (line.startsWith("+")) {
      rows.push({
        kind: "add",
        rightNum: rightLine++,
        rightText: line.slice(1),
      });
      i++;
      continue;
    }

    if (line.startsWith(" ") || line === "") {
      if (leftLine > 0 || rightLine > 0) {
        const text = line.startsWith(" ") ? line.slice(1) : "";
        rows.push({
          kind: "context",
          leftNum: leftLine++,
          leftText: text,
          rightNum: rightLine++,
          rightText: text,
        });
      }
      i++;
      continue;
    }

    i++;
  }

  return rows;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderInlineMd(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, text, href) => {
    if (href.startsWith("#")) {
      return `<a href="${href}">${text}</a>`;
    }
    return `<a href="${href}" target="_blank" rel="noreferrer">${text}</a>`;
  });
  return out;
}

function renderMarkdownToHtml(md: string): string {
  const lines = md.split("\n");
  const html: string[] = [];
  let inCode = false;
  let codeBuf: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push("</ul>");
      inList = false;
    }
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      closeList();
      if (!inCode) {
        inCode = true;
        codeBuf = [];
      } else {
        inCode = false;
        html.push(
          `<div class="md-code-wrap"><button class="md-copy-btn" type="button">Copy</button><pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre></div>`
        );
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      continue;
    }
    if (/^---+$/.test(trimmed)) {
      closeList();
      html.push("<hr />");
      continue;
    }
    const hMatch = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (hMatch) {
      closeList();
      const lvl = hMatch[1].length;
      const slug = hMatch[2]
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, "")
        .trim()
        .replace(/\s+/g, "-");
      html.push(`<h${lvl} id="${slug}">${renderInlineMd(hMatch[2])}</h${lvl}>`);
      continue;
    }
    if (trimmed.startsWith("> ")) {
      closeList();
      html.push(`<blockquote>${renderInlineMd(trimmed.slice(2))}</blockquote>`);
      continue;
    }
    const liMatch = /^[-*+]\s+(.*)$/.exec(trimmed) || /^\d+\.\s+(.*)$/.exec(trimmed);
    if (liMatch) {
      if (!inList) {
        html.push("<ul>");
        inList = true;
      }
      html.push(`<li>${renderInlineMd(liMatch[1])}</li>`);
      continue;
    }
    closeList();
    html.push(`<p>${renderInlineMd(trimmed)}</p>`);
  }
  closeList();
  return html.join("\n");
}

export function DiffCodePanel({
  view,
  width = 430,
  projectPath = "",
  reviewComments = [],
  onAddReviewComment,
  onRemoveReviewComment,
  hasPrevFile = false,
  hasNextFile = false,
  onPrevFile,
  onNextFile,
  selectedDiffLines,
  isFullFileSelected = false,
  onToggleDiffLine,
  onStage,
  onRevert,
  onSaveFile,
  onClose,
}: DiffCodePanelProps) {
  const [draft, setDraft] = useState<string>("");
  const [savedContent, setSavedContent] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);
  const [langSpec, setLangSpec] = useState<LangSpec | null>(null);
  const [langExt, setLangExt] = useState<Extension | null>(null);
  const editorRef = useRef<EditorView | null>(null);
  const [leftTokens, setLeftTokens] = useState<ThemedToken[][] | null>(null);
  const [rightTokens, setRightTokens] = useState<ThemedToken[][] | null>(null);
  const [currentChangeIdx, setCurrentChangeIdx] = useState<number>(-1);
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [commentingRow, setCommentingRow] = useState<{
    idx: number;
    line: number;
  } | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [mdPreview, setMdPreview] = useState(false);

  const isMarkdown =
    view?.mode === "file" && /\.(md|markdown)$/i.test(view.filePath);

  const diffRows = useMemo(() => {
    if (view?.mode !== "diff" || !view.diffText) return [];
    return parseSideBySideDiff(view.diffText);
  }, [view?.mode, view?.mode === "diff" ? view.diffText : ""]);

  const allChangedIndices = useMemo(() => {
    const indices: number[] = [];
    diffRows.forEach((row, idx) => {
      if (row.kind === "del" || row.kind === "add" || row.kind === "mod") {
        indices.push(idx);
      }
    });
    return indices;
  }, [diffRows]);

  const changeBlocks = useMemo(() => {
    const blocks: number[] = [];
    let inChange = false;
    diffRows.forEach((row, idx) => {
      const isChange =
        row.kind === "del" || row.kind === "add" || row.kind === "mod";
      if (isChange && !inChange) {
        blocks.push(idx);
        inChange = true;
      } else if (!isChange) {
        inChange = false;
      }
    });
    return blocks;
  }, [diffRows]);

  useEffect(() => {
    setCurrentChangeIdx(-1);
  }, [view?.mode, view?.filePath, diffRows]);

  const jumpToChange = (nextIdx: number) => {
    if (nextIdx < 0) {
      if (hasPrevFile && onPrevFile) onPrevFile();
      return;
    }
    if (nextIdx >= changeBlocks.length) {
      if (hasNextFile && onNextFile) onNextFile();
      return;
    }
    setCurrentChangeIdx(nextIdx);
    const rowIdx = changeBlocks[nextIdx];
    rowRefs.current[rowIdx]?.scrollIntoView({
      block: "center",
      behavior: "smooth",
    });
  };

  useEffect(() => {
    if (view?.mode !== "diff" || diffRows.length === 0) {
      setLeftTokens(null);
      setRightTokens(null);
      return;
    }
    let cancelled = false;
    const ext = view.filePath.split(".").pop()?.toLowerCase() || "txt";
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

    const leftCode = diffRows.map((r) => r.leftText ?? "").join("\n");
    const rightCode = diffRows.map((r) => r.rightText ?? "").join("\n");

    Promise.all([
      codeToTokens(leftCode, { lang: lang as any, theme: shikiTheme }),
      codeToTokens(rightCode, { lang: lang as any, theme: shikiTheme }),
    ])
      .then(([l, r]) => {
        if (!cancelled) {
          setLeftTokens(l.tokens);
          setRightTokens(r.tokens);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLeftTokens(null);
          setRightTokens(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [view?.mode, view?.filePath, diffRows]);

  const targetLine = view?.mode === "file" ? view.line : undefined;

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !targetLine || view?.mode !== "file") return;
    const clampedLine = Math.min(Math.max(1, targetLine), editor.state.doc.lines);
    const lineInfo = editor.state.doc.line(clampedLine);
    editor.dispatch({
      selection: { anchor: lineInfo.from },
      effects: EditorView.scrollIntoView(lineInfo.from, { y: "center" }),
    });
    editor.focus();
  }, [targetLine, view?.mode, view?.filePath, draft]);
  const [needsInstall, setNeedsInstall] = useState<boolean>(false);
  const [installing, setInstalling] = useState<boolean>(false);
  const [installError, setInstallError] = useState<string | null>(null);

  useEffect(() => {
    if (!view || view.mode !== "file") {
      setLangSpec(null);
      setLangExt(null);
      setNeedsInstall(false);
      return;
    }

    setDraft(view.content);
    setSavedContent(view.content);

    const spec = detectLang(view.filePath);
    setLangSpec(spec);
    setLangExt(null);
    setNeedsInstall(false);

    if (spec) {
      tryLoadInstalledGrammar(spec).then((ext) => {
        if (ext) {
          setLangExt(ext);
          setNeedsInstall(false);
        } else {
          setNeedsInstall(true);
        }
      });
    }
  }, [view]);

  // Auto-save after 600ms of inactivity so Git Changes updates automatically
  useEffect(() => {
    if (!view || view.mode !== "file" || draft === savedContent) return;
    const timer = setTimeout(() => {
      handleSave();
    }, 600);
    return () => clearTimeout(timer);
  }, [draft, savedContent, view]);

  const handleInstallLang = async () => {
    if (!langSpec) return;
    setInstalling(true);
    setInstallError(null);
    try {
      const ext = await downloadAndLoadGrammar(langSpec);
      setLangExt(ext);
      setNeedsInstall(false);
    } catch (err) {
      setInstallError(String(err));
    } finally {
      setInstalling(false);
    }
  };

  const handleSave = async () => {
    if (!view || view.mode !== "file") return;
    setSaving(true);
    try {
      await onSaveFile(view.filePath, draft);
      setSavedContent(draft);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        if (view?.mode === "file" && draft !== savedContent) {
          e.preventDefault();
          handleSave();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [view, draft, savedContent]);

  if (!view) return null;

  const shortName = view.filePath.split("/").slice(-2).join("/");
  const isDirty = view.mode === "file" && draft !== savedContent;

  return (
    <aside className="right-panel" style={{ width }}>
      <div className="panel-header">
        <span className="mono" style={{ color: "var(--text-primary)", fontSize: 12 }} title={view.filePath}>
          {shortName}
          {isDirty ? " •" : ""}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {view.mode === "image" ? (
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            overflow: "auto",
            background: "#090c10",
          }}
        >
          <img
            src={view.dataUrl}
            alt={shortName}
            style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 6 }}
          />
        </div>
      ) : view.mode === "diff" ? (
            <>
              <button
                className="icon-btn"
                disabled={currentChangeIdx <= 0 && !hasPrevFile}
                style={{
                  opacity: currentChangeIdx <= 0 && !hasPrevFile ? 0.35 : 1,
                  cursor:
                    currentChangeIdx <= 0 && !hasPrevFile
                      ? "default"
                      : "pointer",
                }}
                onClick={() => jumpToChange(currentChangeIdx - 1)}
                title="Предыдущее изменение / файл"
              >
                <ArrowUp size={13} />
              </button>
              <button
                className="icon-btn"
                disabled={
                  (changeBlocks.length === 0 ||
                    currentChangeIdx >= changeBlocks.length - 1) &&
                  !hasNextFile
                }
                style={{
                  opacity:
                    (changeBlocks.length === 0 ||
                      currentChangeIdx >= changeBlocks.length - 1) &&
                    !hasNextFile
                      ? 0.35
                      : 1,
                  cursor:
                    (changeBlocks.length === 0 ||
                      currentChangeIdx >= changeBlocks.length - 1) &&
                    !hasNextFile
                      ? "default"
                      : "pointer",
                }}
                onClick={() => jumpToChange(currentChangeIdx + 1)}
                title="Следующее изменение / файл"
              >
                <ArrowDown size={13} />
              </button>
              <button className="btn-stage" onClick={() => onStage(view.filePath)}>
                Stage
              </button>
              <button className="btn-revert" onClick={() => onRevert(view.filePath)}>
                Revert
              </button>
            </>
          ) : view.mode === "file" ? (
            <>
              {isMarkdown && (
                <button
                  className={`pill-btn ${mdPreview ? "active" : ""}`}
                  style={{ height: 24, padding: "0 8px", fontSize: 11.5 }}
                  onClick={() => setMdPreview((v) => !v)}
                  title={mdPreview ? "Показать код" : "Предпросмотр Markdown"}
                >
                  {mdPreview ? <Code size={12} /> : <Eye size={12} />}
                  <span>{mdPreview ? "Code" : "Preview"}</span>
                </button>
              )}
              <button
                className="btn-stage"
              disabled={!isDirty || saving}
              style={{ opacity: isDirty ? 1 : 0.45, display: "inline-flex", alignItems: "center", gap: 4 }}
              onClick={handleSave}
              title="Сохранить (⌘S)"
            >
              <Save size={11} />
              <span>{saving ? "..." : "Save"}</span>
            </button>
            </>
          ) : null}
          <button className="icon-btn" onClick={onClose} title="Закрыть панель">
            <X size={14} />
          </button>
        </div>
      </div>

      {view.mode === "file" && needsInstall && langSpec && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "6px 10px",
            background: "rgba(31, 111, 235, 0.14)",
            borderBottom: "1px solid rgba(56, 139, 253, 0.35)",
            fontSize: 11.5,
            gap: 8,
          }}
        >
          <span style={{ color: "#c9d1d9" }}>
            Обнаружен <strong>{langSpec.name}</strong>. Подсветка не установлена.
            {installError && (
              <span style={{ color: "#ff7b72", marginLeft: 6 }}>{installError}</span>
            )}
          </span>
          <button
            className="pill-btn active"
            style={{ height: 22, fontSize: 11, padding: "0 8px" }}
            onClick={handleInstallLang}
            disabled={installing}
          >
            <Download size={11} />
            <span>{installing ? "Загрузка..." : "Установить"}</span>
          </button>
        </div>
      )}

      {view.mode === "image" ? (
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            overflow: "auto",
            background: "#090c10",
          }}
        >
          <img
            src={view.dataUrl}
            alt={shortName}
            style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 6 }}
          />
        </div>
      ) : view.mode === "diff" ? (
        <div className="diff-split-wrap mono">
          {view.diffText ? (
            <>
              <div className="diff-split-header">
                <div className="diff-split-col-title">До (HEAD)</div>
                <div className="diff-split-col-title">После (Текущий)</div>
              </div>
              <div className="diff-split-body">
                {diffRows.map((row, idx) => {
                  if (row.kind === "hunk") {
                    return (
                      <div key={idx} className="diff-split-hunk">
                        {row.leftText}
                      </div>
                    );
                  }
                  const leftCls =
                    row.kind === "del"
                      ? "diff-del"
                      : row.kind === "mod"
                      ? "diff-mod"
                      : "";
                  const rightCls =
                    row.kind === "add"
                      ? "diff-add"
                      : row.kind === "mod"
                      ? "diff-mod"
                      : "";
                  const lToks = leftTokens?.[idx];
                  const rToks = rightTokens?.[idx];
                  const isChangedRow =
                    row.kind === "del" ||
                    row.kind === "add" ||
                    row.kind === "mod";
                  const targetLine = row.rightNum ?? row.leftNum ?? 1;
                  const rowComments = reviewComments.filter(
                    (c) =>
                      c.relPath === view.filePath &&
                      c.startLine === targetLine
                  );
                  const isCommenting = commentingRow?.idx === idx;
                  return (
                    <div key={idx}>
                      <div
                        ref={(el) => {
                          rowRefs.current[idx] = el;
                        }}
                        className="diff-split-row"
                      >
                        <div className={`diff-split-cell ${leftCls}`}>
                          {isChangedRow && onToggleDiffLine && view.mode === "diff" && (
                            <input
                              type="checkbox"
                              className="diff-line-checkbox"
                              checked={isFullFileSelected || !!selectedDiffLines?.has(idx)}
                              onChange={() =>
                                onToggleDiffLine(
                                  view.filePath,
                                  idx,
                                  allChangedIndices,
                                  view.diffText
                                )
                              }
                              title="Выбрать строку для коммита"
                            />
                          )}
                          <span className="diff-ln">{row.leftNum ?? ""}</span>
                          <span className="diff-code">
                            {lToks
                              ? lToks.map((t, ti) => (
                                  <span key={ti} style={{ color: t.color }}>
                                    {t.content}
                                  </span>
                                ))
                              : row.leftText ?? ""}
                          </span>
                        </div>
                        <div className={`diff-split-cell ${rightCls}`}>
                          <span className="diff-ln diff-ln-with-btn">
                            {isChangedRow && onAddReviewComment && (
                              <button
                                className="diff-comment-btn"
                                title="Оставить комментарий"
                                onClick={() => {
                                  setCommentingRow({ idx, line: targetLine });
                                  setCommentDraft("");
                                }}
                              >
                                <MessageSquarePlus size={12} />
                              </button>
                            )}
                            <span>{row.rightNum ?? ""}</span>
                          </span>
                          <span className="diff-code">
                            {rToks
                              ? rToks.map((t, ti) => (
                                  <span key={ti} style={{ color: t.color }}>
                                    {t.content}
                                  </span>
                                ))
                              : row.rightText ?? ""}
                          </span>
                        </div>
                      </div>

                      {rowComments.map((c) => (
                        <div key={c.id} className="diff-comment-card">
                          <div className="diff-comment-card-header">
                            <span>
                              Строка {c.startLine}
                              {c.endLine !== c.startLine
                                ? `–${c.endLine}`
                                : ""}
                            </span>
                            {onRemoveReviewComment && (
                              <button
                                className="icon-btn"
                                onClick={() => onRemoveReviewComment(c.id)}
                                title="Удалить комментарий"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                          <div className="diff-comment-card-body">{c.text}</div>
                        </div>
                      ))}

                      {isCommenting && (
                        <div className="diff-comment-editor">
                          <textarea
                            autoFocus
                            className="diff-comment-textarea"
                            rows={3}
                            placeholder={`Комментарий к строке ${targetLine}...`}
                            value={commentDraft}
                            onChange={(e) => setCommentDraft(e.target.value)}
                          />
                          <div className="diff-comment-actions">
                            <button
                              className="btn-cancel-sm"
                              onClick={() => {
                                setCommentingRow(null);
                                setCommentDraft("");
                              }}
                            >
                              Отмена
                            </button>
                            <button
                              className="btn-commit-sm"
                              style={{ flex: "0 0 auto" }}
                              disabled={!commentDraft.trim()}
                              onClick={() => {
                                if (!commentDraft.trim()) return;
                                const fullPath = projectPath
                                  ? `${projectPath}/${view.filePath}`
                                  : view.filePath;
                                onAddReviewComment?.({
                                  filePath: fullPath,
                                  relPath: view.filePath,
                                  startLine: targetLine,
                                  endLine: targetLine,
                                  text: commentDraft.trim(),
                                });
                                setCommentingRow(null);
                                setCommentDraft("");
                              }}
                            >
                              Сохранить
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div style={{ padding: 16, color: "#8b949e" }}>Нет изменений для отображения.</div>
          )}
        </div>
      ) : isMarkdown && mdPreview ? (
        <div
          className="md-preview-body"
          onClick={(e) => {
            const btn = (e.target as HTMLElement).closest(".md-copy-btn");
            if (!btn) return;
            const code = btn.parentElement?.querySelector("pre code")?.textContent;
            if (code) {
              navigator.clipboard.writeText(code).catch(() => {});
              btn.textContent = "Copied!";
              setTimeout(() => {
                btn.textContent = "Copy";
              }, 1500);
            }
          }}
          dangerouslySetInnerHTML={{ __html: renderMarkdownToHtml(draft) }}
        />
      ) : (
        <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <CodeMirror
            value={draft}
            height="100%"
            theme={
              document.documentElement.getAttribute("data-theme") === "light"
                ? "light"
                : githubDarkTheme
            }
            extensions={langExt ? [githubHighlight, langExt] : [githubHighlight]}
            onCreateEditor={(editor) => {
              editorRef.current = editor;
            }}
            onChange={(val) => setDraft(val)}
            basicSetup={{
              lineNumbers: true,
              highlightActiveLineGutter: true,
              foldGutter: true,
              autocompletion: true,
              bracketMatching: true,
            }}
            style={{ fontSize: 12.5, height: "100%" }}
          />
        </div>
      )}
    </aside>
  );
}
