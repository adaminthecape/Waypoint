# Base App Customization Guide

When you split out a new Tauri + Web application from this codebase, use this guide as a map of **what needs to be customized** and **exactly where to go** to change it.

---

## 1. App Identity, Branding & Icons

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **Frontend app name & logo path** | `frontend/src/config/appMeta.ts` (`APP_META`) | Sets `name`, `logoSrc`, and `logoAlt` used by `AppSidebar.vue` and `BottomNavBar.vue`. |
| **Browser tab title & favicon** | `frontend/index.html` & `frontend/public/favicon.svg` | Update `<title>` and replace `favicon.svg` (or point `APP_META.logoSrc` to a new file in `frontend/public/`). |
| **Desktop / Mobile window title & app ID** | `src-tauri/tauri.conf.json` | Update `productName`, `identifier`, and `app.windows[0].title`. |
| **Android app name** | `src-tauri/gen/android/app/src/main/res/values/strings.xml` | Update `app_name` and `title_activity_main`. |
| **Tauri / OS app icons** | `src-tauri/icons/` | Replace the PNG/ICO/ICNS icon assets (or regenerate them from a new source SVG/PNG via `tauri icon`). |
| **Package names & version** | `package.json`, `frontend/package.json`, `src-tauri/Cargo.toml` | Update `"name"` and `"version"` (keep `scripts/bump-version.mjs` in sync if you change package file locations). |

---

## 2. Themes, Colours & Design Tokens

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **Built-in theme presets & defaults** | `src/core/config/theme.ts` (`THEME_PRESETS`, `DEFAULT_THEME_NAME`) | Add, remove, or edit colour presets, radius scales, font families, font sizes, and spacing scales. |
| **Fallback CSS tokens** | `frontend/src/style.css` (`:root`, `@media (prefers-color-scheme: dark)`) | Controls initial CSS variables (`--bg`, `--code-bg`, `--text`, `--text-h`, `--border`, `--accent`, `--accent-bg`, `--accent-border`, `--danger`) before JS hydrates. |
| **Document CSS variable mapping** | `frontend/src/services/theme.ts` (`applyThemeToDocument`) | Maps `ResolvedTheme` fields onto `document.documentElement.style`. |
| **Theme persistence adapter** | `frontend/src/state/themeState.ts` (`ThemeStorageAdapter`, `setThemeStorageAdapter`) | Defaults to `settingsState.ts` (`AppConfig`). Override with `setThemeStorageAdapter(...)` only if your modified pipeline stores theme config differently. |
| **Icon registry** | `frontend/src/services/icons.ts` (`AppIconName`) | Register additional FontAwesome / UI icon keys here; all views render icons through `components/common/AppIcon.vue`. |

---

## 3. App Shell, Navigation & Views

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **Shell layout** | `frontend/src/components/ui/UiAppShell.vue` | Generic flex shell with `#sidebar`, `#banners`, default content, `#bottom-bar`, and `#overlays` slots. Usually needs no edits. |
| **Sidebar drawer** | `frontend/src/components/ui/UiSidebarDrawer.vue` & `frontend/src/state/sidebarShellState.ts` | Generic responsive drawer (`min-width: 768px` persistent mode). Replace `components/sidebar/AppSidebar.vue` with your own sidebar wrapping `UiSidebarDrawer`. |
| **Bottom navigation bar** | `frontend/src/components/sidebar/BottomNavBar.vue` | Accepts generic `BottomNavBreadcrumbItem[]`, `historyEntries`, `menuIconSrc`, and an `#actions` slot. |
| **Views & routes** | `frontend/src/state/navigationState.ts` (`ActiveView`) & `frontend/src/App.vue` | Replace Waypoint's `ActiveView` union (`'dashboard' \| 'category-overview' \| ...`) and view switching in `App.vue` with your app's views. |
| **Breadcrumbs** | `frontend/src/components/sidebar/breadcrumbs.ts` | Replace `buildBreadcrumbs()` to return `BottomNavBreadcrumbItem[]` for your app's `ActiveView` values. |
| **Demo screenshot location labels** | `frontend/src/services/screenshot.ts` | Uses `ActiveView` from `navigationState.ts`; update any view-specific filename formatting if needed. |

