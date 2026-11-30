# Frontend Architecture & Conventions

This document defines the rules for building Vue components, composables, and types in `frontend/`. It complements the root [AGENTS.md](../AGENTS.md).

---

## Directory Structure

```text
frontend/src/
├── App.vue                    # Root shell: wires navigation and top-level views
├── main.ts                    # App entry point and Tauri service provider setup
├── style.css                  # Central CSS variables and base typography/theme tokens
├── components/
│   ├── common/                # Reusable, domain-agnostic dumb components (AppHeader, SectionCard, ErrorBanner)
│   ├── dashboard/             # Dumb display components specific to the dashboard
│   └── settings/              # Dumb display components specific to app settings & workspaces
├── services/
│   └── tauriApp.ts            # Wrapper around @tauri/composition.js (getCoreApp, provideTauriApp, useTauriApp)
├── state/                     # Modular state composables and facades
├── types/                     # UI-only view-model types
└── views/                     # Container views (state orchestrators)
```

---

## 1. Component Rules

### Dumb Display Components (`src/components/**`)
- **Purely presentational**: Receive data via `defineProps` and communicate user actions via `defineEmits`.
- **No direct state or service access**: Never import from `@/state/*`, `@/services/*`, or `@core/domain/*` inside a dumb component. Only type imports (e.g., `import type { WorkspaceConfig } from '@core/config/app-config.js'`) are allowed.
- **Single purpose & reusable**: Extract repeated layout or UI patterns into `src/components/common/` (for example, `SectionCard.vue` and `ErrorBanner.vue`) rather than duplicating markup and styles across components.
- **Local form state only**: Ephemeral UI state such as form field bindings (`AddWorkspaceForm.vue`) belongs in the component; persisted domain state belongs in `src/state/`.
- **Script setup & TypeScript**: Use `<script setup lang="ts">` with typed `defineProps<{ ... }>()` and `defineEmits<{ ... }>()`.

### Container Views (`src/views/**`) & `App.vue`
- **Orchestration only**: Views connect composables from `src/state/` to dumb display components, passing props down and handling emitted events.
- **Minimal markup & styling**: Keep layout wrappers and view-level grids in views; delegate item rendering, forms, banners, and cards to dumb components.
- **Explicit lifecycle loading**: Trigger initial data loads in `onMounted` via composable actions (e.g., `loadDashboard()`, `loadAppSettings()`).

---

## 2. Composable & State Rules (`src/state/`)

- **One concern per module**: Keep each composable small and focused on a single domain slice:
  - `asyncState.ts`: Shared `createAsyncRunner()` and `toErrorMessage()` for `loading` and `error` tracking.
  - `settingsState.ts`: App-level `AppConfig` loading, initialization state, and saving.
  - `workspaceState.ts`: Active workspace selection, addition, and removal.
  - `categoryState.ts`: Category listing and creation for the active workspace.
  - `navigationState.ts`: Top-level view switching (`'dashboard' | 'settings'`).
  - `appState.ts`: Thin facade composing `settingsState`, `workspaceState`, and `categoryState` for views.
  - `dashboardState.ts`: Dashboard-specific derived counts and UI state (`expandedCategoryIds`, `forgotten`, `recentlyDone`).
- **No duplicated async boilerplate**: Always use `createAsyncRunner()` from `@/state/asyncState.js` instead of writing inline `try / catch / finally` loading and error blocks.
- **Compose instead of duplicating**: Higher-level composables (such as `appState.ts` and `dashboardState.ts`) compose lower-level composables rather than re-implementing storage or selection logic.
- **Readonly state exports**: Expose state via `readonly(...)` or `computed(...)` from `use*State()` functions; mutations happen only inside named action functions in the same module.
- **Service boundary**: All backend calls go through `@/services/tauriApp.ts` (`getCoreApp()`), never directly to `@tauri-apps/*` or filesystem APIs from components or state modules.

---

## 3. Type Rules

- **Reuse `@core` types directly**: Never redefine backend shapes in `frontend/`. Import domain and config types directly from `@core/...` (e.g., `AppConfig`, `WorkspaceConfig`, `CategoryMetadata`, `CategoryDocuments`, `Stage`).
- **Extend `@core` types when adding UI-only fields**: For example, `NewWorkspaceInput extends WorkspaceConfig` in `workspaceState.ts`.
- **Keep `src/types/` strictly for UI view models**: Only define types in `src/types/` that represent presentation concepts not modeled in `@core` (such as `DashboardCounts` or `CategoryCardItem` in `src/types/dashboard.ts`), and still reference `@core` primitives (like `Stage`) for shared fields.

---

## 4. Styling Rules

- **Use central theme tokens**: Reference the CSS custom properties defined in `src/style.css` (`--bg`, `--text`, `--text-h`, `--border`, `--code-bg`, `--accent`, `--accent-bg`, `--accent-border`, `--sans`, `--heading`, `--mono`) rather than hardcoding colors or fonts.
- **Scoped component styles**: Keep component styles `<style scoped>` so styles never leak across components.
- **Shared visual patterns become shared components**: If two components share the same visual container or banner styling, extract a common component (like `SectionCard.vue` or `ErrorBanner.vue`) instead of copying CSS.
