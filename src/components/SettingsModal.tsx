import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Download, Trash2, X } from "lucide-react";
import {
  ALL_LANGUAGES,
  downloadAndLoadGrammar,
  removeInstalledGrammar,
  type LangSpec,
} from "../utils/langRegistry";

import {
  getStoredLocale,
  setStoredLocale,
  t,
  type Locale,
} from "../i18n";

interface SettingsModalProps {
  onClose: () => void;
}

export function SettingsModal({ onClose }: SettingsModalProps) {
  const [locale, setLocale] = useState<Locale>(getStoredLocale);
  const [installed, setInstalled] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    invoke<string[]>("list_installed_grammars")
      .then(setInstalled)
      .catch(() => setInstalled([]));
  };

  useEffect(() => {
    refresh();
  }, []);

  const handleInstall = async (spec: LangSpec) => {
    setBusyId(spec.id);
    setError(null);
    try {
      await downloadAndLoadGrammar(spec);
      refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (langId: string) => {
    setBusyId(langId);
    setError(null);
    try {
      await removeInstalledGrammar(langId);
      refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ width: 520, maxHeight: "75vh" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <strong style={{ fontSize: 14 }}>{t(locale, "settingsHeader")}</strong>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 10px",
            borderRadius: 6,
            background: "var(--bg-header)",
            border: "1px solid var(--border)",
          }}
        >
          <span style={{ fontSize: 12.5, fontWeight: 500 }}>
            {t(locale, "languageLabel")}
          </span>
          <select
            value={locale}
            onChange={(e) => {
              const next = e.target.value as Locale;
              setLocale(next);
              setStoredLocale(next);
            }}
            style={{
              background: "var(--bg-panel)",
              color: "var(--text-primary)",
              border: "1px solid var(--border)",
              borderRadius: 5,
              padding: "4px 8px",
              fontSize: 12,
              outline: "none",
              cursor: "pointer",
            }}
          >
            <option value="ru">Русский</option>
            <option value="en">English</option>
          </select>
        </div>

        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", marginTop: 4 }}>
          {t(locale, "languagesSection")}
        </div>

        {error && (
          <div style={{ fontSize: 12, color: "#ff7b72" }}>{error}</div>
        )}

        <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 6, paddingRight: 4 }}>
          {ALL_LANGUAGES.map((spec) => {
            const isInstalled = installed.includes(spec.id);
            const isBusy = busyId === spec.id;
            return (
              <div
                key={spec.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "6px 10px",
                  borderRadius: 6,
                  background: "var(--bg-panel)",
                  border: "1px solid var(--border-muted)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span
                    className={`status-dot ${isInstalled ? "dot-active" : "dot-exited"}`}
                  />
                  <span style={{ fontSize: 12.5, fontWeight: 500 }}>{spec.name}</span>
                </div>

                {isInstalled ? (
                  <button
                    className="btn-revert"
                    disabled={isBusy}
                    onClick={() => handleRemove(spec.id)}
                    style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                  >
                    <Trash2 size={11} />
                    <span>{isBusy ? "..." : "Удалить"}</span>
                  </button>
                ) : (
                  <button
                    className="pill-btn active"
                    disabled={isBusy}
                    onClick={() => handleInstall(spec)}
                    style={{ height: 22, fontSize: 11, padding: "0 8px" }}
                  >
                    <Download size={11} />
                    <span>{isBusy ? "..." : "Скачать"}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
