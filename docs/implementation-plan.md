# Agent Pipeline CLI – Implementation Plan

Status: Phases 1–4 implemented. `create-category` added in TypeScript (not by copying `_example`).
Source proposal: [basic-proposal.md](./basic-proposal.md)

## 1. Summary

A file-system-backed personal assistant CLI. Recurring work is organised into **categories**. Each execution of a category is a **task instance** stored as a Markdown file. The user moves instances between stage folders with CLI commands. When an instance enters a stage that has an agent file, a local Ollama model runs that agent with a restricted set of tools.

There is no database. All state lives in plain Markdown and JSON files under `<workspace>/`.

## 2. Decisions

| Topic               | Decision                                                                             |
| ------------------- | ------------------------------------------------------------------------------------ |
| Runtime             | Node.js + TypeScript (ESM, NodeNext imports with `.js` extensions)                   |
| Agent execution     | LLM via the `openai` package, tool calling, `stream: false`. URL and key from `.env` |
| AI provider         | Name `ollama` and model `qwen-local:latest` in `data/settings.json`                  |
| Missing stage agent | Silently skipped. The move still happens. Nothing is logged for the missing agent.   |
| Order of operations | Move first, then run the agent for the new stage                                     |
| Agent failure       | Move is kept. Error is written to `audit.log` and reported by the CLI.               |
| Archive transitions | Allowed from `pending`, `paused`, and `active`                                       |
| Tool declaration    | YAML front matter in `agents/<stage>.md`                                             |
| Reminders           | Recorded only, in `categories/<name>/reminders.json`. No OS notifications.           |
| Persistent state    | Files only. No database.                                                             |

## 3. Terminology

- **Category**: a recurring type of work (for example `morning_routine`). Owns metadata, data, reminders, and agents.
- **Task instance**: one execution of a category. A Markdown file that is the historical record.
- **Stage**: the folder an instance is in. One of `pending`, `active`, `paused`, `completed`, `archived`.
- **Stage agent**: the file `agents/<stage>.md`. Optional.
- **Template category**: a folder whose name starts with `_` (for example `_example`). Ignored by `list` and `create`.

## 4. Workspace layout

```
<workspace>/
├── audit.log                     # append-only JSON lines
├── config.json                   # reserved; contents undecided, not read or written in v1
└── categories/<name>/
    ├── metadata.json             # title, description, frequency
    ├── data.json                 # reusable persistent data (set_category_data or by hand)
    ├── reminders.json            # reminders recorded for this category
    ├── chats/                    # one <instance-id>.json per instance: saved chat history
    ├── inbox/
    │   ├── pending/
    │   ├── active/
    │   ├── paused/
    │   ├── completed/
    │   └── archived/
    └── agents/
        ├── pending.md            # optional
        ├── active.md
        ├── paused.md
        ├── completed.md
        └── archived.md
```

The existing `<workspace>/` placeholders (`audit.log`, `config.json`, `categories/_example/`) are kept. `create-category` does not copy `_example`. `_example` is handled in Phase 6. `<workspace>/config.json` has no defined contents yet, so v1 neither reads nor writes it.

## 5. File formats

### 5.1 App settings (`data/settings.json`)

```json
{
	"workspaces": {
		"default": { "name": "default", "path": "workspace", "description": "Personal workspace" }
	},
	"selected_workspace": "default",
	"ai_provider": {
		"name": "ollama",
		"model": "qwen-local:latest",
		"runner": { "max_iterations": 6, "timeout_ms": 120000 }
	},
	"voice": { "speaker": "af_heart", "speed": 1 }
}
```

