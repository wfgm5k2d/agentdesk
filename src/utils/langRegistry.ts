import { invoke } from "@tauri-apps/api/core";
import type { Extension } from "@uiw/react-codemirror";
import { createShikiExtensionFromCode } from "./shikiHighlight";

export interface LangSpec {
  id: string;
  name: string;
  url: string;
}

const shikiLang = (id: string, name: string): LangSpec => ({
  id,
  name,
  url: `https://cdn.jsdelivr.net/npm/@shikijs/langs@3.2.1/dist/${id}.mjs/+esm`,
});

const EXT_MAP: Record<string, LangSpec> = {
  rs: shikiLang("rust", "Rust"),
  ts: shikiLang("typescript", "TypeScript"),
  tsx: shikiLang("tsx", "TSX"),
  js: shikiLang("javascript", "JavaScript"),
  jsx: shikiLang("jsx", "JSX"),
  json: shikiLang("json", "JSON"),
  py: shikiLang("python", "Python"),
  css: shikiLang("css", "CSS"),
  scss: shikiLang("scss", "SCSS"),
  html: shikiLang("html", "HTML"),
  xml: shikiLang("xml", "XML"),
  md: shikiLang("markdown", "Markdown"),
  yaml: shikiLang("yaml", "YAML"),
  yml: shikiLang("yaml", "YAML"),
  sql: shikiLang("sql", "SQL"),
  go: shikiLang("go", "Go"),
  php: shikiLang("php", "PHP"),
  cpp: shikiLang("cpp", "C++"),
  c: shikiLang("c", "C"),
  h: shikiLang("cpp", "C/C++ Header"),
  java: shikiLang("java", "Java"),
  kt: shikiLang("kotlin", "Kotlin"),
  kts: shikiLang("kotlin", "Kotlin"),
  scala: shikiLang("scala", "Scala"),
  dart: shikiLang("dart", "Dart"),
  cs: shikiLang("csharp", "C#"),
  sh: shikiLang("shellscript", "Shell"),
  bash: shikiLang("shellscript", "Bash"),
  zsh: shikiLang("shellscript", "Zsh"),
  toml: shikiLang("toml", "TOML"),
  ini: shikiLang("ini", "INI"),
  dockerfile: shikiLang("dockerfile", "Dockerfile"),
  rb: shikiLang("ruby", "Ruby"),
  pl: shikiLang("perl", "Perl"),
  lua: shikiLang("lua", "Lua"),
  swift: shikiLang("swift", "Swift"),
  r: shikiLang("r", "R"),
  hs: shikiLang("haskell", "Haskell"),
  ex: shikiLang("elixir", "Elixir"),
  erl: shikiLang("erlang", "Erlang"),
  clj: shikiLang("clojure", "Clojure"),
  cmake: shikiLang("cmake", "CMake"),
  mk: shikiLang("makefile", "Makefile"),
  proto: shikiLang("proto", "Protobuf"),
  ps1: shikiLang("powershell", "PowerShell"),
  groovy: shikiLang("groovy", "Groovy"),
  diff: shikiLang("diff", "Diff"),
  patch: shikiLang("diff", "Patch"),
  vue: shikiLang("vue", "Vue"),
  svelte: shikiLang("svelte", "Svelte"),
};

const loadedCache = new Map<string, Extension>();

export function detectLang(filePath: string): LangSpec | null {
  const fileName = filePath.split("/").pop()?.toLowerCase() || "";
  if (fileName === "dockerfile") return EXT_MAP.dockerfile;
  if (fileName === "makefile") return EXT_MAP.mk;
  const ext = fileName.split(".").pop() || "";
  return EXT_MAP[ext] ?? null;
}

export async function tryLoadInstalledGrammar(spec: LangSpec): Promise<Extension | null> {
  if (loadedCache.has(spec.id)) {
    return loadedCache.get(spec.id)!;
  }
  try {
    const installed = await invoke<string[]>("list_installed_grammars");
    if (!installed.includes(spec.id)) return null;
    const code = await invoke<string>("get_grammar_code", { langId: spec.id });
    const ext = await createShikiExtensionFromCode(spec.id, code);
    if (ext) loadedCache.set(spec.id, ext);
    return ext;
  } catch {
    return null;
  }
}

export async function downloadAndLoadGrammar(spec: LangSpec): Promise<Extension> {
  const code = await invoke<string>("install_grammar", {
    langId: spec.id,
    url: spec.url,
  });
  const ext = await createShikiExtensionFromCode(spec.id, code);
  if (!ext) throw new Error(`Failed to load Shiki grammar for ${spec.name}`);
  loadedCache.set(spec.id, ext);
  return ext;
}

export async function removeInstalledGrammar(langId: string): Promise<void> {
  await invoke("remove_grammar", { langId });
  loadedCache.delete(langId);
}

export const ALL_LANGUAGES: LangSpec[] = Array.from(
  new Map(Object.values(EXT_MAP).map((spec) => [spec.id, spec])).values()
).sort((a, b) => a.name.localeCompare(b.name));
