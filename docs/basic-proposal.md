# Agent Pipeline Protocol – Basic Proposal (Waypoint)

## 1. Purpose

Create a lightweight, file-backed personal organizer and AI agent runner (**Waypoint**) for recurring and structured work (morning routines, recipes, projects, job applications, etc.).

- Each concrete execution becomes an independent **task instance** stored as a Markdown document.
- AI agents defined in Markdown (per stage and per-category chat) drive suggestions, checklists, notes, timelines, and reminders using bounded tools.
- Users and interfaces move instances across lifecycle stages; storage is abstracted behind a host-agnostic domain and data-access layer so workspaces can live locally on disk or on a self-hosted cloud workspace server.

In short, the core engine:
- manages **app-level settings** separately from **workspaces**;
- organizes each workspace into **categories** with reusable metadata, persistent data, templates, and custom stages;
- stores **task instances** as plain Markdown files inside stage folders (`inbox/<stage>/`);
- queues and runs **stage agents** and **chat agents** with workspace and category context;
- records **audit logs** and **AI job queues** without requiring a relational database.

---

## 2. Storage & Directory Structure

### App-Level Settings
Stored outside any workspace via `SettingsStore` (e.g., `data/settings.json` under the Node app root or `appDataDir()` in Tauri):
- Registered local and cloud workspaces (`workspaces`, `selected_workspace`)
- Named AI integrations (`ai_integrations`, `selected_integration`) referencing credentials in `CredentialStore` / `.env`
- Speech/STT, thinking level, sidebar, and theme preferences (`theme`, `saved_themes`)

### Workspace Layout
```text
<workspace>/
├── audit.log                         # append-only JSON-lines audit log
└── categories/<name>/                # one folder per category
    ├── metadata.json                 # title, description, frequency, custom stages & transitions
    ├── data.json                     # reusable persistent key/value context for agents
    ├── reminders.json                # category and instance reminders
    ├── template.md                   # optional starter Markdown copied into new instances
    ├── ai-queue.json                 # pending and failed stage-agent jobs
    ├── ai-queue-history.json         # completed stage-agent jobs
    ├── chats/
    │   └── <instance-id>.json        # saved per-instance chat history & tool calls
    ├── inbox/
    │   └── <stage>/                  # one folder per stage (default: pending, active, paused, completed, archived)
    │       └── <id>.md               # task-instance Markdown file (YYYY-MM-DD_HHmmss.md)
    └── agents/
        ├── <stage>.md                # optional stage-entry agent (e.g., pending.md, active.md, completed.md)
        └── chat.md                   # optional custom chat agent prompt
```

All workspace data is plain Markdown or JSON. Category names starting with `_` (such as `_example`) are reserved as non-operational placeholders and ignored by normal category listings.

---

## 3. Core Concepts

### Category
A **category** represents a recurring type of work or area of life (e.g., `morning_routine`, `recipes`, `work_projects`). It owns:
- `metadata.json`: display title, description, frequency, and optional custom stage definitions and allowed transitions.
- `data.json`: shared context injected into every stage run and chat turn for that category.
- `template.md`: starter body for newly created task instances.
- `agents/`: optional Markdown agent instructions with YAML frontmatter declaring allowed tools.

### Task Instance
A **task instance** is one concrete execution of a category, stored at `categories/<cat>/inbox/<stage>/<id>.md`.
- Contains a JSON metadata header block (`id`, `category`, `status`, `created_at`, etc.) followed by Markdown sections (notes, checklist items, timeline events, tags).
- Serves as the durable historical record of the task.

### Lifecycle Stages & Transitions
By default, instances move through five stages: `pending`, `active`, `paused`, `completed`, and `archived` (customizable per category).
1. **Create** — writes `<id>.md` into `inbox/<initial-stage>/` (default `pending`), initialized from `template.md` if present.
2. **Move / Transition** — moves the instance file into the target stage folder (`inbox/<target-stage>/`), updates its status, and records the transition.
3. **Stage Agent Queue** — when an instance enters a stage that has `agents/<stage>.md`, a job is enqueued in `ai-queue.json` and executed asynchronously by the runner (or skipped if no agent exists for that stage).

---

## 4. AI Agent Runner, Chat & Focus Mode

- **Stage Agents (`agents/<stage>.md`)**: Parsed with YAML frontmatter to declare permitted tools and instructions. Executed with the instance document, category `data.json`, and workspace context via any configured OpenAI-compatible provider (local or cloud, BYOK).
- **Instance Chat (`chats/<id>.json`)**: Interactive conversation scoped to a single task instance, using `agents/chat.md` if present or a built-in assistant prompt. Tool calls and replies are persisted per instance.
- **Focus Mode**: A hands-free, voice-first work session mode with deterministic time tracking, optional task attachment, bounded workspace tools, and spoken/written session summaries.

---

## 5. Architecture & Interfaces

Core logic (`src/core/`) never accesses the host filesystem, environment variables, or OS APIs directly. All I/O goes through port interfaces (`src/core/ports.ts`) and a layered data-access stack (`App` → `AppDataManager` → Scoped File APIs → `RoutingDataAccessLayer` → local `DataAccessApi` or cloud `RemoteDataAccessApi`).

This shared core powers multiple interfaces:
- **Desktop & Android App** (`frontend/` + `src-tauri/`): Vue 3 + Tauri v2 graphical workspace, Kanban board, task editor, chat, Focus Mode, and theme editor.
- **Terminal UI** (`npm run tui`, `src/tui/`): Interactive Ink/React terminal screens with voice dictation and read-aloud support.
- **CLI** (`npm run cli`, `src/cli.ts`): Scriptable commands (`create-category`, `create`, `list`, `move`, `start`, `pause`, `complete`, `archive`, workspace/provider management).
- **HTTP API** (`npm run api`, `src/api/`): Authenticated Express API over `PipelineService`.
- **Cloud Workspace Server** (`npm run cloud-server`, `src/cloud-server/`): Standalone HTTP + WebSocket server for hosting and syncing remote workspaces.

---

## 6. Notes

- Stage agents are optional: a missing `agents/<stage>.md` simply means no AI job is queued for that transition.
- Reminders are stored in `categories/<cat>/reminders.json` and surfaced in the app and by agents; there are no OS push notifications.
- All data remains human-readable plain text so users retain full ownership with zero lock-in.