- `data/settings.json` holds all app and user settings: the workspace registry, the selected workspace, and the Ollama and runner settings. It is read and written only through `files/app-settings.ts`.
- Workspaces are registered here, not inside the workspace, because the workspace location must be known before any workspace file can be read. Each entry has a `name`, a `path`, and an optional `description`. Relative paths resolve from the `agent-pipeline/` folder. `selected_workspace` names the workspace that every command uses. There is no `workspace_dir` key and no environment variable for selecting a workspace.
- `data/settings.json` holds all app and user settings: the workspace registry, the selected workspace, and the AI provider (`ai_provider`: its `name`, `model`, and `runner` limits). It is read and written only through `files/app-settings.ts`. The settings file never holds a URL or a key.
- Workspaces are registered here, not inside the workspace, because the workspace location must be known before any workspace file can be read. Each entry has a `name`, a `path`, and an optional `description`. Relative paths resolve from the `agent-pipeline/` folder. `selected_workspace` names the workspace that every command uses. There is no `workspace_dir` key and no environment variable for selecting a workspace.
- `.env` holds the provider's connection details and secrets. For a provider named `<name>` in `ai_provider.name`, it needs `OPENAI_<NAME>_BASE_URL` (the OpenAI-compatible root, including `/v1`, for example `OPENAI_OLLAMA_BASE_URL=http://localhost:11434/v1`) and `OPENAI_<NAME>_API_KEY`. `<NAME>` is the upper-cased provider name. Ollama ignores the key, but it must be set to a non-empty value.
- Missing `ai_provider.runner` keys fall back to the defaults shown above. Missing `.env` values do not stop non-agent commands. They fail only when an agent runs, and the error names the variables to set.
- `speech_enabled` (optional, default `true`) turns read-aloud and dictation on or off. It is set from the TUI Settings screen.
- `voice` holds the read-aloud settings used by the TUI: `speaker` is a Kokoro voice name (for example `af_heart`) and `speed` is between 0.5 and 2. Missing keys fall back to `af_heart` and `1`. The TUI sets them from the Settings screen.
- `defaults` (default times and sounds) from the proposal is reserved. It is not used in v1, since there are no notifications.
- Validated on load with a strict zod schema. Invalid settings fail the command with a clear message.
- `<workspace>/config.json` is not used by v1. Its purpose is still to be decided.

### 5.2 `metadata.json`

```json
{ "title": "Morning routine", "description": "Start the day", "frequency": "daily" }
```

`title` is required. `description` and `frequency` are optional strings.

### 5.3 `data.json`

Free-form JSON object. Read by the runner as context on every chat turn and stage run, so it suits information that applies to every instance of the category, such as a CV. Written only by the `set_category_data` chat tool (§8.4a) or by hand.

Store long text as a string value under a short key. Keep each value as the full text. Example for a job application category:

```json
{
	"cv": "Jane Doe\n\nSenior engineer, 10 years of backend work in Python and Go.\n\n## Experience\n- ...",
	"preferred_locations": "Remote, or Berlin"
}
```

Keep facts that differ per job in the instance or its template instead.

### 5.4 `reminders.json`

```json
{
	"reminders": [
		{
			"id": "rem_01",
			"instance_id": "2026-11-17_140751",
			"text": "Stretch for 5 minutes",
			"due_at": "2026-11-17T15:00:00+02:00",
			"status": "active",
			"snoozed_until": null,
			"created_at": "2026-11-17T14:10:00+02:00"
		}
	]
}
```

- `status` is one of `active`, `snoozed`, `dismissed`.
- `snoozed_until` is set when status is `snoozed`, otherwise `null`.
- Created with `{ "reminders": [] }` on category creation.

### 5.5 Task instance file

Filename: `<id>.md`, where `<id>` is `YYYY-MM-DD_HHmmss`. On collision within the same second, append `-2`, `-3`, and so on.

````markdown
```json
{
	"id": "2026-11-17_140751",
	"category": "morning_routine",
	"status": "pending",
	"created_at": "2026-11-17T14:07:51+02:00"
}
```

# Morning routine

## Intent

<free text, written by the user>

## Content

<Markdown written by the user, or dropped in; agents never write here>

## Checklist

- [ ] Drink water
- [ ] Stretch

## Timeline

- 2026-11-17T14:07:51+02:00 created (pending)
````

