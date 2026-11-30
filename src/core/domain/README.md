# Domain Services

These classes provide the business logic and core functionality for the application, ensuring consistent and reliable handling of any domain-specific operations within the app.

- `AgentService` - Manages agents within categories
- `CategoryService` - Manages categories and their associated agents, ensuring proper organization and handling of category-specific operations.
- `InstanceService` - Manages instances within the application, providing functionality for creating, updating, and deleting instances as well as handling instance-specific logic.
- `ReminderService` - Manages reminders within the application, providing functionality for creating, updating, and deleting reminders as well as handling reminder-specific logic.

- `AppService` - The primary orchestration service for the app, containing all operations that can be done in the app, with most operations delegated to sub-classes such as `AgentService`, `CategoryService`, `InstanceService`, and `ReminderService`.