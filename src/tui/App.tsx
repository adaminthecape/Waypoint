import React from 'react';
import { Box, useApp, useInput } from 'ink';
import type { PipelineService } from '../core/service/pipeline-service.js';
import type { SpeechEngine } from '../node/speech/index.js';
import { AppProvider, type AppContextValue } from './context.js';
import { useAsync } from './hooks/useAsync.js';
import { useNavigation } from './hooks/useNavigation.js';
import { useTerminalSize } from './hooks/useTerminalSize.js';
import {
	CategoriesScreen,
	CategoryScreen,
	CategoryTemplateScreen,
	ChatScreen,
	HomeScreen,
	InstanceScreen,
	ModelScreen,
	NewCategoryScreen,
	NewInstanceScreen,
	NewNoteScreen,
	AddContentScreen,
	NewWorkspaceScreen,
	ProviderScreen,
	SettingsScreen,
	TransitionScreen,
} from './screens/index.js';
import { loadStatus } from './status.js';
import type { Route } from './types.js';
import { routeKey, SPARE_ROWS } from './utils.js';

interface AppProps {
	service: PipelineService;
	speech: SpeechEngine;
}

function renderRoute(route: Route): React.ReactNode {
	switch (route.name) {
		case 'home':
			return <HomeScreen />;
		case 'categories':
			return <CategoriesScreen />;
		case 'new-category':
			return <NewCategoryScreen />;
		case 'category':
			return <CategoryScreen category={route.category} />;
		case 'category-template':
			return <CategoryTemplateScreen category={route.category} />;
		case 'new-instance':
			return <NewInstanceScreen category={route.category} />;
		case 'new-note':
			return <NewNoteScreen category={route.category} />;
		case 'instance':
			return <InstanceScreen category={route.category} id={route.id} />;
		case 'add-content':
			return <AddContentScreen category={route.category} id={route.id} />;
		case 'transition':
			return <TransitionScreen category={route.category} id={route.id} />;
		case 'chat':
			return <ChatScreen category={route.category} id={route.id} />;
		case 'settings':
			return <SettingsScreen />;
		case 'new-workspace':
			return <NewWorkspaceScreen />;
		case 'provider':
			return <ProviderScreen />;
		case 'model':
			return <ModelScreen />;
	}
}

export const App: React.FC<AppProps> = ({ service, speech }) => {
	const { exit } = useApp();
	const { rows } = useTerminalSize();
	const { route, navigate, replace, back, canGoBack } = useNavigation();
	const status = useAsync(() => loadStatus(service), [service, routeKey(route)]);

	// Esc goes back one screen, and quits from the home screen.
	useInput((_input, key) => {
		if (!key.escape) return;
		if (canGoBack) back();
		else exit();
	});

	const value: AppContextValue = {
		service,
		speech,
		navigate,
		replace,
		back,
		quit: exit,
		status: status.data ?? { items: [] },
		reloadStatus: status.reload,
	};

	return (
		<AppProvider value={value}>
			<Box width="100%" flexDirection="column" height={rows - SPARE_ROWS}>
				<Box key={routeKey(route)} flexDirection="column" flexGrow={1}>
					{renderRoute(route)}
				</Box>
			</Box>
		</AppProvider>
	);
};