- The first fenced `json` block is the header. Its `status` is updated after each move. The folder remains authoritative.
- The `## Timeline` section gets a timestamped line for each transition, checklist item added, checked or unchecked, and each `problem`, `achievement`, or `note` the chat agent records. It is the instance's history. Chat messages are not copied into it.
- `## Checklist` items use `- [ ]` and `- [x]`. `add_to_checklist` appends new `- [ ]` items.
- `## Content` holds Markdown the user wrote. No agent or tool writes to it, and `add_to_template` refuses the name `Content`. New instances start with only `## Content` and `## Timeline`. `## Intent`, `## Checklist`, `## Achieved`, `## Problems`, and `## Remarks` are created above `## Timeline` the first time something writes to them. Existing instance files are not changed.
- A headerless `.md` file dropped into `<category>/inbox/pending/` is imported the first time the app scans that stage. It becomes a new instance: the header is added, the category template is applied, the file's text goes under `## Content` (its `##` headings become `###`), and the drop is removed. The Timeline notes `imported from <name>.md`. Files that already have a header are left alone.

### 5.6 Stage agent file

```markdown
---
name: active
description: Guide the user through the routine
tools: [add_to_checklist, set_reminder, snooze_reminder]
---

...
```

Any tool in the registry can be listed in `tools:`, including `record_event` (for problems, achievements, and notes in the instance Timeline) and `mark_checklist_item_done` / `unmark_checklist_item_done`. The validator in `llm/agents.ts` rejects names that are not registered.

- The YAML front matter is parsed with the `yaml` package.
- `tools` lists the tool names the model may call. Tool names not in the list are rejected even if the model requests them.
- The body is the system prompt for the run.
- `name` and `description` are informational.

### 5.7 `audit.log`

One JSON object per line:

```json
{
	"ts": "2026-11-17T14:07:51+02:00",
	"file_path": "categories/morning_routine/inbox/pending/2026-11-17_140751.md",
	"stage": "pending",
	"notes": "created"
}
```

Events written:

- `created`
- `moved` (notes: `from=<stage> to=<stage>`)
- `agent ok` (notes include tool call count)
- `agent error` (notes include the error message, truncated)
- `config set` (notes include the key)

Paths are relative to `<workspace>/`. Missing agents produce no line.

## 6. Transitions

| From    | To        | Command               | Agent run on entry |
| ------- | --------- | --------------------- | ------------------ |
| (none)  | pending   | `create <category>`   | `pending.md`       |
| pending | active    | `start <id>`          | `active.md`        |
| pending | paused    | `pause <id>`          | `paused.md`        |
| pending | archived  | `archive <id>`        | `archived.md`      |
| active  | paused    | `pause <id>`          | `paused.md`        |
| active  | completed | `complete <id>`       | `completed.md`     |
| active  | archived  | `archive <id>`        | `archived.md`      |
| paused  | active    | `start <id>` (resume) | `active.md`        |
| paused  | archived  | `archive <id>`        | `archived.md`      |

`completed` and `archived` are terminal. Any other transition is rejected with an error that lists the allowed targets from the current stage.

### Transition procedure

1. Resolve the instance by id or unambiguous prefix across all stage folders of the category. Fail on zero or multiple matches.
2. Check the transition table. Fail if not allowed.
3. Check that the destination file does not exist. Fail if it does.
4. Rename the file into the target stage folder. Retry up to 3 times with 100 ms backoff on `EPERM` or `EBUSY` (common on Windows when an editor holds the file).
5. Rewrite the header `status` and append a `## Timeline` line. Write to a temp file in the same folder, then rename over the original.
6. Append an audit line.
7. If `agents/<stage>.md` exists, run the agent (section 7). Otherwise stop.

If step 5 or 6 fails after the rename, the folder is still correct and the error is reported. The next transition repairs the header.

## 7. Agent runner

### 7.1 Inputs

For a run, the runner builds:

- **System message**: the body of `agents/<stage>.md`.
- **Context message**: category `metadata.json`, `data.json`, and the instance file contents.
- **Tools**: the subset of registered tools named in the agent front matter, exposed in the OpenAI `tools` format (`{ type: "function", function: { name, description, parameters } }`). The wrapper in `src/llm/openai.ts` converts the neutral tool definitions to this format.

