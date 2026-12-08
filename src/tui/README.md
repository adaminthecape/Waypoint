# TUI Implementation

A Terminal User Interface (TUI) for the agent-pipeline built with [Ink](https://github.com/vadimdemedes/ink) and React.

## Project Structure

```
src/tui/
├── components/          # Presentational UI components
│   ├── ActionStatus.tsx # Spinner while busy, or an error message
│   ├── Frame.tsx       # Screen chrome: header, body, status bar, footer
│   ├── Header.tsx      # Centered app title
│   ├── ListView.tsx    # Selectable list with a windowed view
│   ├── MarkdownRows.tsx # Renders rows from markdownRows, styled by kind
│   ├── MessageList.tsx # Chat messages, bottom-aligned
│   ├── PromptInput.tsx # Input line with cursor (value comes from the screen)
│   ├── Spinner.tsx     # Braille spinner for blocking actions
│   ├── StatusBar.tsx   # Status items (workspace, pending count, model)
│   ├── TextField.tsx   # Labelled text input with cursor (value comes from the screen)
│   ├── Footer.tsx      # Footer with keyboard shortcuts
│   ├── Divider.tsx     # Full-width horizontal rule
│   └── index.ts        # Component exports
├── hooks/
│   ├── useAction.ts         # Runs one blocking action: busy, error, run()
│   ├── useAsync.ts          # Loads data, keeps previous data while reloading
│   ├── useBodyRows.ts       # Rows left for the body after the chrome
│   ├── useChat.ts           # Chat messages, pending state, send()
│   ├── useForm.ts           # Field values and focus for a form, submitted on Enter
│   ├── useListSelection.ts  # Up/down/Enter handling for a list
│   ├── useNavigation.ts     # Stack-based route history
│   ├── useSpeech.ts         # Voice dictation & read-aloud
│   └── useTerminalSize.ts   # Terminal columns/rows, updated on resize
├── screens/             # One component per route
│   ├── HomeScreen.tsx        # Menu: Categories, Settings, Quit
│   ├── CategoriesScreen.tsx  # All categories with instance counts; n: new category
│   ├── NewCategoryScreen.tsx # Form: name, title, and template (Markdown; Ctrl+S saves)
│   ├── CategoryScreen.tsx    # One category: details, instances, stage filter, and a Markdown preview of the selected instance (⇞⇟ scroll); n: new instance, t: template
│   ├── CategoryTemplateScreen.tsx # Edits the category template (Ctrl+S saves)
│   ├── NewInstanceScreen.tsx # Creates an instance, then replaces itself with it
│   ├── NewNoteScreen.tsx     # Typed Markdown becomes a new instance's Content (ctrl+s), then replaces itself with it
│   ├── AddContentScreen.tsx  # Appends typed Markdown to an instance's Content (ctrl+s), then goes back
│   ├── InstanceScreen.tsx    # One task instance: the instance file as Markdown, with "Add text" (a), "Chat" (c) and "Move" (m)
│   ├── TransitionScreen.tsx  # Stage picker for one instance
│   ├── ChatScreen.tsx        # Chat about one task instance
│   ├── SettingsScreen.tsx    # Workspace, add workspace, model, provider, thinking, voice, voice speed
│   ├── NewWorkspaceScreen.tsx # Form: name, path, description
│   ├── ProviderScreen.tsx    # Provider picker
│   ├── ModelScreen.tsx       # Model picker, from the provider's model list
│   └── index.ts              # Screen exports
├── App.tsx             # Router: renders the current route, global Esc
├── context.ts          # App context: service, navigate, replace, back, quit, status
├── form.ts             # Pure form reducer: typing, backspace, Enter, Tab, arrows
├── index.ts            # Entry point
├── status.ts           # Loads the status line from the service
├── types.ts            # Route, status, and chat types
└── utils.ts            # Pure helpers: list windowing, cycling, choice lists, row budgeting
```

## Components

### Header

Centered title.

```tsx
<Header title="agent-pipeline" />
```

### Frame

Screen chrome: header, divider, the body, divider, status bar, and footer. Screens pass their content as children.

```tsx
<Frame heading="Categories" shortcuts={{ '↑↓': 'move', '⏎': 'open', esc: 'back' }}>
	<ListView items={rows} selected={selected} />
</Frame>
```

### ListView

Selectable list. Shows only the rows around the selection, so long lists fit the body.

```tsx
<ListView items={items} selected={selected} emptyText="No categories yet." />
```

### StatusBar

Displays status items on one line, joined by `·` and truncated to the terminal width. `App` builds the items in `status.ts`.

```tsx
<StatusBar items={['demo', 'pending: 2', 'qwen-local:latest']} />
```

### Footer

Displays keyboard shortcuts on one line.

```tsx
<Footer shortcuts={{ '⏎': 'send', esc: 'back' }} />
```

### Divider

Full-width horizontal rule. It takes no props, since Ink's box layout stretches it to the terminal width.

```tsx
<Divider />
```

### MessageList

Renders the chat as rows (label, text lines, gap), bottom-aligned. `ChatScreen` builds the rows with `chatRows` and picks the visible window with `visibleRows`, so a long message is cut at the window edge rather than hidden. Keys: `↑`/`↓` scroll one row, `PgUp`/`PgDn` a page, `Home` to the top, `End` back to the latest. Sending a message returns to the latest. `ctrl+t` starts or stops dictation (`useSpeech` records from the microphone and replaces the draft with the transcript, without sending). `ctrl+y` reads the last agent reply aloud, or stops speech if it is already playing. `ctrl+k` cycles the thinking level (off, low, medium, high, max) for this chat only. It starts from the saved default and is not written to settings.

```tsx
<MessageList rows={shownRows} pending={chat.pending} />
```

### PromptInput

Presentational input line. The chat screen owns the draft text and handles the keys.

```tsx
<PromptInput value={draft} placeholder="Ask about this task…" />
```

## Navigation

`App` keeps a stack of routes in `useNavigation`. A route is a discriminated union on `name` (see `types.ts`): `home`, `categories`, `new-category`, `category`, `category-template`, `new-instance`, `new-note`, `instance`, `add-content`, `transition`, `chat`, `settings`, `new-workspace`, `provider`, and `model`. Screens get the navigation functions from `useAppContext()`:

- `navigate(route)` pushes a screen. `back()` pops one. `replace(route)` swaps the current screen, so Esc does not return to a finished action.
- Esc goes back one screen (`App`). On the home screen it quits.
- `App` keys the route's container by `routeKey(route)`, so each screen mounts fresh when its route changes.
- Enter on a list item calls `navigate` (for example, Categories → Category → Instance → Chat).

Key bindings added for parity:

- Categories: `n` creates a category.
- Category: `n` creates an instance, `f` cycles the stage filter. The right side previews the selected instance as formatted Markdown, with `⇞`/`⇟` to scroll it by a page.
- Instance: `c` opens chat, `m` opens the transition picker. The screen shows the instance file as formatted Markdown (the JSON header is hidden), with `↑↓⇞⇟` to scroll.
- Settings: Workspace cycles, Thinking cycles the default level (off, low, medium, high, max), Speech turns read-aloud and dictation on or off, Voice and Voice speed cycle through their options (shown only while Speech is on), Preview voice plays a sample phrase with the saved voice (press again to stop), and Add workspace, Model, and Provider open their screens.

## Hooks

- `useAsync(load, deps)` runs an async loader and returns `{ data, error, loading, reload }`. It keeps the previous data while reloading.
- `useAction()` runs one blocking action and returns `{ busy, error, run }`. `run` returns `{ result }`, or `undefined` if it failed or the screen unmounted first.
- `useForm(fields, onSubmit, enabled)` returns `{ values, focus }` for a form. Key handling is in the pure `reduceForm` (`form.ts`), so it can be tested without Ink.
- `useListSelection(count, onActivate?)` handles up/down and Enter, and returns the selected index.
- `useNavigation()` returns the current route, `navigate`, `replace`, `back`, and `canGoBack`.
- `useBodyRows(fixedRows)` returns how many rows the body can use after the fixed chrome.
- `useChat(service, { category, instanceId })` loads the saved history on mount and returns `send(text, onFailed?)` and `clear()`. `send` returns `false` for blank text, while the history is loading, or while a reply is pending. It calls `service.chatWithInstance`, which reads the saved history and saves each successful turn. On success it adds a `reasoning` row when the model reasoned (for example `reasoned ~120 tokens`, or `reasoned 120 tokens` when the provider reports the count), then a `tool` or `tool-error` row for each tool call, then the `agent` reply. The reasoning row is live only: the reasoning text is never shown or saved, and the count is not stored in chat history. A failed turn shows an `Error` message and calls `onFailed` with the text, so the screen can restore the draft. `clear()` deletes the saved history.
- `useTerminalSize()` returns `{ columns, rows }` and updates on terminal resize.

## Services

Screens call the real `PipelineService` through `useAppContext().service`. `loadStatus` reads the workspace, pending count, and model for the status bar. If no workspace is selected, the status bar and the Settings screen show the error.

Settings changes (workspace, provider, model, thinking, speech, voice, and voice speed) are written to the app settings file right away. The voice settings apply to the next read-aloud (`ctrl+y`), so no restart is needed. With speech off, `ctrl+t` and `ctrl+y` do nothing and their hints are hidden. The speech engines (`sherpa-onnx-node`, `decibri`) are imported only when speech is used, and the models load on first use and are dropped after 5 minutes without speech (`idleEngine` in `node/speech/utils/idle-engine.ts`). The Model screen lists models from the provider through `service.modelChoices()`. If that fails or returns nothing, the service falls back to its default models and the screen shows the reason. The Provider screen lists the saved integrations through `service.listProviders()`, plus the current value. The catalog and fallback logic live in `src/core/service/catalog.ts` and `pipeline-service.ts`.
Creating an instance and moving one between stages run agents and can be slow, so those screens show a spinner until the call returns. Pressing Esc while busy leaves the screen. The service call keeps running, and its result is discarded.

## Running

```bash
npm run tui
```

From Home, choose a screen with the arrow keys and Enter. Esc goes back, and Esc on Home quits (Ctrl+C also works). In a chat, type a message and press Enter. The chat history is saved per instance in `categories/<category>/chats/<id>.json`, including the tool calls each reply made, so it is still there after you leave the screen or restart the TUI. Ctrl+L clears it. The reply comes from the configured model, using the category's `agents/chat.md` if it exists, or a built-in prompt otherwise. Each turn includes the instance file. The built-in prompt can add, check, and uncheck checklist items, record problems and achievements in the instance's Timeline, and set or snooze reminders. Chat messages themselves are not written to the instance file. Each tool call the agent makes appears above its reply as a dim `→ name ✓ detail` line, or a red `✗` line when it failed. A failed turn is shown in red.

## Design Guidelines

- Components are presentational. State and keyboard handling belong in screens, `App`, or hooks.
- Let Ink's root layout handle width. Use `width="100%"` only where a box must fill its parent.
- Read terminal size through `useTerminalSize()`, not `useStdout()` (which returns `{ stdout, write }`).
- Keep the chat list within `rows`. `App` subtracts the fixed chrome and one spare row, so Ink does not redraw the whole screen.
- Text must always be wrapped in `<Text>` components (Ink requirement).
- Use Unicode box-drawing characters: `─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼`
- Avoid JSX expressions with HTML entities; use Unicode escapes instead (e.g., `{'\u003E'}` for `>`)

## JSX Configuration

The project uses `"jsx": "react-jsx"` in `tsconfig.json` to enable modern JSX without needing `React.createElement` calls.

## Next Steps

1. Stream agent responses
2. Cancel a chat reply in flight
