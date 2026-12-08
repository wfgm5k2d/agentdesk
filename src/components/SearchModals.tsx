import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FileText, Search, X } from "lucide-react";
import { TextSearchMatch } from "../types";

function usePersistedModalSize(storageKey: string) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const { width, height } = JSON.parse(raw);
        if (typeof width === "number" && width > 0) {
          el.style.width = `${width}px`;
        }
        if (typeof height === "number" && height > 0) {
          el.style.height = `${height}px`;
        }
      }
    } catch {
      // ignore invalid storage
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        try {
          localStorage.setItem(
            storageKey,
            JSON.stringify({ width: Math.round(width), height: Math.round(height) })
          );
        } catch {
          // ignore storage quota errors
        }
      }
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, [storageKey]);

  return ref;
}

interface FileSearchModalProps {
  projectPath: string;
  onClose: () => void;
  onSelectFile: (fullPath: string) => void;
}

export function FileSearchModal({
  projectPath,
  onClose,
  onSelectFile,
}: FileSearchModalProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<string[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const modalRef = usePersistedModalSize("agentdesk.searchModalSize.file");

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await invoke<string[]>("search_project_files", {
          root: projectPath,
          query,
        });
        if (!cancelled) {
          setResults(res);
          setActiveIdx(0);
        }
      } catch {
        if (!cancelled) setResults([]);
      }
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [projectPath, query]);

  const handleSelect = (relPath: string) => {
    onSelectFile(`${projectPath}/${relPath}`);
    onClose();
  };

  return (
    <div className="search-modal-backdrop" onClick={onClose}>
      <div
        ref={modalRef}
        className="search-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="search-modal-header">
          <Search size={15} className="search-modal-icon" />
          <input
            ref={inputRef}
            className="search-modal-input"
            placeholder="Поиск файла по проекту (Double Shift)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(i + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter" && results[activeIdx]) {
                e.preventDefault();
                handleSelect(results[activeIdx]);
              }
            }}
          />
          <button className="icon-btn" onClick={onClose} title="Закрыть">
            <X size={14} />
          </button>
        </div>

        <div className="search-modal-results">
          {results.length === 0 ? (
            <div className="search-modal-empty">
              {query.trim() ? "Файлы не найдены" : "Введите имя файла"}
            </div>
          ) : (
            results.map((relPath, idx) => {
              const slash = relPath.lastIndexOf("/");
              const name = slash === -1 ? relPath : relPath.slice(slash + 1);
              const dir = slash === -1 ? "" : relPath.slice(0, slash);
              return (
                <div
                  key={relPath}
                  className={`search-modal-item ${idx === activeIdx ? "active" : ""}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => handleSelect(relPath)}
                >
                  <FileText size={13} className="search-item-icon" />
                  <span className="search-item-name mono">{name}</span>
                  {dir && <span className="search-item-dir mono">{dir}</span>}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

interface TextSearchModalProps {
  projectPath: string;
  onClose: () => void;
  onSelectFile: (fullPath: string, line: number) => void;
}

export function TextSearchModal({
  projectPath,
  onClose,
  onSelectFile,
}: TextSearchModalProps) {
  const [query, setQuery] = useState("");
  const [fileMask, setFileMask] = useState("*.*");
  const [results, setResults] = useState<TextSearchMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [previewLines, setPreviewLines] = useState<string[] | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewLineRef = useRef<HTMLDivElement>(null);
  const modalRef = usePersistedModalSize("agentdesk.searchModalSize.text");

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await invoke<TextSearchMatch[]>("search_in_files", {
          root: projectPath,
          query,
          fileMask,
        });
        if (!cancelled) {
          setResults(res);
          setActiveIdx(0);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [projectPath, query, fileMask]);

  const activeMatch = results[activeIdx] ?? null;

  useEffect(() => {
    if (!activeMatch) {
      setPreviewLines(null);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    invoke<string>("read_file_content", {
      filePath: `${projectPath}/${activeMatch.path}`,
    })
      .then((content) => {
        if (!cancelled) {
          setPreviewLines(content.split("\n"));
        }
      })
      .catch(() => {
        if (!cancelled) setPreviewLines(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectPath, activeMatch?.path]);

  useEffect(() => {
    previewLineRef.current?.scrollIntoView({ block: "center" });
  }, [previewLines, activeMatch?.line]);

  const handleOpen = (match: TextSearchMatch) => {
    onSelectFile(`${projectPath}/${match.path}`, match.line);
    onClose();
  };

  return (
    <div className="search-modal-backdrop" onClick={onClose}>
      <div
        ref={modalRef}
        className="search-modal search-modal-wide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="search-modal-header">
          <Search size={15} className="search-modal-icon" />
          <input
            ref={inputRef}
            className="search-modal-input"
            placeholder="Поиск текста по всем файлам..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(i + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter" && results[activeIdx]) {
                e.preventDefault();
                handleOpen(results[activeIdx]);
              }
            }}
          />
          <input
            className="search-mask-input mono"
            placeholder="*.*"
            title="Маска файлов: *.* (все), *.php, *.ts"
            value={fileMask}
            onChange={(e) => setFileMask(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
            }}
          />
          <button className="icon-btn" onClick={onClose} title="Закрыть">
            <X size={14} />
          </button>
        </div>

        <div className="search-modal-results search-text-list">
          {!query.trim() ? (
            <div className="search-modal-empty">
              Введите текст для поиска (маска: {fileMask || "*.*"})
            </div>
          ) : loading ? (
            <div className="search-modal-empty">Поиск...</div>
          ) : results.length === 0 ? (
            <div className="search-modal-empty">Совпадений не найдено</div>
          ) : (
            results.map((m, idx) => (
              <div
                key={`${m.path}:${m.line}:${idx}`}
                className={`search-modal-item search-modal-text-item ${
                  idx === activeIdx ? "active" : ""
                }`}
                onClick={() => setActiveIdx(idx)}
                onDoubleClick={() => handleOpen(m)}
                title="Клик — предпросмотр, двойной клик — открыть файл"
              >
                <div className="search-text-top">
                  <span className="search-item-name mono">{m.path}</span>
                  <span className="search-line-badge mono">:{m.line}</span>
                </div>
                <div className="search-text-preview mono">{m.preview}</div>
              </div>
            ))
          )}
        </div>

        <div className="search-text-file-preview mono">
          {!activeMatch ? (
            <div className="search-modal-empty">Выберите файл для предпросмотра</div>
          ) : previewLoading ? (
            <div className="search-modal-empty">Загрузка предпросмотра...</div>
          ) : !previewLines ? (
            <div className="search-modal-empty">Не удалось загрузить файл</div>
          ) : (
            previewLines.map((lineText, i) => {
              const lineNum = i + 1;
              const isMatch = lineNum === activeMatch.line;
              return (
                <div
                  key={lineNum}
                  ref={isMatch ? previewLineRef : undefined}
                  className={`search-preview-line ${isMatch ? "active" : ""}`}
                >
                  <span className="diff-ln">{lineNum}</span>
                  <span className="diff-code">{lineText || " "}</span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