### 7.2 Loop

```
messages = [system, context]
for i in 1..max_iterations:
    response = chat({ host, model, messages, tools, timeout_ms })   // POST {host}/v1/chat/completions, stream: false
    if response has no toolCalls: break
    append assistant message (content and toolCalls) to messages
    for each toolCall:
        if name not in agent.tools: result = error("tool not allowed")
        else if arguments are not valid JSON: result = error("Invalid arguments")
        else result = execute tool (validated args)
        append { role: "tool", toolCallId, content: JSON(result) }
if iterations reached max: record agent error "iteration cap"
```

- Each request has `timeout_ms`. Timeout is an agent error.
- Tool arguments are validated with zod before execution. Invalid arguments produce a tool error result, and the loop continues.
- The model's final text is written to the instance `## Remarks` section as a dated line, unless it contains `NO_REMARK`, in which case no line is written.

### 7.3 Failure handling

| Failure                                | Behaviour                                                                |
| -------------------------------------- | ------------------------------------------------------------------------ |
| Ollama not reachable                   | Agent error audited. Move kept. CLI prints the error and exits non-zero. |
| Model returns malformed tool arguments | Treated as a tool error result. Loop continues until the cap.            |
| Iteration cap reached                  | Agent error audited. Partial tool effects are kept.                      |
| Tool throws                            | Error returned to the model as a tool result. Logged to audit.           |

## 8. Tools

Each tool is a pure function over the workspace, wrapped with a zod schema and a neutral tool definition (`name`, `description`, `parameters`). The `openai` wrapper turns that into the wire format.

### 8.1 `add_to_checklist`

- Args: `{ items: string[] }` (1 to 20 items, each 1 to 200 chars).
- Effect: appends `- [ ] <item>` lines to `## Checklist` in the current instance file. Writes via temp file + rename.
- Returns: `{ added: number }`.

### 8.2 `mark_checklist_item_done`

- Args: `{ item: string }`, the item text without the `- [ ]` prefix.
- Effect: changes the one unchecked `## Checklist` line with that exact text to `- [x]` in the current instance file, and appends a `checklist: checked "<item>"` line to `## Timeline`. Fails if no unchecked item matches or the item is already done.
- Returns: `{ done }`.

### 8.2a `unmark_checklist_item_done`

- Args: `{ item: string }`, the item text without the `- [x]` prefix.
- Effect: changes the one checked `## Checklist` line with that exact text back to `- [ ]`, and appends a `checklist: unchecked "<item>"` line to `## Timeline`. Fails if no checked item matches or the item is already open.
- Returns: `{ undone }`.

### 8.2b `record_event`

- Args: `{ kind: 'problem' | 'achievement' | 'note', text: string }`. `text` is a single line.
- Effect: appends `<kind>: <text>` to `## Timeline` in the current instance file.
- Returns: `{ kind }`.

### 8.2c `add_tags`

- Args: `{ tags: string[] }`. Between 1 and 5 tags, each lowercased and matching `[a-z0-9][a-z0-9_-]{0,31}`. Duplicates are dropped.
- Effect: appends one `## Timeline` line of `[tag=<name>]` markers, such as `- <timestamp> [tag=gardening] [tag=ideas]`. The instance text is not changed.
- Returns: `{ tags }`.

### 8.3 `add_to_template_checklist`

- Args: `{ items: string[] }`, same limits as `add_to_checklist`.
- Effect: appends `- [ ] <item>` lines to `## Checklist` in the category `template.md`. Only instances created later are affected.
- Returns: `{ added: number }`.

### 8.4 `add_to_template`

- Args: `{ section: string, text: string }`. `section` is a plain name without `#` and not `Checklist`. `text` is up to 2000 chars, may span lines, and must not contain `##` headings.
- Effect: appends `text` to the end of `## <section>` in the category `template.md`, creating the section if it is missing. Only instances created later are affected.
- Returns: `{ section }`.

### 8.4a `set_category_data`

