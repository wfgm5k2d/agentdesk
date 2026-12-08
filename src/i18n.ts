export type Locale = "ru" | "en";

const STORAGE_KEY = "agentdesk.locale";

export function getStoredLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved === "en" ? "en" : "ru";
}

export function setStoredLocale(locale: Locale) {
  localStorage.setItem(STORAGE_KEY, locale);
  window.dispatchEvent(new CustomEvent("agentdesk-locale-change", { detail: locale }));
}

export const translations = {
  ru: {
    // Top bar
    manageBranches: "Управление Git-ветками",
    showHideFiles: "Показать/скрыть структуру проекта (Ctrl+B)",
    sendToAgent: "Отправить в агента",
    sendToAgentTitle: "Отправить все комментарии в активного агента",
    switchToDark: "Переключить на тёмную тему",
    switchToLight: "Переключить на светлую тему",
    settingsTitle: "Настройки",
    // Sidebar
    quickStart: "Быстрый старт",
    customCommand: "Своя команда",
    activeSessions: "Active Sessions",
    noActiveSessions: "Нет активных сессий",
    closeSession: "Закрыть сессию",
    gitChanges: "Git Changes",
    refreshGit: "Обновить Git-статус",
    notGitRepo: "Не Git-репозиторий",
    noChangedFiles: "Нет изменённых файлов",
    // Session menu
    changeFolder: "Сменить папку...",
    rename: "Переименовать",
    // Terminal
    noTerminalTabs: "Нет активных вкладок терминала",
    openTerminal: "Открыть терминал",
    closeTab: "Закрыть вкладку",
    agentFinished: "Агент завершил вывод",
    // GitChangesPanel
    changes: "Changes",
    unversionedFiles: "Unversioned Files",
    commitPlaceholder: "Сообщение коммита...",
    commit: "Commit",
    commitAndPush: "Commit & Push",
    checkoutRevert: "Checkout (откатить изменения)",
    doubleClickOpen: "двойной клик — открыть файл",
    // GitBranchesModal
    searchRepoOrBranch: "Поиск репозитория или ветки...",
    refreshFetch: "Обновить (git fetch)",
    hide: "Скрыть",
    newBranchFrom: "Новая ветка от",
    create: "Создать",
    cancel: "Отмена",
    nothingFound: "Ничего не найдено",
    loadingBranches: "Загрузка веток...",
    showAll: "Показать все",
    collapse: "Свернуть",
    switchTo: "Переключиться на",
    createBranchFrom: "Создать ветку от",
    loadingChanges: "Загрузка изменений...",
    commits: "Коммиты",
    changedFiles: "Изменённые файлы",
    selectFilePreview: "Выберите файл для просмотра изменений",
    loadingDiff: "Загрузка diff...",
    noDiff: "Нет diff",
    sending: "Отправка...",
    push: "Push",
    pushError: "Ошибка Push",
    clickForFullError: "Нажмите, чтобы увидеть полный текст ошибки",
    cancelPush: "Отменить Push",
    close: "Закрыть",
    // DiffCodePanel
    beforeHead: "До (HEAD)",
    afterCurrent: "После (Текущий)",
    noChangesToShow: "Нет изменений для отображения.",
    prevChange: "Предыдущее изменение / файл",
    nextChange: "Следующее изменение / файл",
    leaveComment: "Оставить комментарий",
    line: "Строка",
    deleteComment: "Удалить комментарий",
    commentPlaceholder: "Комментарий к строке",
    save: "Сохранить",
    saving: "Сохранение...",
    selectLineToCommit: "Выбрать строку для коммита",
    // FileTreeDrawer
    projectFiles: "Project Files",
    newFile: "Новый файл",
    newFolder: "Новая папка",
    checkoutShort: "Checkout (откатить)",
    // SearchModals
    searchFilePlaceholder: "Поиск файла по проекту (Double Shift)...",
    filesNotFound: "Файлы не найдены",
    enterFileName: "Введите имя файла",
    searchTextPlaceholder: "Поиск текста по всем файлам...",
    fileMaskTitle: "Маска файлов: *.* (все), *.php, *.ts",
    enterSearchText: "Введите текст для поиска",
    searching: "Поиск...",
    noMatchesFound: "Совпадений не найдено",
    clickPreviewDblOpen: "Клик — предпросмотр, двойной клик — открыть файл",
    selectFileForPreview: "Выберите файл для предпросмотра",
    loadingPreview: "Загрузка предпросмотра...",
    failedLoadFile: "Не удалось загрузить файл",
    // SettingsModal
    settingsHeader: "Настройки",
    languageLabel: "Язык интерфейса",
    languagesSection: "Языки подсветки кода",
  },
  en: {
    // Top bar
    manageBranches: "Manage Git branches",
    showHideFiles: "Show/hide project files (Ctrl+B)",
    sendToAgent: "Send to Agent",
    sendToAgentTitle: "Send all comments to active agent",
    switchToDark: "Switch to dark theme",
    switchToLight: "Switch to light theme",
    settingsTitle: "Settings",
    // Sidebar
    quickStart: "Quick Start",
    customCommand: "Custom command",
    activeSessions: "Active Sessions",
    noActiveSessions: "No active sessions",
    closeSession: "Close session",
    gitChanges: "Git Changes",
    refreshGit: "Refresh Git status",
    notGitRepo: "Not a Git repository",
    noChangedFiles: "No changed files",
    // Session menu
    changeFolder: "Change folder...",
    rename: "Rename",
    // Terminal
    noTerminalTabs: "No active terminal tabs",
    openTerminal: "Open terminal",
    closeTab: "Close tab",
    agentFinished: "Agent finished output",
    // GitChangesPanel
    changes: "Changes",
    unversionedFiles: "Unversioned Files",
    commitPlaceholder: "Commit message...",
    commit: "Commit",
    commitAndPush: "Commit & Push",
    checkoutRevert: "Checkout (revert changes)",
    doubleClickOpen: "double click — open file",
    // GitBranchesModal
    searchRepoOrBranch: "Search repository or branch...",
    refreshFetch: "Refresh (git fetch)",
    hide: "Hide",
    newBranchFrom: "New branch from",
    create: "Create",
    cancel: "Cancel",
    nothingFound: "Nothing found",
    loadingBranches: "Loading branches...",
    showAll: "Show all",
    collapse: "Collapse",
    switchTo: "Switch to",
    createBranchFrom: "Create branch from",
    loadingChanges: "Loading changes...",
    commits: "Commits",
    changedFiles: "Changed files",
    selectFilePreview: "Select a file to preview changes",
    loadingDiff: "Loading diff...",
    noDiff: "No diff",
    sending: "Pushing...",
    push: "Push",
    pushError: "Push Error",
    clickForFullError: "Click to view full error text",
    cancelPush: "Cancel Push",
    close: "Close",
    // DiffCodePanel
    beforeHead: "Before (HEAD)",
    afterCurrent: "After (Current)",
    noChangesToShow: "No changes to display.",
    prevChange: "Previous change / file",
    nextChange: "Next change / file",
    leaveComment: "Leave a comment",
    line: "Line",
    deleteComment: "Delete comment",
    commentPlaceholder: "Comment on line",
    save: "Save",
    saving: "Saving...",
    selectLineToCommit: "Select line to commit",
    // FileTreeDrawer
    projectFiles: "Project Files",
    newFile: "New file",
    newFolder: "New folder",
    checkoutShort: "Checkout (revert)",
    // SearchModals
    searchFilePlaceholder: "Search file in project (Double Shift)...",
    filesNotFound: "No files found",
    enterFileName: "Enter file name",
    searchTextPlaceholder: "Search text in all files...",
    fileMaskTitle: "File mask: *.* (all), *.php, *.ts",
    enterSearchText: "Enter text to search",
    searching: "Searching...",
    noMatchesFound: "No matches found",
    clickPreviewDblOpen: "Click — preview, double click — open file",
    selectFileForPreview: "Select a file to preview",
    loadingPreview: "Loading preview...",
    failedLoadFile: "Failed to load file",
    // SettingsModal
    settingsHeader: "Settings",
    languageLabel: "Interface language",
    languagesSection: "Syntax highlighting languages",
  },
} as const;

export type TranslationKey = keyof typeof translations.ru;

export function t(locale: Locale, key: TranslationKey): string {
  return translations[locale][key] ?? translations.ru[key];
}
