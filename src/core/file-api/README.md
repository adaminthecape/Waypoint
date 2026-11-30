# File APIs

These classes are intended to allow working with files, regardless of platform.

They provide a unified interface for performing CRUD operations on various types of files, such as JSON, Markdown, and agent-specific files, as well as managing directories. This abstraction ensures that file operations can be performed consistently across different environments, without needing to worry about platform-specific details.

The primary classes include specialized APIs for handling application-level, workspace-level, category-level, and instance-level files, each leveraging the underlying file type APIs to perform the necessary operations. By using these classes, developers can interact with the file system in a structured and predictable manner, promoting maintainability and reducing the likelihood of platform-specific bugs.

## Overview

These classes provide a direct interface to the underlying file system, ensuring that all required file operations are provided for and executed consistently, abstracting away platform-specific differences and complexities.

- `AppFileApi` - Provides an interface for performing CRUD operations on application-level files, leveraging the underlying file type APIs for JSON, Markdown, and agent-specific files.
- `WorkspaceFileApi` - Provides an interface for managing workspace-level files, ensuring consistent handling of files within a specific workspace context.
- `CategoryFileApi` - Provides an interface for managing category-level files, allowing structured access to files associated with a particular category.
- `InstanceFileApi` - Provides an interface for managing instance-level files, facilitating CRUD operations on files tied to specific instances within the application.
- `FileTypeApis` - A collection of specialized APIs for handling different file types, including JSON, Markdown, and agent-specific files, which are utilized by the higher-level file APIs to perform the necessary operations consistently across various environments.

These classes are used by higher-level services: e.g. the `CategoryService` relies on the `CategoryFileApi` for its file operations.