- Args: `{ key: string, value: string }`. `key` is lowercase letters, digits, or underscores, up to 64 chars. `value` is up to 20000 chars, may span lines, and is the full text, not a change.
- Effect: sets `key` in the category `data.json` and keeps the other keys. Every instance of the category sees the new data from its next message. Instance files are not changed.
- Returns: `{ key }`.

### 8.5 `set_reminder`

- Args: `{ text: string, due_at: string }` where `due_at` is ISO 8601 with offset.
- Effect: appends an entry to `reminders.json` with `instance_id` set to the current instance, `status: "active"`, and a new id `rem_<n>`.
- Returns: `{ reminder_id }`.

### 8.6 `snooze_reminder`

- Args: `{ reminder_id: string, until: string }`.
- Effect: sets `status: "snoozed"` and `snoozed_until` on the matching entry. Only reminders whose `instance_id` is the current instance can be snoozed. Any other id fails as not found.
- Returns: `{ reminder_id, snoozed_until }`.

Reminders are never fired. The `due_at` value is only recorded. The context message lists the current instance's reminders from `reminders.json`, so the model can snooze them in later runs.

## 9. CLI

Parsed with `node:util` `parseArgs` to avoid a framework dependency.

| Command                                                     | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `create-category <name> --title <text>`                     | Creates `categories/<name>/` with `metadata.json` (`{ "title" }`), `data.json` (`{}`), `reminders.json` (`{ "reminders": [] }`), `inbox/<stage>/` for every stage, and an empty `agents/`. Title is required and single-line. Fails with exit `1` if the category exists, and exit `2` for an invalid name or title.                                                                                                                                                                       |
| `create <category>`                                         | Creates a pending instance with the template in §5.5. Runs `pending.md` if present. Prints the id.                                                                                                                                                                                                                                                                                                                                                                                         |
| `list [--category <name>] [--stage <stage>]`                | Lists instances in `pending` by default. Shows id, category, title, and first line of Intent.                                                                                                                                                                                                                                                                                                                                                                                              |
| `start <id>`                                                | `pending`→`active` or `paused`→`active`.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `pause <id>`                                                | `pending`→`paused` or `active`→`paused`.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `complete <id>`                                             | `active`→`completed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `archive <id>`                                              | `pending`/`paused`/`active`→`archived`.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `set-provider <name>`                                       | Sets `ai_provider.name` in `data/settings.json`. Letters, digits, and underscores, starting with a letter, because the name becomes `OPENAI_<NAME>_BASE_URL`. Exit `2` if invalid.                                                                                                                                                                                                                                                                                                         |
| `set-model <model>`                                         | Sets `ai_provider.model`. Exit `2` if blank.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `list-workspaces`                                           | Lists registered workspaces with their paths and descriptions. The selected one is marked `*`.                                                                                                                                                                                                                                                                                                                                                                                             |
| `add-workspace <name> --path <path> [--description <text>]` | Registers a workspace in `workspaces`. Does not select it. Fails with a `conflict` error (exit `1`) if the name already exists, or if anything already exists at `path`, so an existing folder is never taken over. Fails with an `invalid` error (exit `2`) if the folder cannot be created or written: its nearest existing ancestor is not a folder, or a probe file cannot be created there. The folder itself is created on first use. Relative paths resolve against the app folder. |
| `select-workspace <name>`                                   | Sets `selected_workspace`. Fails with a `not_found` error (exit `1`) if the name is not registered.                                                                                                                                                                                                                                                                                                                                                                                        |

`--category` is required for id lookup when ids could collide across categories. An id that matches more than one category fails with the list of candidates.

Exit codes: `0` success, `1` operation failed, `2` usage error. Each error carries a `kind` that the CLI turns into an exit code and the API turns into an HTTP status:

| Kind        | Meaning                                                                        | Exit | HTTP |
| ----------- | ------------------------------------------------------------------------------ | ---- | ---- |
| `invalid`   | Bad input: name, title, model, stage, id, or a path that escapes the workspace | `2`  | 400  |
| `not_found` | Workspace, category, or instance does not exist                                | `1`  | 404  |
| `conflict`  | Already exists, destination occupied, ambiguous id, no workspace selected      | `1`  | 409  |
| `failed`    | Any other operation failure, such as an agent error                            | `1`  | 422  |

Exit codes before the kind refactor: "not found" and "conflict" errors exited `2`. They now exit `1`. Scripts that matched exit `2` for those cases must be updated.

Data root: the `path` of the workspace selected in the app registry (`data/settings.json`). Commands that use workspace data (`create-category`, `create`, `list`, `start`, `pause`, `complete`, `archive`) first check that a workspace is selected and fail with a `conflict` error (exit `1`) if not. The settings commands run without one, so a fresh install can add and select a workspace. `help` runs without a registry.

## 9.1 HTTP API

`npm run api` starts the Express adapter in `src/api/server.ts`. It binds `API_HOST` (default `127.0.0.1`) on `API_PORT` (default `3160`). Every route calls the same `PipelineService` as the CLI, so it has the same rules and the same errors. Request bodies are validated with zod. Invalid input returns 400 with `{ error }`.

Authentication: every `/api` request must send `Authorization: Bearer <API_TOKEN>`. A missing or wrong token returns 401 before the body is read. `API_TOKEN` is read from `.env` and must be at least 16 characters. The server refuses to start without one. Generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.

| Method and path                      | Body                           | Success                        |
| ------------------------------------ | ------------------------------ | ------------------------------ |
| `GET /api/instances`                 | query: `category?`, `stage?`   | 200 list                       |
| `POST /api/instances`                | `{ category }`                 | 201 created instance           |
| `POST /api/instances/:id/transition` | `{ target, category? }`        | 200                            |
| `GET /api/instances/:id/file`        | query: `category`              | 200 `{ stage, text }`          |
| `POST /api/categories`               | `{ name, title }`              | 201                            |
| `GET /api/workspaces`                | none                           | 200 `{ selected, workspaces }` |
| `POST /api/workspaces`               | `{ name, path, description? }` | 201                            |
| `PUT /api/workspaces/selected`       | `{ name }`                     | 204                            |
| `PUT /api/settings/provider`         | `{ name }`                     | 204                            |
| `PUT /api/settings/model`            | `{ model }`                    | 204                            |

Agent calls run inside the request, so `POST /api/instances` and the transition routes wait for the model. Authentication is a single shared bearer token. Use HTTPS or a trusted network before exposing the API beyond localhost, because the token is sent in clear text over plain HTTP.

## 10. Validation and safety

- Category names: `^[a-z0-9][a-z0-9_-]*$`. Names starting with `_` cannot be created by the CLI.
- Instance ids: `^\d{4}-\d{2}-\d{2}_\d{6}(-\d+)?$`, or an unambiguous prefix of one.
- All workspace data access goes through `WorkspaceUtils` in `src/files/workspace.ts`, which is the domain API (for example `readInstance`, `moveInstance`, `appendAuditEntry`). Its generic file helpers (`FileUtils` in `src/files/utils.ts`) are private to it. The only other module in `src/files/` that touches the file system is `settings.ts`, which reads the app registry.
- Every path is built inside `WorkspaceUtils`, which throws an `invalid` error if the result leaves the workspace root.
- The runner never executes shell commands and never writes outside the instance file, `reminders.json`, and the audit log.
- Instance files are rewritten only through the functions in `instances.ts`. No other code writes them.

## 11. Module responsibilities

| Module                        | Responsibility                                                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cli.ts`                      | Parse args and usage checks, call the pipeline service, print results, map errors to exit codes                                                  |
| `service/pipeline-service.ts` | `createPipelineService`: validated operations (create category and instance, list, transition) with no argv, console, or HTTP. Queues stage agents per category |
| `service/default.ts`          | `createDefaultPipelineService`: wires the selected workspace and agent settings into the service                                                 |
| `api/app.ts`                  | `createApiApp(service)`: Express routes, zod request parsing, and the kind-to-HTTP-status mapping. No business logic                             |
| `api/server.ts`               | Entry point for `npm run api`: builds the default service and listens on `API_HOST`:`API_PORT`                                                   |
| `config/app-config.ts`        | App settings (`data/settings.json`): workspace registry, selected workspace, AI provider and runner                                              |
| `config/workspace-config.ts`  | `getWorkspaceUtils(name?)`: resolve the selected workspace into a `WorkspaceUtils`                                                               |
| `files/workspace.ts`          | `WorkspaceUtils`: the domain API for workspace data; uses `FileUtils` privately                                                                  |
| `files/utils.ts`              | `FileUtils`: generic file helpers, used only by `WorkspaceUtils` and `app-settings.ts`                                                           |
| `files/settings.ts`           | Read and write the app registry text                                                                                                             |
| `paths.ts`                    | Stage names, category and id validation (pure, no file access)                                                                                   |
| `categories.ts`               | List and load categories; create a category folder with templates                                                                                |
| `instances.ts`                | Create instances, find by id/prefix, parse and rewrite the header, append to Timeline and Checklist                                              |
| `transitions.ts`              | Transition table, no-clobber rename with retry, orchestration of §6                                                                              |
| `logs/audit.ts`               | Append audit lines                                                                                                                               |
| `llm/agents.ts`               | Read `agents/<stage>.md`, parse front matter and body                                                                                            |
| `llm/runner.ts`               | Tool-calling loop (§7)                                                                                                                           |
| `llm/openai.ts`               | The only module that imports `openai`. Wraps the client with a timeout and maps messages, tools, and errors                                      |
| `llm/tools/index.ts`          | Tool registry: name, schema, tool definition, handler                                                                                            |
| `llm/tools/*.ts`              | Individual tool handlers (§8)                                                                                                                    |
| `reminders.ts`                | Read and write `reminders.json`                                                                                                                  |
| `chat-history.ts`             | `ChatHistory` class: load, append, and clear `chats/<id>.json`                                                                                   |

