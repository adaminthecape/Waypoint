import { createContext, useContext } from 'react';
import type { PipelineService } from '../core/service/pipeline-service.js';
import type { SpeechEngine } from '../node/speech/index.js';
import type { AppStatus, Route } from './types.js';

export interface AppContextValue {
	service: PipelineService;
	speech: SpeechEngine;
	navigate: (route: Route) => void;
	replace: (route: Route) => void;
	back: () => void;
	quit: () => void;
	status: AppStatus;
	reloadStatus: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export const AppProvider = AppContext.Provider;

export function useAppContext(): AppContextValue {
	const value = useContext(AppContext);
	if (!value) {
		throw new Error('useAppContext must be used inside <App>.');
	}
	return value;
}
