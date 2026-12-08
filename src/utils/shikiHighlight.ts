import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@uiw/react-codemirror";
import { RangeSetBuilder } from "@codemirror/state";
import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import darkPlus from "shiki/themes/dark-plus.mjs";

let highlighterPromise: Promise<HighlighterCore> | null = null;
const loadedLangs = new Set<string>();

function getHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighterCore({
      themes: [darkPlus],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
  }
  return highlighterPromise;
}

export async function ensureShikiLangFromCode(langId: string, code: string): Promise<boolean> {
  try {
    const hl = await getHighlighter();
    if (loadedLangs.has(langId)) return true;

    const patched = code
      .replace(/from\s*["']\//g, 'from"https://cdn.jsdelivr.net/')
      .replace(/import\s*["']\//g, 'import"https://cdn.jsdelivr.net/');

    const blob = new Blob([patched], { type: "application/javascript" });
    const blobUrl = URL.createObjectURL(blob);
    try {
      const mod = await import(/* @vite-ignore */ blobUrl);
      await hl.loadLanguage(mod.default ?? mod);
      loadedLangs.add(langId);
      return true;
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  } catch {
    return false;
  }
}

function buildDecorations(view: EditorView, hl: HighlighterCore, langId: string): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const text = view.state.doc.toString();
  if (!text || !loadedLangs.has(langId)) {
    return builder.finish();
  }

  try {
    const { tokens } = hl.codeToTokens(text, {
      lang: langId,
      theme: "dark-plus",
    });

    let offset = 0;
    for (let lineIdx = 0; lineIdx < tokens.length; lineIdx++) {
      const lineTokens = tokens[lineIdx];
      for (const token of lineTokens) {
        const len = token.content.length;
        if (len > 0 && token.color) {
          builder.add(
            offset,
            offset + len,
            Decoration.mark({ attributes: { style: `color: ${token.color}` } })
          );
        }
        offset += len;
      }
      offset += 1; // newline
    }
  } catch {
    // ignore tokenization errors on partial edits
  }

  return builder.finish();
}

export async function createShikiExtensionFromCode(langId: string, code: string) {
  const ok = await ensureShikiLangFromCode(langId, code);
  if (!ok) return null;
  const hl = await getHighlighter();

  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, hl, langId);
      }

      update(update: ViewUpdate) {
        if (update.docChanged) {
          this.decorations = buildDecorations(update.view, hl, langId);
        }
      }
    },
    {
      decorations: (v) => v.decorations,
    }
  );
}