Dependencies: `yaml` (front matter), `zod` (validation). Dev: `typescript`, `tsx`, `vitest`, `@types/node`.

## 12. Phases

Each phase ends with `npm test` and `npm run typecheck` passing.

### Phase 1 – Scaffold

- `package.json` with scripts: `build`, `typecheck`, `test`, `cli` (runs via `tsx`).
- `tsconfig.json` (NodeNext, strict).
- `src/cli.ts` with `--help` and command stubs.
- **Exit:** `npm run cli -- --help` prints usage.

### Phase 2 – Filesystem core

- `paths.ts`, `config.ts`, `categories.ts`, `audit.ts`, `instances.ts` (create and list only).
- `create-category` (in `categories.ts`, builds the §4 layout directly; `_example` is not copied).
- `create` and `list` commands.
- Tests (temp workspace per test): name validation, config defaults and invalid config, create writes the correct header and template, list filters by stage, `_`-prefixed categories are excluded, id collision suffixing.
- **Exit:** create then list works in a temp workspace.

### Phase 3 – Transitions

- `transitions.ts` with the table in §6, no-clobber rename, retry on `EPERM`/`EBUSY`, header rewrite, Timeline append.
- `start`, `pause`, `complete`, `archive` commands (agents not yet run).
- Tests: every allowed transition; every rejected transition (including out of terminal states); destination exists; unknown id; ambiguous prefix; header and Timeline correct after each move; audit lines written.
- **Exit:** full lifecycle in a temp workspace.

