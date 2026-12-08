
import type { CategoryMetadata } from './core/file-api/CategoryFileApi.js';
import type { InstanceListing } from './core/pipeline/instances/types.js';

export interface WorkspaceDashboardData {
	categories: CategoryMetadata[];
	instances: InstanceListing[];
}

export interface CategoryOverviewData {
	metadata: CategoryMetadata | null;
	instances: InstanceListing[];
}

export type FileSystemOperation = 'file-read' | 'file-write' | 'file-update' | 'file-delete' | 'dir-create' | 'dir-open' | 'dir-delete' | 'dir-list' | 'dir-nearest';

export type KnownFileType = 'directory' | 'log' | 'json' | 'markdown' | 'agent';

export interface FileSystemPath {
	/** The root or global scope flag, if applicable. */
	scope: 'app-settings' | 'workspace' | 'category' | 'instance';
	/** The type of file or folder this path represents (e.g., 'settings', 'category', 'instance', 'reminder'). */
	type: KnownFileType;
	/** VARIABLE - The workspace this path belongs to, if applicable. */
	workspace?: string;
	/** VARIABLE - The category this path belongs to, if applicable. */
	category?: string;
	/** VARIABLE - The instance this path belongs to, if applicable. */
	instance?: string;
	/** VARIABLE - The stage this path belongs to, if applicable. */
	stage?: string;
	/** VARIABLE - The name of the item, agent, or entity this path belongs to, if applicable. */
	name?: string;
}

/**
 * Utility functions for CRUD on JSON files, plain Markdown files, and agent Markdown files.
 * 
 * During app composition, the DAL is injected into the AppDataManager, which is
 * then passed around to various utility classes (ReminderService, AgentService, etc.)
 */
export interface DataAccessLayer {
	// Path conversion utilities
	/** Converts a FileSystemPath to a relative path on disk. */
	keyToPath: (key: FileSystemPath) => Promise<string>;
	/** Converts a FileSystemPath to a file name suitable for storage on disk. */
	keyToFileName: (key: FileSystemPath) => string;

	// Settings and initialization utilities
	// /** Loads the app settings, to ensure workspace directories can be found. */
	// loadSettings(): Promise<void>;
	// /** Returns an instance of the DataAccessLayer implementation, ensuring that any necessary settings are loaded. */
	// getInstance(): Promise<DataAccessLayer>;

	// JSON file methods
	/** Reads a JSON file and parses it into an object. Returns null if the file does not exist. If a schema is provided, the parsed object is validated against it. */
	readJson(key: FileSystemPath): Promise<unknown | null>;
	/** Writes an object as JSON to a file, replacing any existing content. If a schema is provided, the value is validated against it before writing. */
	writeJson(key: FileSystemPath, value: unknown): Promise<void>;
	/** Updates a JSON file by merging the provided value with the existing content. If the file does not exist, it is created. */
	updateJson(key: FileSystemPath, value: unknown): Promise<void>;
	/** Deletes a JSON file, if it exists. */
	deleteJson(key: FileSystemPath): Promise<void>;

	// Text file methods
	/** Reads a plain Markdown file as text. Returns null if the file does not exist. */
	readText(key: FileSystemPath): Promise<string | null>;
	/** Writes a plain Markdown file, replacing any existing content. */
	writeText(key: FileSystemPath, content: string): Promise<void>;
	/** Updates a plain Markdown file by replacing its content. If the file does not exist, it is created. */
	updateText(key: FileSystemPath, content: string): Promise<void>;
	/** Appends content to the end of a plain text file, creating the file if it does not exist. */
	appendText(key: FileSystemPath, content: string): Promise<void>;
	/** Deletes a plain Markdown file, if it exists. */
	deleteText(key: FileSystemPath): Promise<void>;

	// Directory methods
	/** Creates a directory at the specified path. */
	createDirectory(path: FileSystemPath): Promise<void>;
	/** Opens a directory at the specified path and returns an interface for performing CRUD operations within it. */
	openDirectory(path: FileSystemPath): Promise<DataAccessLayer>;
	/** Deletes a directory at the specified path, if it exists. */
	deleteDirectory(path: FileSystemPath): Promise<void>;
	/** Checks if a directory exists at the specified path. Returns true if the directory exists, false otherwise. */
	checkDirectory(path: FileSystemPath): Promise<boolean>;
	/** Lists the contents of a directory at the specified path. Returns an array of file and directory names. */
	listDirectory(path: FileSystemPath): Promise<Array<{ name: string; isFile: boolean; isDirectory: boolean; }>>;
	/** Finds the nearest existing ancestor of the specified path. Returns an object indicating whether it exists, whether it is a directory, and the path of the nearest existing ancestor. */
	nearestExisting(path: string): Promise<{ exists: boolean; isDirectory: boolean; path: string; }>;
	/** Checks if the specified path is writable. Returns true if it is writable, false otherwise. */
	isWritable(path: string): Promise<boolean>;

	// Optional batch read methods for remote/cloud DALs
	/** Fetches all categories and instance summaries for a workspace in one request. */
	getWorkspaceDashboard?(workspaceId: string): Promise<WorkspaceDashboardData | null>;
	/** Fetches metadata and instance summaries for a single category in one request. */
	getCategoryOverview?(workspaceId: string, category: string): Promise<CategoryOverviewData | null>;
}

/**
 * Standard CRUD operations for storage. This may interface to a filesystem, but
 * could also apply to any other form of storage. Intended to be a thin layer
 * between the platform-specific storage logic, and the application logic.
 */
export interface FileTypeApi<T = string> {
	read(key: FileSystemPath): Promise<T | null>;
	write(key: FileSystemPath, value: T): Promise<void>;
	update(key: FileSystemPath, value: T): Promise<void>;
	delete(key: FileSystemPath): Promise<void>;
}
