# Project Summary — agent-pipeline

> **Purpose:** This document captures everything learned about the `agent-pipeline` project during our conversation on 2026-12-06. It is intended to be handed off to another agent in a future conversation.

---

## 1. Project Identity

**Name:** agent-pipeline
**Description:** A Tauri-based desktop application that serves as a data manipulation layer and AI agent runner. It manages workspaces, categories, tasks, chat agents, and settings in a structured local file system.
**Tech stack:** Vue 3 + Vite (frontend) + Tauri (backend) + Node.js (Node adapters)
**Language:** TypeScript / JavaScript

---

## 2. Directory Structure

```
D:\Code\agent-pipeline/
├── package.json                          # Frontend package config
├── src/                                  # Core backend (Tauri app entry)
│   ├── cli.ts                            # CLI entry point
│   ├── services/
│   │   ├── tauriApp.ts                   # Tauri app provider
│   │   ├── theme.ts                      # Theme utilities (frontend)
│   │   └── audioRecorder.ts               # Audio recording for voice input
│   ├── state/
│   │   ├── appState.ts                    # App-level state (workspaces, integrations, models)
│   │   ├── dashboardState.ts              # Dashboard data
│   │   ├── navigationState.ts             # Navigation state
│   │   ├── themeState.ts                  # Theme state
│   │   ├── lanTransferState.ts            # LanTransfer feature state
│   │   ├── categoryState.ts               # Category state (categories, agents)
│   │   ├── taskState.ts                   # Task state (checklists, notes, status)
│   │   ├── integrationState.ts            # Integration models
│   │   ├── sidebarState.ts                # Sidebar state
│   │   ├── sttState.ts                    # Speech-to-text state
│   │   └── workspaceState.ts              # Workspace data
│   ├── config/
│   │   ├── theme.ts                       # Theme type definitions + presets
│   │   └── app-config.ts                  # App-level configuration
│   └── files/
│       └── workspace.ts                   # Core file system API (WorkspaceFilesystemUtils + WorkspaceUtils)
├── frontend/                             # Vue 3 frontend
│   ├── package.json                       # Frontend dependencies
│   ├── vite.config.ts                     # Vite config
│   ├── index.html
│   ├── style.css                          # Global styles + theme CSS custom properties
│   ├── main.ts                            # App entry (createApp + mount)
│   ├── App.vue                            # Root component
│   ├── README.md
│   ├── public/
│   │   ├── favicon.svg
│   │   └── icons.svg
│   └── src/
│       ├── components/
│       │   ├── ui/                        # Reusable UI primitives
│       │   │   ├── UiButton.vue
│       │   │   ├── UiHeading.vue
│       │   │   ├── UiInput.vue
│       │   │   ├── UiSelect.vue
│       │   │   ├── UiTextarea.vue
│       │   │   ├── UiModal.vue
│       │   │   ├── UiTooltip.vue
│       │   │   ├── UiBanner.vue
│       │   │   ├── UiBadge.vue
│       │   │   ├── UiCategorizedNav.vue
│       │   │   └── ...
│       │   ├── sidebar/
│       │   │   ├── AppSidebar.vue
│       │   │   ├── SidebarTrigger.vue
│       │   │   ├── SidebarCategoryItem.vue
│       │   │   ├── SidebarWorkspaceItem.vue
│       │   │   └── ...
│       │   ├── settings/
│       │   │   ├── appSettingsRegistry.ts    # Registry of settings categories (CategorizedNav pattern)
│       │   │   ├── AddWorkspaceForm.vue
│       │   │   ├── AppSettingsSummary.vue
│       │   │   ├── CategoryAgentsEditor.vue
│       │   │   ├── CategoryDataEditor.vue
│       │   │   ├── CategorySettings.vue
│       │   │   ├── CategoryTemplateEditor.vue
│       │   │   ├── IntegrationForm.vue
│       │   │   ├── IntegrationList.vue
│       │   │   ├── SidebarStagesEditor.vue
│       │   │   ├── SidebarCategoryItem.vue
│       │   │   ├── StageListEditor.vue
│       │   │   ├── LanTransferSettings.vue
│       │   │   ├── AiQueueSettingsLink.vue
│       │   │   ├── ThemeSettingsSection.vue
│       │   │   └── WorkspacesSettingsSection.vue
│       │   ├── chat/
│       │   │   ├── ChatComposer.vue
│       │   │   ├── ChatMessage.vue
│       │   │   ├── ChatMessageList.vue
│       │   │   └── ChatPanel.vue
│       │   ├── task/
│       │   │   ├── StageTransitionBar.vue
│       │   │   ├── TaskChecklist.vue
│       │   │   └── TaskNotes.vue
│       │   ├── theme/
│       │   │   ├── ThemeColorEditor.vue
│       │   │   ├── ThemePresetPicker.vue
│       │   │   └── ThemeStyleEditor.vue
│       │   ├── task-transfer/
│       │   │   └── LanTransferView.vue
│       │   ├── dashboard/
│       │   │   └── DashboardView.vue
│       │   ├── category/
│       │   │   ├── CategoryOverviewView.vue
│       │   │   ├── CategorySettingsView.vue
│       │   │   └── ...
│       │   ├── ai-queue/
│       │   │   ├── AiQueueTable.vue
│       │   │   └── AiQueueView.vue
│       │   └── lan-transfer/
│       │       └── LanTransferView.vue
│       ├── assets/
│       │   ├── hero.png
│       │   ├── vite.svg
│       │   └── vue.svg
│       └── views/
│           ├── DashboardView.vue
│           ├── CategoryOverviewView.vue
│           ├── TaskOverviewView.vue
│           ├── SettingsView.vue
│           ├── WorkspaceSettingsView.vue
│           ├── LanTransferView.vue
│           ├── AiQueueView.vue
│           └── ...
│       └── types/
│           └── dashboard.ts
└── memory/                                # Persistent user memory (aionrs)
    └── MEMORY.md                          # Index of memories
```