### Phase 4 – Agents and Ollama runner

- All AI logic lives in `src/llm/`: `agents.ts` (front matter parsing, missing file returns `null`), `openai.ts` (the only module that imports `openai`), `runner.ts`, and `tools/index.ts`. Transitions and the CLI reach the model only through `AiQueue` in `llm/ai-queue.ts`, which runs `StageRunner.runStageAgent` in `llm/runner.ts` one job at a time from each category's `ai-queue.json`. The Settings page links to an "AI Queue" page (`GET /api/ai-queue`, or `PipelineService.listAllAiQueues`) that lists queued, running, and failed jobs across all categories, polled every 2 seconds while open. When a job finishes, it leaves `ai-queue.json` and is appended to the category's `ai-queue-history.json` with status `completed` or `skipped` (skipped when its instance moved on or was deleted) and a `completedAt` time. Failed jobs stay in `ai-queue.json`.
- Tests against a fake OpenAI-compatible server (`POST /v1/chat/completions`) on an ephemeral port (`node:http`):
  - missing agent: no request made, no audit line
  - tool-call round trip: fake returns a tool call, runner executes it, sends the tool result, and stops on a text reply
  - tool not in front matter: rejected and reported to the model
  - tool arguments that are not valid JSON: rejected and reported to the model, tool not run
  - Ollama unreachable: move kept, `agent error` audited, CLI exits `1`
  - timeout
  - iteration cap
