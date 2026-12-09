export type KeybindingAction =
  | "textSearch"
  | "toggleFiles"
  | "revertFile"
  | "stageFile";

export type KeybindingsMap = Record<KeybindingAction, string>;

const STORAGE_KEY = "agentdesk.keybindings";

export const DEFAULT_KEYBINDINGS: KeybindingsMap = {
  textSearch: "Mod+Shift+F",
  toggleFiles: "Ctrl+B",
  revertFile: "Mod+Alt+Z",
  stageFile: "Mod+Alt+A",
};

export function getStoredKeybindings(): KeybindingsMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_KEYBINDINGS, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_KEYBINDINGS };
}

export function setStoredKeybindings(map: KeybindingsMap) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  window.dispatchEvent(
    new CustomEvent("agentdesk-keybindings-change", { detail: map })
  );
}

export function formatShortcutFromEvent(e: KeyboardEvent): string | null {
  if (["Control", "Meta", "Shift", "Alt"].includes(e.key)) {
    return null;
  }
  const parts: string[] = [];
  if (e.metaKey) parts.push("Mod");
  else if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  const key = e.code.startsWith("Key")
    ? e.code.slice(3).toUpperCase()
    : e.key.toUpperCase();
  parts.push(key);
  return parts.join("+");
}

export function matchesShortcut(e: KeyboardEvent, binding: string): boolean {
  const tokens = binding.split("+").map((t) => t.trim().toLowerCase());
  const wantMod = tokens.includes("mod");
  const wantCtrl = tokens.includes("ctrl");
  const wantAlt = tokens.includes("alt");
  const wantShift = tokens.includes("shift");
  const mainKey = tokens[tokens.length - 1];

  const hasMod = e.metaKey || e.ctrlKey;
  if (wantMod && !hasMod) return false;
  if (!wantMod && wantCtrl && !e.ctrlKey) return false;
  if (!wantMod && !wantCtrl && (e.metaKey || e.ctrlKey)) return false;
  if (wantAlt !== e.altKey) return false;
  if (wantShift !== e.shiftKey) return false;

  const eventKey = e.code.startsWith("Key")
    ? e.code.slice(3).toLowerCase()
    : e.key.toLowerCase();
  return eventKey === mainKey;
}