---

## 4. Settings Page & Feature Sections

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **Settings categories & search** | `frontend/src/components/settings/appSettingsRegistry.ts` | Add/remove categories in `APP_SETTINGS_CATEGORIES` and search entries in `APP_SETTINGS_SEARCH_ITEMS`, or pass `enabledCategories` to `SettingsView.vue`. |
| **Settings view composition** | `frontend/src/views/SettingsView.vue` | Pass `enabledCategories`, `defaultCategory`, and `showAiQueueLink` props, and render custom sections via the `#extra-sections` slot. |
| **AI Integrations section** | `frontend/src/components/settings/sections/AiIntegrationsSettingsSection.vue` | Set `:show-queue-link="false"` if your app does not use the AI queue. |
| **Notifications copy** | `frontend/src/components/settings/sections/NotificationsSettingsSection.vue` | Customize `title`, `subtitle`, `enabledLabel`, `enabledDescription`, `fireWhenClosedLabel`, and `fireWhenClosedDescription` props if notifications aren't "reminders". |

---

## 5. AI Integration, AI Queue, Chat & Speech

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **AI model & secret runtime** | `frontend/src/state/integrationState.ts` (`AiProviderRuntime`, `setAiProviderRuntime`) & `frontend/src/services/tauriApp.ts` (`AiRuntimeService`) | Defaults to `PipelineService` (`modelChoices`, `hasSecret`, `setSecret`, `deleteSecret`). Call `setAiProviderRuntime(...)` if your pipeline exposes these differently. |
| **Chat UI & streaming controller** | `frontend/src/state/chatState.ts` (`createChatController`, `ChatSessionAdapter`) & `frontend/src/types/chat.ts` | Implement a `ChatSessionAdapter` (`loadHistory`, `sendMessage`, `clearHistory`) for each chat surface in your app. |
| **AI Queue table & view** | `frontend/src/views/AiQueueView.vue`, `frontend/src/components/ai-queue/AiQueueTable.vue`, `frontend/src/state/aiQueueState.ts` | Pass custom `title`, `emptyMessage`, and `columns` (`AiQueueColumn[]`) props to `AiQueueView.vue` / `AiQueueTable.vue` to adapt columns to non-task AI jobs. |
| **Speech (STT / TTS)** | `frontend/src/state/sttState.ts`, `frontend/src/services/tts.ts`, `frontend/src/services/nativeStt.ts` | Works out of the box across WebGPU/WASM Whisper, `tauri-plugin-stt-api`, and Web Speech. |

---

## 6. Pipeline Trunk & Platform Wiring

| What to Customize | Where to Go | Notes |
| --- | --- | --- |
| **Tauri / Browser runtime container** | `frontend/src/services/tauriApp.ts`, `src/tauri/composition.ts`, `src/browser/composition.ts` | `getTauriApp()` / `getAppRuntime()` selects Tauri vs. Browser at runtime. Keep `getPipelineService()` as the single trunk into your domain `PipelineService`. |
| **App config schema** | `src/core/config/app-config.ts` & `frontend/src/state/settingsState.ts` | Update `AppConfig` and `emptyAppConfig()` for your app's top-level settings structure while keeping `theme`, `integrations`, `saved_themes`, and `persistent_sidebar`. |
| **Platform capability checks** | `frontend/src/services/platform.ts` | Centralize runtime feature flags (`isTauriRuntime`, `isAndroidPlatform`, `hasWebGpuSupport`, `canOpenLocalFolder`, `supportsByokIntegrations`). |
| **Notification payload & banner** | `frontend/src/state/notificationState.ts` & `frontend/src/components/common/FiredReminderBanner.vue` | Replace `syncAllRemindersToBackend()` if your app fires non-reminder notifications; customize `FiredReminderBanner.vue` via `title` / `titlePrefix` props. |
