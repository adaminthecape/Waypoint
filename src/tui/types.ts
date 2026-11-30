// `tool` rows show a tool call the agent made. `tool-error` rows show one that failed.
// `reasoning` rows show how much the model reasoned before a reply. The reasoning text is not shown.
export type ChatRole = 'user' | 'agent' | 'error' | 'tool' | 'tool-error' | 'reasoning';

export interface ChatMessage {
	role: ChatRole;
	text: string;
}

export interface ChatContext {
	category: string;
	instanceId: string;
}

export type Route =
	| { name: 'home' }
	| { name: 'categories' }
	| { name: 'new-category' }
	| { name: 'category'; category: string }
	| { name: 'category-template'; category: string }
	| { name: 'new-instance'; category: string }
	| { name: 'new-note'; category: string }
	| { name: 'instance'; category: string; id: string }
	| { name: 'add-content'; category: string; id: string }
	| { name: 'transition'; category: string; id: string }
	| { name: 'chat'; category: string; id: string }
	| { name: 'settings' }
	| { name: 'new-workspace' }
	| { name: 'provider' }
	| { name: 'model' };

// Text for the status bar, plus an error to show on the home screen when loading failed.
export interface AppStatus {
	items: string[];
	error?: string;
}
