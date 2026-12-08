import { library } from '@fortawesome/fontawesome-svg-core';
import {
	faArrowDown,
	faArrowLeft,
	faArrowUp,
	faArrowUpRightFromSquare,
	faBars,
	faBoltLightning,
	faCheck,
	faChevronDown,
	faChevronRight,
	faCloud,
	faCog,
	faFileLines,
	faFloppyDisk,
	faFolder,
	faFolderOpen,
	faLayerGroup,
	faListCheck,
	faMagnifyingGlass,
	faMicrophone,
	faPalette,
	faPaperPlane,
	faPen,
	faPlay,
	faPlug,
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
	faCloud,
	faCog,
	faFileLines,
	faFloppyDisk,
	faFolder,
	faFolderOpen,
	faLayerGroup,
	faListCheck,
	faMagnifyingGlass,
	faMicrophone,
	faPalette,
	faPaperPlane,
	faPen,
	faPlay,
	faPlug,
	faPlus,
	faRotateLeft,
	faStop,
	faTrash,
	faWifi,
	faBoltLightning,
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
	| 'cloud'
	| 'cog'
	| 'edit'
	| 'external-link'
	| 'file'
	| 'folder'
	| 'folder-open'
	| 'category'
	| 'task'
	| 'mic'
	| 'palette'
	| 'play'
	| 'plug'
	| 'plus'
	| 'reset'
	| 'save'
	| 'search'
	| 'send'
	| 'stop'
	| 'trash'
	| 'wifi'
	| 'assistant'
	| 'close';

const ICON_MAP: Record<AppIconName, [string, string]> = {
	'arrow-down': ['fas', 'arrow-down'],
	'arrow-left': ['fas', 'arrow-left'],
	'arrow-up': ['fas', 'arrow-up'],
	bars: ['fas', 'bars'],
	check: ['fas', 'check'],
	'chevron-down': ['fas', 'chevron-down'],
	'chevron-right': ['fas', 'chevron-right'],
	cloud: ['fas', 'cloud'],
	cog: ['fas', 'cog'],
	edit: ['fas', 'pen'],
	'external-link': ['fas', 'arrow-up-right-from-square'],
	file: ['fas', 'file-lines'],
	folder: ['fas', 'folder'],
	'folder-open': ['fas', 'folder-open'],
	category: ['fas', 'layer-group'],
	task: ['fas', 'list-check'],
	mic: ['fas', 'microphone'],
	palette: ['fas', 'palette'],
	play: ['fas', 'play'],
	plug: ['fas', 'plug'],
	plus: ['fas', 'plus'],
	reset: ['fas', 'rotate-left'],
	save: ['fas', 'floppy-disk'],
	search: ['fas', 'magnifying-glass'],
	send: ['fas', 'paper-plane'],
	stop: ['fas', 'stop'],
	trash: ['fas', 'trash'],
	wifi: ['fas', 'wifi'],
	assistant: ['fas', 'bolt-lightning'],
	close: ['fas', 'xmark'],
};

/** Resolves a semantic app icon name to its Font Awesome tuple. */
export function resolveIcon(name: AppIconName): [string, string] {
	return ICON_MAP[name];
}
