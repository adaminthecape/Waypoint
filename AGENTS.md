# AGENTS.md

This file serves as the primary reference for AI agents operating within the `agent-pipeline` application, providing guidelines, best practices, and structural conventions to ensure consistent and effective interaction with the app's workspace and file management system.

## App Purpose

The `agent-pipeline` app is intended to be a simple data manipulation layer and AI agent runner, which interacts with a designated local folder ("workspace") to manage files and execute agent tasks in a structured manner.

The core basis of the app is to interface with the file structure, so the file structure is rigidly defined and must adhere to a specific layout to ensure proper operation of the workspace and agent tasks.

There are app-level settings that live within the root directory and are not tied to a workspace.

Each workspace has a dedicated file structure. The file structure makes accommodations for:
- Workspace-level config
- Workspace-level audit logs
- Workspace-level categories
- Category-level config, data, and metadata
- Category-level tasks ("task instances")
- Task-instance-level lifecycle (pending, active, paused, completed, archived)
- Task-instance-level AI chat agent definition
- Task-instance-level AI chat history
- Per-lifecycle-step AI agents

It is important to note that the app-level settings are global and affect all workspaces, whereas workspace-level configurations and structures are isolated to their respective workspaces. This separation ensures that changes in one workspace do not inadvertently impact others and that the app maintains a clear hierarchy of configuration and operational scope.

## Data Access Pattern

Core logic (`src/core/`) must never touch the file system, paths, or platform APIs directly. Storage is reached only through a domain API that can be swapped for another backend later (for example SQLite on Android). The domain API for any given module should present a human-readable API, with a swappable data access layer, that presents the easiest possible interface for the core logic to interact with, and accepts/returns data in a structured, validated, and domain-specific format rather than raw file contents or paths.

- `src/core/files/workspace.ts` follows a two-layer split:
  - A private helper class (`WorkspaceFilesystemUtils`) owns file names, paths, JSON serialization, escape checks, and calls to the injected `FileSystem` port. Nothing outside this file calls the port.
  - The public class (`WorkspaceUtils`) exposes domain verbs such as `readCategoryData`, `writeInstance`, `readChat`, `writeAgent`, and `appendAuditEntry`. It takes and returns domain values (parsed documents, ids, stages), never paths or file names.
- Callers ask what to do in a workspace, not how it is stored. A new storage method should be a new domain verb, not a path argument.
- Core owns document shapes and validation (zod). The data layer stores and returns documents as given.
- Platform-specific code lives in `src/node/` (Node adapters) and entry points. Core receives it through injected ports defined in `src/core/ports.ts`.
- `scripts/check-core-boundary.mjs` (run by `npm run typecheck`) enforces that core does not import `node:*`, `dotenv`, or use `process`, `import.meta`, `Buffer`.

## UI Direction

Due to the rigid file structure and the simple nature of the app, it is crucial to maintain separation of app, workspace, category, and task-instance. Each level has its own scope, responsibilities, and lifecycle, and mixing configurations or data across these boundaries can lead to unintended consequences and operational inconsistencies.

### Basic UI Concerns

The essential concerns for any UI development are:

- Composable layouts
- Atomic, reusable components
- Consistent, reusable state management
- Dedicated wrappers around all external dependencies and APIs
- Dedicated error handling and logging mechanisms
- Dedicated (preferably class-based) handlers for any module-level logic
- Clear separation of concerns between app-level, workspace-level, category-level, and task-instance-level logic and data
- Clear documentation at every relevant level of the app file structure
- Consistent naming for files, directories, components, and props to enhance readability and maintainability

### Advanced UI Concerns

- State management must be kept in dedicated files/modules, so that it is very clear that they are managing *state* and not *UI logic*. There must be dumb components which are purely presentational and do not contain any state management logic themselves, and higher-order components that handle the orchestration of state and pass it down to the presentational components as props.
- All style concerns must be defined as centrally as possible, with components implementing the app-level styling consistently. App-level styling must be configurable through a theme editor. It must apply to all components, taking care to ensure that dumb components do not access app state directly.
- Components must be designed to be easily testable in isolation, with clear boundaries between their internal logic, state management, and external dependencies. This ensures that each component can be reliably verified and maintained independently of the rest of the application.
- Any side effects, such as API calls or interactions with external services, must be encapsulated within dedicated modules or hooks, ensuring that components remain pure and predictable.
- All components and modules must adhere to a clear and consistent interface, with well-defined input and output contracts, to facilitate maintainability, scalability, and ease of integration within the larger application architecture.
- Any shared utilities, constants, or helper functions must be centralized and documented, ensuring that they are easily discoverable and consistently used across the application to avoid duplication and inconsistencies.
- Performance considerations must be taken into account at both the component and application levels, with careful attention to rendering efficiency, memoization of expensive computations, and avoidance of unnecessary re-renders to maintain a responsive and performant user interface.
- Security must be taken into account at both the component and application levels, with careful handling of sensitive data, proper validation and sanitization of user inputs, and adherence to best practices for secure coding to protect the application and its users from potential vulnerabilities.
