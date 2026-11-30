## Agent Pipeline Protocol – Basic Proposal

### 1. Purpose
Create a lightweight personal assistant that lets the user run any recurring work (morning routine, exercise, grocery run, job application, etc.).  
- Each concrete execution becomes an independent **task instance**.  
- An AI agent defined in Markdown drives the steps and calls simple tools; the user starts/pauses/completes via file‑system moves.  

In short:
- this is a **standalone engine**, that:
- given a target **workspace**, organised by **categories**;
- it **spawns files** within designated folders in the workspace;
- it **moves files** within designated folders in the workspace;
- it **appends metadata** to files within the workspace;
- it **stores agents** as markdown files within the workspace;
- it **runs agents** using context built from the workspace.

### 2. Directory Structure
```
<workspace>/
├── audit.log                  # system log file
├── config.json                # app/user config
└── categories/[name]/         # one folder per category (recurring work type)
    ├── metadata.json          # title, description, frequency
    ├── data.json              # reusable checklist / persistent data
    ├── reminders.json         # any reminders for the category
    │   
    ├── inbox/
    │   ├── pending/           # task‑instance files created here
    │   ├── active/
    │   ├── paused/
    │   ├── archived/
    │   └── completed/
    │
    └── agents/
        ├── pending.md
        ├── active.md
        ├── paused.md
        ├── archived.md
        └── completed.md
```
All files are plain Markdown or JSON; the only external “system” files are optional `config.json` and a plain‑text `audit.log`.

### 3. Basic File Operations
1. **Create / add instance** – CLI writes `<date>-<time>.md` into `categories/<cat>/inbox/pending/`.  
   - Header JSON contains `{ "category": "...", "status": "pending" }`.  
2. **Move between folders** – atomic rename: pending → active, pending → paused, active ↔ paused, active → completed (or archived).  
3. **Agent check at each transition** – before moving a file to the next stage, verify that `categories/<cat>/agents/<stage>.md` exists and load it for execution of the corresponding agent instructions.

### 4. AI Agent Runner
- Parse Markdown agents; extract declared tools (e.g., `set_reminder`, `snooze_reminder`, `add_to_checklist`).  
- Execute tools via thin Node wrappers that read/write the task’s Markdown file or call OS utilities.  
- The runner is invoked when a file enters its target stage (`active` for start, `paused`/`archived` for pause/resume, `completed` for finish).

### 5. Definition & Purpose of **Category**
- A **category** = the type of work you repeat (e.g., *morning_routine*, *exercise_routine*).  
- It groups reusable metadata, persistent data (`data.json`), and a set of stage‑specific agents.  
- Categories are the only unit that defines which agents apply; task instances belong to a category’s folder.

### 6. Definition & Purpose of **Task Instance**
- A **task instance** = one concrete execution of a category (the file in `inbox/*`).  
- Contains: intent, checklist items, notes on what was achieved, problems encountered, remarks, and timestamps.  
- Serves as the complete historical record; it is never altered except by moving to another folder or updating its status.

### 7. CLI Interface
- **create** `<category>` – create pending instance file.  
- **list** – show pending instances with brief notes.  
- **start <id>**, **pause <id>**, **complete <id>**, **archive <id>** – move files and trigger the appropriate agent.  
- **config set** (optional) – modify user settings in `config.json`.  
All commands are thin wrappers over the File‑System Manager.

### 8. Logging & System‑Only Concerns
- **`audit.log`** – plain‑text, one JSON line per state transition: `{ "ts": "...", "file_path": "...", "stage": "...", "notes": "..." }`.  
- **`config.json`** – user preferences (default times, sounds).  
- No relational database; all data lives in the filesystem.  

### 9. Notes

- There does not *have* to be an agent for each stage. A missing agent means there is no AI action to run for that stage, and the file is simply moved.
- If there is an agent for the given stage, it should run when the file *enters* the stage; e.g. the `pending.md` agent runs when a file is moved into `inbox/pending/`.