- Manual check (you run Ollama): confirm the configured model supports tool calling by running one agent against a real instance.
- **Exit:** transition triggers the runner; all failure paths covered.

### Phase 5 – Tools and reminders

- `llm/tools/index.ts`, `add_to_checklist`, `set_reminder`, `snooze_reminder`, `reminders.ts`.
- Tests: checklist items appended under the right heading; reminder entry shape; snooze of unknown id fails; zod rejects invalid args; oversize item list rejected.
- **Exit:** each tool's effect on the files is verified by tests.

### Phase 6 – Config, docs, template

- `config set` command with validation.
- `<workspace>/categories/_example/` completed as a working template (metadata, data, reminders, sample agents for each stage).
- `agent-pipeline/README.md`: setup, commands, workspace layout, Ollama requirements.
- Tests: `config set` round trip; invalid value rejected without writing.
- **Exit:** the §13 smoke test passes using a category made with `create-category`.

## 13. Verification

Automated (every phase): `npm test`, `npm run typecheck`.

Smoke test (Phase 6, in a temp copy of the workspace):

1. `create <category>` → file in `pending/`, `pending.md` agent ran (if present).
2. `start <id>` → file in `active/`, header `status: active`, Timeline has two lines.
3. `pause <id>` → `paused/`.
4. `start <id>` (resume) → `active/`.
5. `complete <id>` → `completed/`, `completed.md` ran.
6. `archive` on a completed instance fails with the allowed-targets message.
7. `audit.log` has one line per event, all valid JSON.

Manual (requires the user's Ollama): one run of a real agent with `add_to_checklist` and `set_reminder`; confirm the file and `reminders.json` are updated.

## 14. Risks

| Risk                                              | Mitigation                                                                                         |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Chosen Ollama model does not support tool calling | Verify in Phase 4 before relying on it. Choose another local model if needed.                      |
| Small local models make malformed tool calls      | Strict zod validation, error results fed back to the model, iteration cap.                         |
| Windows file locks (`EPERM`) during rename        | Retry with backoff; clear error message.                                                           |
| Crash between rename and header rewrite           | Folder is authoritative. Next transition repairs the header.                                       |
| Agent writes unexpected content into instances    | Tools are restricted to named sections; the runner never writes free text except the Remarks line. |
| Scope creep into reminders delivery               | Explicitly out of scope until a later decision.                                                    |

## 15. Open items and assumptions

- **Formatting:** `.prettierrc.json` is copied from the notes-app (tabs, single quotes, width 100, trailing commas, CRLF). Scripts: `npm run format` and `npm run format:check`. `<workspace>/` (user data) and `docs/basic-proposal.md` (the source proposal) are excluded in `.prettierignore`. `agent-pipeline/` has no `AGENTS.md`. Adding one is optional.
- **Ollama reuse:** the notes-app backend has its own Ollama client under `backend/src/llm/`. `agent-pipeline` does not reuse it and does not depend on the backend package. It uses the `openai` package against Ollama's `/v1` endpoint instead.
- **`list` scope:** the proposal says `list` shows pending instances. The `--stage` and `--category` options are additions. Remove them if unwanted.
- **Remarks from the model:** the model's final text is recorded under `## Remarks`. The proposal does not specify this, so it can be dropped if undesired.
- **Config `defaults`:** reserved, unused in v1.
