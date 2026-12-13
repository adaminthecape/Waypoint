import { StageAgent } from "./core/llm/types.js";
import { Stage } from "./core/pipeline/utils.js";
import { FileSystemPath } from "./types.js";

/**
 * Types of files:
 * - `settings`: The app-level settings file.
 * - `<ws>`: The root folder of the workspace.
 * - `<ws>/audit.log`: The audit log file for the workspace.
 * - `<ws>/categories/<cat>/data.json`: The data file for the specified category.
 * - `<ws>/categories/<cat>/metadata.json`: The metadata file for the specified category.
 * - `<ws>/categories/<cat>/reminders.json`: The reminders file for the specified category.
 * - `<ws>/categories/<cat>/ai-queue.json`: The queue of pending and failed AI stage agent jobs for the specified category.
 * - `<ws>/categories/<cat>/ai-queue-history.json`: The completed AI stage agent jobs for the specified category.
 * - `<ws>/categories/<cat>/agents/<agent>.md`: The agent Markdown file for the specified agent within the category.
 * - `<ws>/categories/<cat>/inbox/<stage>/<item>.md`: The inbox item Markdown file for the specified stage within the category.
 */

class AppPathBuilder {
	static settings(): FileSystemPath {
		return {
			scope: 'app-settings',
			name: 'settings',
			type: 'json'
		};
	}
}

class WorkspacePathBuilder {
	static categories(workspace: string): FileSystemPath {
		return {
			scope: 'workspace',
			workspace,
			name: 'categories',
			type: 'directory'
		};
	}

	static audit(workspace: string): FileSystemPath {
		return {
			scope: 'workspace',
			workspace,
			name: 'audit',
			type: 'log'
		};
	}

	static sparks(workspace: string): FileSystemPath {
		return {
			scope: 'workspace',
			workspace,
			name: 'sparks',
			type: 'json'
		};
	}

	static dailyBuckets(workspace: string): FileSystemPath {
		return {
			scope: 'workspace',
			workspace,
			name: 'daily-buckets',
			type: 'json'
		};
	}
}

class CategoryPathBuilder {
	static rootDir(workspace: string, category: string): FileSystemPath {
		return {
			scope: 'category',
			workspace,
			category,
			name: category,
			type: 'directory'
		};
	}
	static agentsDir(workspace: string, category: string): FileSystemPath {
		return {
			scope: 'category',
			workspace,
			category,
			name: 'agents',
			type: 'directory'
		};
	}
	static chatsDir(workspace: string, category: string): FileSystemPath {
		return {
			scope: 'category',
			workspace,
			category,
			name: 'chats',
			type: 'directory'
		};
	}
	static inboxDir(workspace: string, category: string): FileSystemPath {
		return {
			scope: 'category',
			workspace,
			category,
			name: 'inbox',
			type: 'directory'
		};
	}
	static data(workspace: string, category: string): FileSystemPath {
		return {
			scope: 'category',
			workspace,
			category,
			name: 'data',
			type: 'json'
		};
	}
	static metadata(workspace: string, category: string): FileSystemPath {
		return {
			scope: 'category',
			workspace,
			category,
			name: 'metadata',
			type: 'json'
		};
	}
	static reminders(workspace: string, category: string): FileSystemPath {
		return {
			scope: 'category',
			workspace,
			category,
			name: 'reminders',
			type: 'json'
		};
	}
	static aiQueue(workspace: string, category: string): FileSystemPath {
		return {
			scope: 'category',
			workspace,
			category,
			name: 'ai-queue',
			type: 'json'
		};
	}
	static aiQueueHistory(workspace: string, category: string): FileSystemPath {
		return {
			scope: 'category',
			workspace,
			category,
			name: 'ai-queue-history',
			type: 'json'
		};
	}
	static template(workspace: string, category: string): FileSystemPath {
		return {
			scope: 'category',
			workspace,
			category,
			name: 'template',
			type: 'markdown'
		};
	}
	static agent(workspace: string, category: string, agentName: StageAgent['name']): FileSystemPath {
		return {
			scope: 'category',
			workspace,
			category,
			name: agentName,
			type: 'agent'
		};
	}
}

class InstancePathBuilder {
	static stageDir(workspace: string, category: string, stage: Stage): FileSystemPath {
		return {
			scope: 'instance',
			workspace,
			category,
			stage,
			name: stage,
			type: 'directory'
		};
	}
	static chat(workspace: string, category: string, instance: string): FileSystemPath {
		return {
			scope: 'instance',
			workspace,
			category,
			instance,
			name: 'chat',
			type: 'json'
		};
	}
	static document(workspace: string, category: string, stage: Stage, instance: string): FileSystemPath {
		return {
			scope: 'instance',
			workspace,
			category,
			instance,
			stage,
			type: 'json'
		};
	}
}

export class PathBuilder {
	static app = AppPathBuilder;
	static workspace = WorkspacePathBuilder;
	static category = CategoryPathBuilder;
	static instance = InstancePathBuilder;
}

interface PlatformPaths {
	systemPath(): string;
}

(async () => {
	// example usage of the PathBuilder
	const settingsPath = PathBuilder.app.settings();
	const auditPath = PathBuilder.workspace.audit('my-workspace');
	const categoryDataPath = PathBuilder.category.data('my-workspace', 'my-category');
	const instanceChatPath = PathBuilder.instance.chat('my-workspace', 'my-category', 'my-instance');

	// example of resolving a path to a string representation
	const resolvePath = (path: FileSystemPath) => {
		// if scope is 'app-settings', get the system path

		// if scope is 'workspace', get the workspace-specific path from app settings
		// if scope is 'category', get the workspace then append the category
		// if scope is 'instance', get the workspace, append the category, then resolve the instance path based on the document type (chats = '/chats/<instance>.json', documents = '/inbox/<stage>/<instance>.json')
	};
})();