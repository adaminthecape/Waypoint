import { library } from '@fortawesome/fontawesome-svg-core';
import {
	faArrowDown,
	faArrowLeft,
	faArrowUp,
	faArrowUpRightFromSquare,
	faBars,
	faCheck,
	faChevronDown,
	faChevronRight,
	faCog,
	faFloppyDisk,
	faFolder,
	faFolderOpen,
	faLayerGroup,
	faListCheck,
	faPalette,
	faPaperPlane,
	faPen,
	faPlay,
	faPlus,
	faRotateLeft,
	faStop,
	faTrash,
	faWifi,
	faXmark,
} from '@fortawesome/free-solid-svg-icons';

/**
 * Registers all Font Awesome icons used across the application in a single place.
 */
library.add(
	faArrowDown,
	faArrowLeft,
	faArrowUp,
	faArrowUpRightFromSquare,
	faBars,
	faCheck,
	faChevronDown,
	faChevronRight,
	faCog,
	faFloppyDisk,
	faFolder,
	faFolderOpen,
	faLayerGroup,
	faListCheck,
	faPalette,
	faPaperPlane,
	faPen,
	faPlay,
	faPlus,
	faRotateLeft,
	faStop,
	faTrash,
	faWifi,
	faXmark,
);

export type AppIconName =
	| 'arrow-down'
	| 'arrow-left'
	| 'arrow-up'
	| 'bars'
	| 'check'
	| 'chevron-down'
	| 'chevron-right'
	| 'cog'
	| 'edit'
	| 'external-link'
	| 'folder'
	| 'folder-open'
	| 'category'
	| 'task'
	| 'palette'
	| 'play'
	| 'plus'
	| 'reset'
	| 'save'
	| 'send'
	| 'stop'
	| 'trash'
	| 'wifi'
	| 'close';

const ICON_MAP: Record<AppIconName, [string, string]> = {
	'arrow-down': ['fas', 'arrow-down'],
	'arrow-left': ['fas', 'arrow-left'],
	'arrow-up': ['fas', 'arrow-up'],
	bars: ['fas', 'bars'],
	check: ['fas', 'check'],
	'chevron-down': ['fas', 'chevron-down'],
	'chevron-right': ['fas', 'chevron-right'],
	cog: ['fas', 'cog'],
	edit: ['fas', 'pen'],
	'external-link': ['fas', 'arrow-up-right-from-square'],
	folder: ['fas', 'folder'],
	'folder-open': ['fas', 'folder-open'],
	category: ['fas', 'layer-group'],
	task: ['fas', 'list-check'],
	palette: ['fas', 'palette'],
	play: ['fas', 'play'],
	plus: ['fas', 'plus'],
	reset: ['fas', 'rotate-left'],
	save: ['fas', 'floppy-disk'],
	send: ['fas', 'paper-plane'],
	stop: ['fas', 'stop'],
	trash: ['fas', 'trash'],
	wifi: ['fas', 'wifi'],
	close: ['fas', 'xmark'],
};

/** Resolves a semantic app icon name to its Font Awesome tuple. */
export function resolveIcon(name: AppIconName): [string, string] {
	return ICON_MAP[name];
}
