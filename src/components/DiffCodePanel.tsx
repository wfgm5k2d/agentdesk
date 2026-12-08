import { useEffect, useState } from "react";
import CodeMirror, { EditorView, type Extension } from "@uiw/react-codemirror";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { Download, Save, X } from "lucide-react";
import {
  detectLang,
  downloadAndLoadGrammar,
  tryLoadInstalledGrammar,
  type LangSpec,
} from "../utils/langRegistry";
import type { RightPanelView } from "../types";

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
  onStage: (filePath: string) => void;
  onRevert: (filePath: string) => void;
  onSaveFile: (filePath: string, content: string) => Promise<void>;
  onClose: () => void;
}

export function DiffCodePanel({
  view,
  width = 430,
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
        <span className="mono" style={{ color: "#e6edf3", fontSize: 12 }} title={view.filePath}>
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
              <button className="btn-stage" onClick={() => onStage(view.filePath)}>
                Stage
              </button>
              <button className="btn-revert" onClick={() => onRevert(view.filePath)}>
                Revert
              </button>
            </>
          ) : view.mode === "file" ? (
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
        <div className="code-scroll mono">
          {view.diffText ? (
            view.diffText.split("\n").map((line, i) => {
              let cls = "diff-line";
              if (line.startsWith("+") && !line.startsWith("+++")) cls += " diff-add";
              else if (line.startsWith("-") && !line.startsWith("---")) cls += " diff-del";
              else if (line.startsWith("@@")) cls += " diff-hunk";
              return (
                <div key={i} className={cls}>
                  {line || " "}
                </div>
              );
            })
          ) : (
            <div style={{ padding: 16, color: "#8b949e" }}>Нет изменений для отображения.</div>
          )}
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <CodeMirror
            value={draft}
            height="100%"
            theme={githubDarkTheme}
            extensions={langExt ? [githubHighlight, langExt] : [githubHighlight]}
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