---

## 3. Core Architecture

### 3.1 Separation of Concerns

The app is structured into distinct layers:

- **App-level settings** — global config, not tied to workspaces
- **Workspace-level config** — per-workspace settings (stored in `settings.json`)
- **Category-level config** — category-specific settings and templates
- **Task-instance level** — lifecycle states (pending, active, paused, completed, archived)
- **AI agent definitions** — per-category agents with name, label, icon, description

### 3.2 Core Logic Boundary

Core logic (`src/core/`) must **never** touch the file system directly. Storage is reached only through a domain API that can be swapped for another backend later (e.g., SQLite on Android). The core receives data via injected ports defined in `src/core/ports.ts`.

### 3.3 File System API

- `src/core/files/workspace.ts` defines:
  - `WorkspaceFilesystemUtils` — private helper class handling file names, paths, JSON serialization, escape checks, and calls to the injected `FileSystem` port
  - `WorkspaceUtils` — public domain API exposing verbs like `readCategoryData`, `writeInstance`, `readChat`, `writeAgent`, `appendAuditEntry`

### 3.4 UI Pattern: Categorized Navigation + Search

The app uses a four-part navigation pattern:
1. **Registry** (`frontend/src/components/settings/appSettingsRegistry.ts`) — `CategorizedNavItem[]` and `CategorizedSearchItem[]`
2. **Section components** — focused views per category (e.g., `CategoryOverviewView.vue`)
3. **`UiCategorizedNav.vue`** — sticky sidebar with scrollable mobile tab bar, instant multi-token search with per-category match counts
4. **Parent view** — owns state and renders the matching section inside `UiCategorizedNav`'s default slot

---

## 4. Theme System

### 4.1 Colors (CSS custom properties)
- `--bg` — background
- `--code-bg` — surface (code blocks, secondary panels)
- `--text` — primary text
- `--text-h` — heading text
- `--border` — dividers, card outlines, inputs
- `--accent` — primary highlight and interactive focus
- `--accent-bg` — hover/active tint
- `--accent-border` — border for accent elements

### 4.2 Presets (6 total)
| Preset | Name | Scheme |
|---------|------|--------|
| light | Default Light | light |
| dark | Default Dark | dark |
| midnight | Midnight Blue | dark |
| forest | Forest | dark |
| sand | Warm Sand | light |

