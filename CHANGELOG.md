# Changelog

All notable changes to **Waypoint** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

---

## [1.1.0] - 2026-12-11

### Added
- **Browser Voice Model Test & Kokoro TTS:** Added an in-browser voice model test view (`VoiceModelTestView`) under **Settings → Advanced** to test ONNX TTS models with WebGPU/WASM and compare with Web Speech voices, powered by `kokoro-js` running in a background Web Worker (`browserTts.worker.ts`) with voice and speed controls.
- **Base-App Customization & Configurable Frontend:** Centralized app metadata/branding (`frontend/src/config/appMeta.ts`), added a customization guide (`docs/base-app-customization.md`), and exposed props to tailor settings categories and copy, hide the AI queue link, customize queue columns and empty states, and adapt reminder banner titles.
- **Reusable App Shell & Sidebar Drawer:** Extracted `UiAppShell`, `UiSidebarDrawer`, and `sidebarShellState` to separate responsive sidebar shell state from workspace navigation and make bottom navigation actions and breadcrumbs configurable.
- **Decoupled Runtime & Storage Interfaces:** Added frontend chat types (`frontend/src/types/chat.ts`), an overridable AI provider runtime in `integrationState.ts` for model discovery and secret management, and a pluggable theme storage adapter in `themeState.ts`.

### Changed
- **Settings & UI Standardization:** Moved the persistent sidebar toggle into Settings, standardized components on the danger theme token and `UiSelect`, and removed obsolete components and unused CSS rules (`AppHeader.vue`, `SectionCard.vue`, `SidebarTrigger.vue`).

---

## [1.0.0] - 2026-12-11

**Waypoint 1.0.0** is the first stable, production-ready release of the local-first personal organizer, task pipeline, and AI assistant. Previously developed under `0.x` as `agent-pipeline`, this release formalizes the **Waypoint** branding across desktop, web, and Android.

### Try the Web Demo

You can try Waypoint directly in your browser at **[adaminthecape.github.io/Waypoint](https://adaminthecape.github.io/Waypoint)**—no installation or account required. The live demo runs in a browser sandbox backed by local IndexedDB storage and supports both Bring-Your-Own-Key (BYOK) cloud models and in-browser WebGPU AI inference.

### Highlights

- **Local-First, Plain-Text Workspaces:** Organize work into **categories** (each with optional templates) and track items through deterministic, customizable lifecycle **stages** (defaulting to *Pending → Active → Paused → Completed → Archived*) with append-only audit logs and local reminders.
- **Hybrid AI Assistant (BYOK & In-Browser WebGPU):**
  - Connect any OpenAI-compatible endpoint with Bring-Your-Own-Key (BYOK) credentials stored in the OS keyring on native Tauri builds.
  - Run quantized ONNX models (`SmolLM2-135M`, `Qwen2.5-0.5B/1.5B`, `Qwen3-0.6B`, `Qwen3.5-0.8B`) directly in the browser via WebGPU (`@huggingface/transformers`) with chunked prefill and constrained tool selection (`ToolValueGate`).
  - Configure per-stage AI helpers, task checklists, and conversation history.
- **Focus Mode & Voice Pipeline:** Hands-free focus sessions with Speech-to-Text (in-browser Whisper via WebGPU/WASM, native `tauri-plugin-stt-api`, or `sherpa-onnx-node`) and Text-to-Speech (Web Speech synthesis or Kokoro TTS via `sherpa-onnx-node`).
- **Multi-Surface Delivery:** Powered by a strictly isolated TypeScript core (`src/core/`), supporting:
  - **Desktop & Android App** (Tauri v2 + Vue 3 + Tailwind CSS v4)
  - **Web Sandbox** (zero-setup browser mode backed by IndexedDB)
  - **Terminal UI** (React 19 + Ink 8)
  - **CLI & HTTP API** (Node.js + Express 5)
  - **Optional Cloud Workspace Server** (Express 5 + WebSocket sync with JWT authentication)
- **Live Theme Customization:** Token-driven UI with built-in themes and a live theme editor for colors, typography, border radius, and spacing.

### What's New Since `0.2.6`

#### Added
- **Workspace Import & Export:** Added portable JSON workspace bundles (`workspace-bundle`) for exporting and importing workspaces, along with a dashboard export action for non-cloud workspaces.
- **Welcome Screen Theme Selector:** Added a theme selector directly to the empty workspace welcome screen so users can pick built-in or saved themes during onboarding.

#### Changed
- **App Branding & Version:** Updated the desktop window title, Tauri `productName`, Android app name, and all workspace/Rust/Tauri package manifests to **Waypoint `1.0.0`**.
- **Onboarding & Copy:** Simplified workspace onboarding, sample task titles, and settings terminology across the dashboard, category, and task views.
- **Responsive & Compact Layouts:** Reduced page padding on mobile screens and tightened layouts and headers for short viewports.
