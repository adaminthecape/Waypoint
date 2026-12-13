# Waypoint

*A local-first, cross-platform task and knowledge pipeline with an isolated TypeScript core, WebGPU in-browser LLM inference, and hybrid BYOK cloud/local AI.*

---

## Overview

**Waypoint** organizes recurring work, notes, and projects into structured **categories** (e.g., *Recipes*, *Work Projects*, *Job Search*), where every task instance progresses through a deterministic lifecycle:

**Pending** → **Active** → **Paused** → **Completed** → **Archived**

Every workspace is stored as human-readable Markdown, JSON, and append-only audit logs—portable across a native Tauri desktop/mobile app, a zero-setup WebGPU browser sandbox, a React/Ink Terminal UI (TUI), and a Node.js CLI/API.

---

## Core Engineering & Architecture Highlights

### 1. Strictly Isolated Hexagonal Core (`src/core/`)
- **Zero Platform Coupling:** All domain logic, Zod-validated document schemas, lifecycle state transitions, and service orchestration live in `src/core/` behind host-agnostic port interfaces (`FileSystemInterface`, `FolderInspector`, `SettingsStore`, `CredentialStore`, `LlmClient`, `SttClient`).
- **Build-Time Boundary Enforcement:** `npm run check:boundary` (`scripts/check-core-boundary.mjs`) runs as part of `typecheck` and fails the build if `src/core/` references `node:*`, `dotenv`, `process`, `import.meta`, or `Buffer`.
- **Transparent Storage Routing:** `RoutingDataAccessLayer` routes operations across app-level settings, local filesystems, browser IndexedDB, or a remote sync server (`RemoteDataAccessApi`) without the domain layer knowing where bytes live.

### 2. In-Browser WebGPU LLM Engine & Logit-Level Tool Gating
- **Zero-Backend WebGPU Inference:** Runs `q4f16`-quantized ONNX models (`SmolLM2-135M`, `Qwen2.5-0.5B/1.5B`, `Qwen3-0.6B`, `Qwen3.5-0.8B`) directly in the browser via `@huggingface/transformers`.
- **Chunked WebGPU Prefill:** Splits long prompts into 512-token prefill chunks (`PREFILL_CHUNK_TOKENS = 512`) to cap intermediate logits buffers (~311 MB vs. ~3 GB for a 5K-token single pass) and avoid WebGPU buffer allocation failures.
- **Constrained Decoding (`ToolValueGate`):** Rather than relying on unconstrained prompting for small 0.1B–1.5B models, a core `ToolValueGate` pairs with a custom `LogitsProcessor` to mask token probabilities during tool selection—guaranteeing the model can only emit registered tool names or `null`.
- **Hybrid BYOK Routing:** Seamlessly switches between local WebGPU models and any OpenAI-compatible cloud endpoint using Bring-Your-Own-Key (BYOK) credentials.

### 3. Local-First Speech Pipeline (STT & TTS)
- **In-Browser Whisper STT:** `BrowserSttClient` runs quantized Whisper models (`whisper-tiny.en`, `whisper-base.en`, `whisper-tiny`) client-side via `@huggingface/transformers` on WebGPU/WASM for hands-free Focus Mode.
- **Native & Browser Audio Engines:** Desktop/Node environments support local neural TTS via `sherpa-onnx-node` (Kokoro) and native STT via `tauri-plugin-stt-api` and `sherpa-onnx-node`, while the browser sandbox pairs Whisper STT with Web Speech synthesis (`speechSynthesis`) and an in-browser Kokoro TTS engine (`kokoro-js` running in a background Web Worker via WebGPU/WASM, testable in **Settings → Advanced** via `VoiceModelTestView`).

### 4. Security, Privacy & Optional Cloud Sync
- **OS Keyring Integration:** In the Tauri native client, BYOK API keys are stored in the operating system's native keyring via Tauri IPC (`get_secret` / `set_secret` / `delete_secret`), never in plain-text config files.
- **Browser Sandbox Isolation:** The web build persists workspaces and settings locally in IndexedDB (`waypoint-storage`) with `DOMPurify` Markdown sanitization and zero external telemetry unless a user configures a cloud LLM provider.
- **Optional Self-Hosted Sync Server:** An Express 5 + WebSocket (`ws`) microserver (`src/cloud-server/`) provides JWT-authenticated remote workspace storage and real-time change notifications across devices.

---

## Runtime & Platform Matrix

| Capability | Native App (Windows, Linux, Android) | Web Sandbox (Zero-Setup) | CLI / TUI / Local API |
| --- | --- | --- | --- |
| **Shell / UI** | Tauri v2 + Vue 3 + Tailwind CSS v4 | Browser + Vue 3 + Tailwind CSS v4 | React 19 + Ink 8 (TUI) / Node CLI & Express API |
| **Storage Backend** | Native local filesystem (Markdown/JSON) | IndexedDB (`waypoint-storage`) | Native local filesystem |
| **Credential Store** | OS-level Keyring (via Tauri IPC) | Browser-local storage | `.env` / process environment |
| **AI Inference** | Hybrid (Cloud BYOK OpenAI-compatible + Local) | Local WebGPU (`@huggingface/transformers`) + Cloud BYOK | Cloud BYOK OpenAI-compatible |
| **Speech (STT / TTS)** | `tauri-plugin-stt-api` / Web Speech | Whisper (WebGPU/WASM) / Kokoro TTS (`kokoro-js` Worker) & Web Speech | `sherpa-onnx-node` (Whisper + Kokoro TTS) |

---

## Multi-Surface Delivery & Design System

- **Shared Domain, Four Interfaces:** One TypeScript core powers the **Tauri GUI**, **Web Sandbox**, **Ink TUI**, and **CLI/HTTP API**.
- **Token-Driven Vue 3 UI:** Built with atomic `Ui*` primitives (`UiCategorizedNav`, `UiModal`, `UiCard`, etc.) and centralized CSS custom properties (`--bg`, `--accent`, `--radius-*`, `--space-*`) configurable live via a built-in theme editor.
- **Structured AI Copilot:** Category templates, granular task checklists, local reminders, and per-stage agent definitions let the AI assistant act on scoped task context with deterministic audit logging.

---

## Tech Stack Summary

- **Core & Validation:** TypeScript, Zod, Vitest, custom static boundary checker
- **Frontend & Native Shell:** Vue 3, Vite, Tailwind CSS v4, Tauri v2 (Desktop & Android), DOMPurify, Marked
- **Terminal & Backend:** Node.js, React 19 + Ink 8 (TUI), Express 5 + `ws` (Local API & Cloud Sync Server)
- **Local AI & Speech:** `@huggingface/transformers` (WebGPU/WASM LLM & Whisper STT), `sherpa-onnx-node` (Kokoro TTS / STT), OpenAI SDK (BYOK)
