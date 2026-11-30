# Chain of Command

This document outlines the actual call chain connecting the Vue frontend, the Tauri TypeScript bridge, the core domain and file-API layers, the data access layer, and the Tauri (Rust) filesystem plugin on disk.

---

## Complete Call Chain (Textual)

1. **Dumb Display Components** (`frontend/src/components/**`)
   - Purely presentational (`defineProps` / `defineEmits`). Emit user actions up to container views.
2. **Container Views** (`frontend/src/views/DashboardView.vue`, `SettingsView.vue`, `App.vue`)
   - Orchestrate UI state by calling composables (`useDashboardState()`, `useAppState()`, `useNavigationState()`).
3. **State Composables** (`frontend/src/state/*.ts`)
   - `settingsState.ts`, `workspaceState.ts`, `categoryState.ts`, `dashboardState.ts`, composed by `appState.ts`.
   - Wrap async calls with `createAsyncRunner()` (`asyncState.ts`) and obtain the core `App` service via `getCoreApp()` (`frontend/src/services/tauriApp.ts`).
4. **Tauri Composition & Service Wrapper** (`frontend/src/services/tauriApp.ts` -> `src/tauri/composition.ts`)
   - `getCoreApp()` -> `getTauriApp()` -> `createTauriApp()` (singleton).
   - Resolves `appRoot = await appDataDir()` and wires:
     - `TauriSettingsStore(appRoot)` + `EnvCredentialStore()` -> `AppConfigStore`
     - `TauriFileSystem(appRoot)` + `TauriFolderInspector(appRoot)` -> `DataAccessApi`
     - `AppDataManager(dal)` -> `App(adm)` (and `PipelineService` / `WorkspaceRegistry`)
5. **Core Domain Service** (`src/core/domain/AppService.ts`)
   - `App` exposes domain verbs (`getAppSettings()`, `saveAppSettings()`, `listCategories(wid)`, `addCategory()`, `categories()`, `instances()`, `reminders()`, `agents()`).
6. **Manager & Scoped File APIs** (`src/core/files/AppDataManager.ts` -> `src/core/file-api/*.ts`)
   - `AppDataManager` routes by scope: `app()` (`AppFileApi`), `workspace(wid)` (`WorkspaceFileApi`), `category(wid, cid)` (`CategoryFileApi`), `instance(wid, cid)` (`InstanceFileApi`).
   - File APIs build logical `FileSystemPath` keys via `PathBuilder` (`src/paths.ts`) and validate schemas with `zod` (`JsonFileApi`, `MarkdownFileApi`, `AgentFileApi`).
7. **Data Access Layer** (`src/core/files/DataAccessApi.ts`)
   - `keyToPath(path)` converts `FileSystemPath` objects into `data/<file>` (for `app-settings`) or `<ws.path>/...` (for workspace/category/instance scopes, resolved via `getAppSettings()`).
   - Calls the injected `FileSystemInterface` (`this.fs`).
8. **Tauri Filesystem Adapter** (`src/tauri/fs/file-system.ts`)
   - `TauriFileSystem` resolves relative keys under `this.root` (`appDataDir()`) via `resolveKey(key)` (with workspace-escape protection) and keeps absolute workspace paths normalized.
   - Calls `@tauri-apps/plugin-fs` (`exists`, `readTextFile`, `writeTextFile`, `readDir`, `mkdir`, `rename`, `remove`).
9. **Tauri Rust Host & Capabilities** (`src-tauri/src/lib.rs`, `src-tauri/capabilities/default.json`)
   - `tauri_plugin_fs::init()` handles IPC calls from `@tauri-apps/plugin-fs`, checks `fs:allow-*` permissions and `fs:scope` in `capabilities/default.json`, and performs the OS filesystem operation on disk.

---

## Complete Call Chain (ASCII)

```text
Dumb Display Components (frontend/src/components/**)
  │  emit user action (e.g. select, submit, toggle)
  ▼
Container Views (frontend/src/views/DashboardView.vue, SettingsView.vue)
  │  call composable actions
  ▼
State Composables (frontend/src/state/appState.ts, settingsState.ts, workspaceState.ts, categoryState.ts)
  │  runner.run(...) -> getCoreApp() (frontend/src/services/tauriApp.ts)
  ▼
Tauri Composition (src/tauri/composition.ts :: createTauriApp)
  │  singleton { app, service } wired with appDataDir()
  ▼
App (src/core/domain/AppService.ts)
  │  e.g. getAppSettings(), saveAppSettings(), listCategories(wid)
  ▼
AppDataManager (src/core/files/AppDataManager.ts)
  │  app() -> AppFileApi | workspace(wid) -> WorkspaceFileApi | category(wid, cid) -> CategoryFileApi
  ▼
Scoped File APIs (src/core/file-api/*.ts)
  │  PathBuilder + zod validation (JsonFileApi / MarkdownFileApi)
  ▼
DataAccessApi (src/core/files/DataAccessApi.ts)
  │  keyToPath(FileSystemPath) -> "data/settings.json" or "<ws.path>/categories/..."
  ▼
TauriFileSystem (src/tauri/fs/file-system.ts)
  │  resolveKey(key) against appDataDir() -> @tauri-apps/plugin-fs
  ▼
Tauri Rust Host (src-tauri/src/lib.rs :: tauri_plugin_fs)
  │  enforces src-tauri/capabilities/default.json (fs:allow-* & fs:scope)
  ▼
Disk (appDataDir/data/settings.json & workspace directories)
```

---

## Startup & Basic Flows (ASCII)

### 1. App Settings & Workspace Initialization (`data/settings.json`)

```text
DashboardView / SettingsView (onMounted)
  └─> initializeAppState()
        └─> getCoreApp() -> app.getAppSettings()
              └─> AppFileApi.loadSettings() [PathBuilder.app.settings()]
                    └─> DataAccessApi.readJson -> keyToPath("data/settings.json")
                          └─> TauriFileSystem.readTextIfExists
                                └─> resolveKey("data/settings.json") -> "<appDataDir>/data/settings.json"
                                      └─> plugin-fs exists() + readTextFile() -> Disk
```

### 2. Listing Categories for the Selected Workspace

```text
workspaceState.selectWorkspace(wid) -> categoryState.refreshCategories()
  └─> getCoreApp() -> app.listCategories(wid)
        ├─> WorkspaceFileApi.listCategories()
        │     └─> DataAccessApi.listDirectory -> "<ws.path>/categories"
        │           └─> TauriFileSystem.listDirectory -> plugin-fs readDir()
        └─> CategoryFileApi.loadMetadata() (per category)
              └─> DataAccessApi.readJson -> "<ws.path>/categories/<cid>/metadata.json"
                    └─> TauriFileSystem.readTextIfExists -> plugin-fs readTextFile()
```
