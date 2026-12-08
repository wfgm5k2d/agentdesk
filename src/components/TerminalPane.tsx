import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { TerminalSession } from "../types";

interface PtyOutputPayload {
  id: string;
  data: number[];
}

interface PtyExitPayload {
  id: string;
}

interface TerminalPaneProps {
  session: TerminalSession;
  isActive: boolean;
  onExit: (id: string) => void;
  onIdleNotify?: (id: string) => void;
}

const DARK_THEME = {
  background: "#090c10",
  foreground: "#e6edf3",
  cursor: "#58a6ff",
  selectionBackground: "rgba(56, 139, 253, 0.3)",
  black: "#484f58",
  red: "#ff7b72",
  green: "#3fb950",
  yellow: "#d29922",
  blue: "#58a6ff",
  magenta: "#bc8cff",
  cyan: "#39c5cf",
  white: "#b1bac4",
  brightBlack: "#6e7681",
  brightRed: "#ffa198",
  brightGreen: "#56d364",
  brightYellow: "#e3b341",
  brightBlue: "#79c0ff",
  brightMagenta: "#d2a8ff",
  brightCyan: "#56d4dd",
  brightWhite: "#f0f6fc",
};

const LIGHT_THEME = {
  background: "#ffffff",
  foreground: "#1f2328",
  cursor: "#0969da",
  selectionBackground: "rgba(9, 105, 218, 0.2)",
  black: "#24292f",
  red: "#cf222e",
  green: "#116329",
  yellow: "#4d2d00",
  blue: "#0969da",
  magenta: "#8250df",
  cyan: "#1b7c83",
  white: "#6e7781",
  brightBlack: "#57606a",
  brightRed: "#a40e26",
  brightGreen: "#1a7f37",
  brightYellow: "#633c01",
  brightBlue: "#218bff",
  brightMagenta: "#a475f9",
  brightCyan: "#3192aa",
  brightWhite: "#8c959f",
};

export function TerminalPane({
  session,
  isActive,
  onExit,
  onIdleNotify,
}: TerminalPaneProps) {
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const spawnedRef = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      lineHeight: 1.28,
      fontFamily: "'SF Mono', 'JetBrains Mono', Menlo, Monaco, Consolas, monospace",
      theme:
        document.documentElement.getAttribute("data-theme") === "light"
          ? LIGHT_THEME
          : DARK_THEME,
      allowProposedApi: true,
    });

    const themeObserver = new MutationObserver(() => {
      const isLight =
        document.documentElement.getAttribute("data-theme") === "light";
      term.options.theme = isLight ? LIGHT_THEME : DARK_THEME;
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(webLinksAddon);
    term.open(container);

    termRef.current = term;
    fitRef.current = fitAddon;

    requestAnimationFrame(() => {
      fitAddon.fit();
      if (!spawnedRef.current) {
        spawnedRef.current = true;
        invoke("spawn_pty", {
          id: session.id,
          cwd: session.cwd,
          command: session.command || null,
          cols: term.cols,
          rows: term.rows,
        }).catch((err) => {
          term.writeln(`\r\n\x1b[31m[AgentDesk] Failed to start PTY: ${String(err)}\x1b[0m`);
        });
      }
    });

    const onDataDispose = term.onData((data) => {
      invoke("write_pty", { id: session.id, data }).catch(() => {});
    });

    const unlistenOutputPromise = listen<PtyOutputPayload>("pty-output", (event) => {
      if (event.payload.id === session.id) {
        term.write(new Uint8Array(event.payload.data));
        if (!isActiveRef.current && onIdleNotify) {
          if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
          idleTimerRef.current = setTimeout(() => {
            if (!isActiveRef.current) {
              onIdleNotify(session.id);
            }
          }, 2500);
        }
      }
    });

    const unlistenExitPromise = listen<PtyExitPayload>("pty-exit", (event) => {
      if (event.payload.id === session.id) {
        term.writeln("\r\n\x1b[90m[Session exited]\x1b[0m");
        onExit(session.id);
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      if (!fitRef.current || !termRef.current) return;
      fitRef.current.fit();
      invoke("resize_pty", {
        id: session.id,
        cols: termRef.current.cols,
        rows: termRef.current.rows,
      }).catch(() => {});
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      onDataDispose.dispose();
      unlistenOutputPromise.then((fn) => fn());
      unlistenExitPromise.then((fn) => fn());
      term.dispose();
    };
  }, [session.id]);

  useEffect(() => {
    if (isActive && fitRef.current && termRef.current) {
      requestAnimationFrame(() => {
        fitRef.current?.fit();
        termRef.current?.focus();
        if (termRef.current) {
          invoke("resize_pty", {
            id: session.id,
            cols: termRef.current.cols,
            rows: termRef.current.rows,
          }).catch(() => {});
        }
      });
    }
  }, [isActive, session.id]);

  return (
    <div
      ref={containerRef}
      className={`terminal-instance ${isActive ? "" : "hidden"}`}
    />
  );
}