### 4.3 Theme State
- `ThemeConfig` — name, optional color overrides, radius, font family/size/density, padding
- `ResolvedTheme` — fully resolved with accent border, radius scale, font stack, spacing scale
- `DEFAULT_THEME_NAME = 'dark'`, `DEFAULT_RADIUS_PRESET = 'md'`, `DEFAULT_FONT_FAMILY = 'system'`, `DEFAULT_FONT_SIZE = 'md'`, `DEFAULT_DENSITY = 'comfortable'`, `DEFAULT_PADDING_SIZE = 'md'`

---

## 5. State Stores (Frontend)

| Store | Purpose |
|-------|---------|
| `appState.ts` | Workspaces, integrations, models, selected model |
| `dashboardState.ts` | Dashboard data |
| `navigationState.ts` | Active view, navigation targets, sidebar state |
| `themeState.ts` | Current theme |
| `lanTransferState.ts` | LanTransfer feature |
| `categoryState.ts` | Categories, agents, templates |
| `taskState.ts` | Tasks, checklists, notes, status |
| `integrationState.ts` | Integration models (OpenAI, etc.) |
| `sidebarState.ts` | Sidebar items, expanded states |
| `sttState.ts` | Speech-to-text |
| `workspaceState.ts` | Workspace data |

---

## 6. Current Features

1. **Workspaces** — create, edit, delete workspaces with settings
2. **Categories** — add/edit/delete categories; category templates; agents per category
3. **Tasks** — task lists, checklists, notes, status tracking (active/completed/archived)
4. **Chat** — AI agent chat with message history, composer, panel
5. **LanTransfer** — Tauri-specific transfer feature
6. **AiQueue** — queue for AI tasks
7. **Settings** — theme selection (6 presets), workspace settings
8. **Navigation** — sidebar with categories, search, stage transitions

---

## 7. Key Files for Reference

| File | Purpose |
|------|---------|
| `src/core/config/theme.ts` | Theme types, presets, resolution logic |
| `src/core/config/app-config.ts` | App-level configuration |
| `src/core/files/workspace.ts` | Workspace file system API |
| `frontend/src/services/theme.ts` | Applies resolved theme to document as CSS custom properties |
| `frontend/src/main.ts` | App entry point (Vue createApp + Tauri) |
| `frontend/src/App.vue` | Root component wiring all views |
| `frontend/src/state/appState.ts` | App state management |
| `frontend/src/state/categoryState.ts` | Category state |
| `frontend/src/state/taskState.ts` | Task state |
| `frontend/src/components/settings/appSettingsRegistry.ts` | Settings registry for categorized nav |
| `frontend/src/components/ui/UiCategorizedNav.vue` | Sidebar navigation component |
| `frontend/src/components/sidebar/AppSidebar.vue` | Main sidebar UI |
| `frontend/src/components/chat/ChatPanel.vue` | Chat panel |
| `frontend/src/views/DashboardView.vue` | Dashboard view |
| `memory/` | Persistent user memory (MEMORY.md index) |

---

## 8. Memory System

The project has a persistent file-based memory system at:
`C:\Users\Adam\AppData\Roaming\aionrs\projects\D--Code-agent-pipeline\memory`

- Contains YAML frontmatter memories: user, feedback, project, reference
- `MEMORY.md` is the index (one line per entry)
- New memories should be saved here with YAML frontmatter
- Before saving, existing entries should be checked for duplicates

---

## 9. How New Features Should Be Implemented

### Recommended approach
1. **New Vue components** in `frontend/src/components/` — each view is self-contained and reads from state stores
2. **New state fields** in the relevant store (`appState.ts`, `categoryState.ts`, `taskState.ts`, etc.)
3. **New event handlers** or view logic
4. **Minor updates to `App.vue`** to wire up new views
5. **Theme/style changes** go in `frontend/src/services/theme.ts`

### Architectural constraints
- Core domain logic must not touch the filesystem directly — use the existing domain API / injected ports
- New features should use the existing state stores rather than creating parallel data
- The categorized navigation pattern (`UiCategorizedNav`) is the standard for adding new sections

### What's easy vs. hard
- **High feasibility:** New views (timeline, reporting), task enhancements (subtasks, priorities, due dates), chat search/filtering, theme extensions, settings UI additions
- **Medium feasibility:** Collaboration/sharing features, desktop notifications, keyboard shortcuts
- **Lower feasibility:** Major backend changes, cross-workspace sync

---

*This document was compiled on 2026-12-06 from a review of the project's source code. It is intended as a handoff reference for future conversations about this project.*
