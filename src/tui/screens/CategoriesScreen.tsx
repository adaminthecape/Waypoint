import React from 'react';
import { Text, useInput } from 'ink';
import { Frame, ListView } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAsync } from '../hooks/useAsync.js';
import { useBodyRows } from '../hooks/useBodyRows.js';
import { useListSelection } from '../hooks/useListSelection.js';
import { HEADING_ROWS } from '../utils.js';

interface CategoryRow {
	name: string;
	title: string;
	count: number;
}

export const CategoriesScreen: React.FC = () => {
	const { service, navigate } = useAppContext();
	const { data, error, loading } = useAsync(async (): Promise<CategoryRow[]> => {
		const [categories, instances] = await Promise.all([
			service.listCategories(),
			service.listInstances(),
		]);
		return categories.map((category) => ({
			name: category.name ?? '<unknown>',
			title: category.title,
			count: instances.filter((instance) => instance.category === category.name).length,
		}));
	}, [service]);

	const rows = data ?? [];
	const maxRows = useBodyRows(HEADING_ROWS);
	const selected = useListSelection(rows.length, (index) => {
		const row = rows[index];
		if (row) navigate({ name: 'category', category: row.name });
	});

	useInput((input) => {
		if (input === 'n') navigate({ name: 'new-category' });
	});

	return (
		<Frame heading="Categories" shortcuts={{ '↑↓': 'move', '⏎': 'open', n: 'new', esc: 'back' }}>
			{error ? (
				<Text color="red">{error}</Text>
			) : loading && !data ? (
				<Text dimColor>Loading categories…</Text>
			) : (
				<ListView
					items={rows.map((row) => ({
						key: row.name,
						label: row.title,
						detail: `${row.name} · ${row.count} ${row.count === 1 ? 'instance' : 'instances'}`,
					}))}
					selected={selected}
					maxRows={maxRows}
					emptyText="No categories yet. Create one with the CLI."
				/>
			)}
		</Frame>
	);
};
