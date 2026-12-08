import { useState } from "react";
import { X } from "lucide-react";

interface CustomLaunchModalProps {
  onClose: () => void;
  onLaunch: (title: string, command: string) => void;
}

export function CustomLaunchModal({ onClose, onLaunch }: CustomLaunchModalProps) {
  const [title, setTitle] = useState("custom-agent");
  const [command, setCommand] = useState("agy --dangerously-skip-permissions");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!command.trim()) return;
    onLaunch(title.trim() || "custom", command.trim());
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <strong style={{ fontSize: 14 }}>Запуск своей команды / API-агента</strong>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label style={{ fontSize: 11.5, color: "#8b949e" }}>Название вкладки</label>
          <input
            className="modal-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="например: api-agent"
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label style={{ fontSize: 11.5, color: "#8b949e" }}>
            Команда в терминале (можно с ENV-ключами, например OPENAI_API_KEY=...)
          </label>
          <input
            className="modal-input mono"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="claude / agy / codex / aider ..."
            autoFocus
          />
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <button type="button" className="pill-btn" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="pill-btn active">
            Запустить в терминале
          </button>
        </div>
      </form>
    </div>
  );
}
