# Focus Mode

Focus Mode is Waypoint's hands-free, voice-first work session flow designed to support deep work and hyperfocus without screen distractions, and to close every session with a concrete, factual summary of what was accomplished.

## Why Focus Mode Exists

During deep work or hyperfocus, it is easy to lose track of time and finish a long stretch of effort with no clear record of what actually happened. Focus Mode solves this by:

- **Staying out of your way** while you work ("listen more than respond").
- **Tracking time deterministically** in app state rather than relying on LLM estimates.
- **Capturing side-tasks and updates by voice** without switching windows or breaking flow.
- **Closing the loop** with a spoken and written summary saved directly to your Kanban board.

## Starting a Session

You can launch Focus Mode from two places:

1. **Standalone Session** — Click **Focus** in the Workspace Dashboard header. At the end of the session, you can save the summary as a new `completed` item in any category.
2. **Task-Attached Session** — Click **Focus** in a task's header. Waypoint loads that task's context, records `entered focus mode` in the task's `## Timeline`, and automatically appends the session summary and `exited focus mode (<duration>)` when you finish.

When a session starts:
- A deterministic timer begins (`Date.now()`-based, `MM:SS` / `HH:MM:SS`).
- A Screen Wake Lock is requested (when supported) so the screen stays awake in desk mode.
- Waypoint plays a soft start chime and greets you aloud via TTS: *"I'm with you. Tell me what you're working on."*

## During the Session

Focus Mode uses a **companion, not a manager** persona:

- **Silent Logging by Default**: On desktop, continuous Voice Activity Detection (VAD) listens for speech, transcribes utterances locally, and logs them quietly with a subtle chime. Pure Whisper non-speech artifacts (such as `(door opens)` or `[BLANK_AUDIO]`) are filtered out automatically.
- **Tap-to-Speak Fallback**: On Android (using native `SpeechRecognizer`) or if VAD is unavailable, tap the center orb surface to start and stop a voice check-in. You can also type updates into the quick input bar at any time.
- **Trigger Phrases**: Start an utterance with `"Hey Waypoint..."` (or `"Okay Waypoint..."` / `"Waypoint..."`) to get a brief 1–2 sentence spoken reply.
- **Echo / Self-Trigger Prevention**: Microphone capture is automatically muted while TTS is speaking, plus a 400 ms tail buffer afterward, so Waypoint never transcribes its own voice.
- **Visual Orb Feedback**:
  - *Ambient breathing ring*: Listening quietly.
  - *Live ripple*: Hearing you speak or recording.
  - *Solid glow*: Waypoint is speaking.
  - *Hollow dashed ring*: Microphone paused.

### Mid-Session Workspace Tools

Even without looking at the board, Focus Mode can run bounded workspace tools when you mention follow-ups or progress:

| Tool | Purpose |
|---|---|
| `list_categories` | Inspect existing categories before routing a new item |
| `create_task` | Capture a side-quest or follow-up in an existing category |
| `append_notes` | Append a progress note to the attached task |
| `update_checklist` | Add, check off, or uncheck items on the attached task |
| `move_task_stage` | Move a task between lifecycle stages (e.g., `active`, `paused`, `completed`) |
| `add_reminder` | Attach a timestamped reminder to a task |

Creating new categories or modifying workflows is intentionally guarded so stray remarks do not clutter your workspace.

## Ending & Summarizing

Say **"Summarize"** or **"End session"** (or click **End & Summarize**) to wrap up:

1. The deterministic elapsed duration is finalized from the session's start and end timestamps.
2. Waypoint generates a concise, factual summary grounded in your logged utterances, tool actions, and exact duration (falling back to a deterministic summary if no AI provider is configured).
3. The summary is read aloud via TTS and displayed on the completion screen.
4. **Persistence**:
   - **Task-attached**: The summary is automatically appended to the task's `## Notes` and recorded in `## Timeline`, and exiting logs `exited focus mode (<duration>)`.
   - **Standalone**: Choose a category (and optional title) to save the session as a `completed` task on your board.

## Architecture & Key Files

- **Core Agent & Duration Formatting**: [src/core/llm/focus.ts](file:///d:/Code/agent-pipeline/src/core/llm/focus.ts)
- **Focus Workspace Tools**: [src/core/llm/tools/index.ts](file:///d:/Code/agent-pipeline/src/core/llm/tools/index.ts)
- **Service Layer**: [src/core/service/pipeline-service.ts](file:///d:/Code/agent-pipeline/src/core/service/pipeline-service.ts), [src/core/service/cached-pipeline-service.ts](file:///d:/Code/agent-pipeline/src/core/service/cached-pipeline-service.ts)
- **Frontend State & Trigger Classification**: [frontend/src/state/focusState.ts](file:///d:/Code/agent-pipeline/frontend/src/state/focusState.ts)
- **Audio, TTS, & Wake Lock Services**: [frontend/src/services/focusAudio.ts](file:///d:/Code/agent-pipeline/frontend/src/services/focusAudio.ts), [frontend/src/services/tts.ts](file:///d:/Code/agent-pipeline/frontend/src/services/tts.ts), [frontend/src/services/wakeLock.ts](file:///d:/Code/agent-pipeline/frontend/src/services/wakeLock.ts)
- **UI View**: [frontend/src/views/FocusModeView.vue](file:///d:/Code/agent-pipeline/frontend/src/views/FocusModeView.vue)
- **Tests**: [test/focus.test.ts](file:///d:/Code/agent-pipeline/test/focus.test.ts)
