# AgentDesk

[Русский](#русский) | [English](#english)

---

## Русский

**AgentDesk** — это **не редактор кода и не классическая IDE**.

В центре здесь находится **терминал для запуска любого AI-агента или харнеса** (Claude Code, Gemini CLI, Codex, OpenCode и любых других CLI-инструментов). Именно терминал является вашим основным рабочим пространством, а всё остальное — дерево файлов, мульти-репозиторный Git, Diff и комментарии к коду — прилагается вокруг него, чтобы удобно контролировать работу агентов.

### Главная фишка: запуск без готовой сборки

Вам не нужно скачивать тяжёлые `.dmg` или `.exe` установщики. Просто клонируйте репозиторий и попросите своего AI-агента всё установить и запустить. А если захочется собрать бинарник, всегда можно выполнить `pnpm tauri build`.

#### Что отправить агенту для первого запуска

Скопируйте и вставьте этот промпт в вашего агента:

```text
Установи всё необходимое для запуска этого проекта (Node.js / pnpm, Rust / cargo, зависимости) и запусти приложение в dev-режиме без билда.
```

#### Как запускать потом

Когда всё уже установлено, достаточно одной команды в корне проекта:

```bash
pnpm tauri dev
```

---

### Возможности

- **Несколько агентов и терминалов рядом**: запускайте Claude, Gemini, Codex, OpenCode или обычный Terminal в отдельных вкладках.
- **Уведомления о завершении**: если агент в неактивной вкладке закончил вывод и ждёт вас, на вкладке появляется аккуратная красная точка.
- **Своя папка для каждой сессии**: переименовывайте сессии и вкладки по правому клику и переключайте рабочую папку прямо в запущенном терминале.
- **Мульти-репозиторный Git**: откройте родительскую папку со всеми микросервисами, и AgentDesk сам найдёт все вложенные репозитории, покажет ветки, статусы и группировку по папкам.
- **Управление ветками в стиле JetBrains**: поиск по веткам, локальные и удалённые ветки, создание новых веток по ПКМ, индикаторы Pull/Push и фоновый Push с предпросмотром файлов и таймаутом.
- **Diff «До / После» и частичный коммит**: сравнение в две колонки с подсветкой синтаксиса, навигация по изменениям, чекбоксы на конкретные строки для частичного коммита и откат (`Checkout`) по ПКМ.
- **Code Review прямо в агента**: оставляйте комментарии к конкретным строкам в Diff и отправляйте их структурированным списком в активного агента одной кнопкой.
- **Быстрый поиск**:
  - `Double Shift` — поиск файлов по всему проекту с переходом в дерево файлов.
  - `Cmd+Shift+F` / `Ctrl+Shift+F` — поиск текста по файлам с маской (`*.php`, `*.ts`, `*.*`) и встроенным предпросмотром.
- **Светлая и тёмная темы + RU/EN**: переключение темы в один клик и выбор языка в настройках.

### Быстрый старт (руководство)

1. Откройте папку проекта через кнопку с именем папки в левом верхнем углу.
2. Нажмите на нужного агента в **Quick Start** или откройте **+ Terminal**.
3. Следите за изменениями в **Git Changes**, проверяйте их в **Diff**, оставляйте комментарии на строках и нажимайте **Отправить в агента**.
4. Выбирайте файлы или отдельные строки чекбоксами, пишите сообщение коммита и жмите **Commit** или **Commit & Push**.

---

## English

**AgentDesk** is **not a code editor and not a traditional IDE**.

At its core is a **terminal for running any AI agent or harness** you use (Claude Code, Gemini CLI, Codex, OpenCode, or any CLI tool). The terminal is your primary workspace, and everything else — file explorer, multi-repo Git, side-by-side Diff, and inline review comments — is built around it to help you steer and review your agents.

### Core Idea: Run Without Building

You don't need to download pre-built `.dmg` or `.exe` installers. Just clone the repository and ask your AI agent to install the toolchain and run the app. If you ever want a standalone binary, you can run `pnpm tauri build` anytime.

#### Prompt to send to your agent for first-time setup

Copy and paste this into your agent:

```text
Install everything required to run this project (Node.js / pnpm, Rust / cargo, and all dependencies) and launch the app in dev mode without building a release bundle.
```

#### How to run it later

Once the environment is set up, just run:

```bash
pnpm tauri dev
```

---

### Features

- **Multiple agents & terminals**: run Claude, Gemini, Codex, OpenCode, or a standard Terminal in separate tabs.
- **Idle notifications**: when an agent in an inactive tab finishes its output, a subtle red dot appears on the tab.
- **Per-session workspace**: right-click any session or tab to rename it inline or switch its working directory (`cd`) on the fly.
- **Multi-repo Git**: open a parent folder containing multiple repositories and AgentDesk automatically discovers all nested repos, branches, and folder-grouped changes.
- **JetBrains-style branch popover**: search branches, view local and remote branches, create new branches via right-click, see Pull/Push indicators, and push in the background with a diff preview modal.
- **Side-by-side Diff & partial commits**: two-column diff with syntax highlighting, change navigation arrows, line-level checkboxes for partial commits, and right-click `Checkout` to revert changes.
- **Inline Code Review to Agent**: comment on specific changed lines in Diff and send all comments structured (file path, line number, comment) to the active agent in one click.
- **Fast Search**:
  - `Double Shift` — search files across the entire project and reveal them in the file tree.
  - `Cmd+Shift+F` / `Ctrl+Shift+F` — search text across files with extension masks (`*.php`, `*.ts`, `*.*`) and an inline file preview.
- **Light & Dark themes + EN/RU**: instant theme toggle and language switcher in Settings.

### Quick Guide

1. Pick your project folder from the top-left folder button.
2. Launch an agent from **Quick Start** or open **+ Terminal**.
3. Review changes in **Git Changes**, inspect them in **Diff**, leave inline comments, and click **Send to Agent**.
4. Select files or individual lines with checkboxes, enter a commit message, and click **Commit** or **Commit & Push**.
