import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import { Frame, ListView, MarkdownRows } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAsync } from '../hooks/useAsync.js';
import { useBodyRows } from '../hooks/useBodyRows.js';
import { useListSelection } from '../hooks/useListSelection.js';
import { useTerminalSize } from '../hooks/useTerminalSize.js';
import { cycleValue, HEADING_ROWS, markdownRows } from '../utils.js';
import { Stage, STAGES } from '../../core/pipeline/utils.js';

// Category title, description, frequency, filter, and stage counts, plus the gap after them.
const INFO_ROWS = 6;
// Horizontal space the body loses to the frame padding on both sides.
const FRAME_PADDING = 2;
// Share of the body width given to the instance list. The rest is the preview.
const LIST_SHARE = 0.45;
// Preview chrome: its left border, the padding after it, and one spare column so no row wraps.
const PREVIEW_CHROME = 3;
// The stage line above the preview text.
const PREVIEW_HEADER_ROWS = 1;

interface CategoryScreenProps {
	category: string;
}

export const CategoryScreen: React.FC<CategoryScreenProps> = ({ category }) => {
	const { service, navigate } = useAppContext();
	const { columns } = useTerminalSize();
	const [stageFilter, setStageFilter] = useState<Stage>();
	const { data, error, loading } = useAsync(async () => {
		const [categories, instances] = await Promise.all([
			service.listCategories(),
			service.listInstances({ category }),
		]);
		const info = categories.find((item) => item.name === category);
		if (!info) throw new Error(`Category "${category}" was not found.`);
		return { info, instances };
	}, [service, category]);

	const allInstances = data?.instances ?? [];
	const instances = stageFilter
		? allInstances.filter((instance) => instance.stage === stageFilter)
		: allInstances;
	const maxRows = useBodyRows(HEADING_ROWS + INFO_ROWS);
	const panelRows = useBodyRows(HEADING_ROWS);
	const selected = useListSelection(instances.length, (index) => {
		const instance = instances[index];
		if (instance) navigate({ name: 'instance', category, id: instance.id });
	});

	// Empty when no instance is selected, so the preview loads nothing.
	const selectedId = instances[selected]?.id ?? '';
	const preview = useAsync(
		() =>
			selectedId
				? service.getInstanceFile({ category, id: selectedId })
				: Promise.resolve(undefined),
		[service, category, selectedId],
	);

	const innerColumns = Math.max(0, columns - FRAME_PADDING);
	const listWidth = Math.floor(innerColumns * LIST_SHARE);
	const previewWidth = Math.max(1, innerColumns - listWidth - PREVIEW_CHROME);
	const previewRows = Math.max(0, panelRows - PREVIEW_HEADER_ROWS);
	const previewLines = preview.data ? markdownRows(preview.data.text, previewWidth) : [];
	const previewMax = Math.max(0, previewLines.length - previewRows);
	// Scroll is kept per instance, so a new selection starts at the top of its preview.
	const [scroll, setScroll] = useState({ id: '', top: 0 });
	const previewTop = scroll.id === selectedId ? Math.min(scroll.top, previewMax) : 0;

	useInput((input, key) => {
		if (input === 'n') navigate({ name: 'new-instance', category });
		else if (input === 'w') navigate({ name: 'new-note', category });
		else if (input === 't') navigate({ name: 'category-template', category });
		else if (input === 'f')
			setStageFilter((prev) => cycleValue<Stage | undefined>([undefined, ...STAGES], prev));
		else if (key.pageUp) setScroll({ id: selectedId, top: Math.max(0, previewTop - previewRows) });
		else if (key.pageDown)
			setScroll({ id: selectedId, top: Math.min(previewMax, previewTop + previewRows) });
	});

	return (
		<Frame
			heading={`Categories / ${category}`}
			shortcuts={{
				'↑↓': 'move',
				'⏎': 'open',
				'⇞⇟': 'scroll preview',
				n: 'new instance',
				w: 'write note',
				t: 'template',
				f: 'filter',
				esc: 'back',
			}}
		>
			{data ? (
				<Box flexDirection="row">
					<Box flexDirection="column" width={listWidth}>
						<Box flexDirection="column" marginBottom={1}>
							<Text bold wrap="truncate">
								{data.info.title}
							</Text>
							<Text wrap="truncate">{data.info.description?.trim() || 'No description.'}</Text>
							<Text wrap="truncate">{`Frequency: ${data.info.frequency ?? 'not set'}`}</Text>
							<Text wrap="truncate">{`Showing: ${stageFilter ?? 'all stages'}`}</Text>
							<Text wrap="truncate">
								{STAGES.map(
									(stage) => `${stage} ${allInstances.filter((i) => i.stage === stage).length}`,
								).join('  ·  ')}
							</Text>
						</Box>
						<ListView
							items={instances.map((instance) => ({
								key: instance.id,
								label: instance.title,
								detail: `${instance.id} · ${instance.stage}`,
							}))}
							selected={selected}
							maxRows={maxRows}
							emptyText="No instances in this category yet."
						/>
					</Box>
					<Box
						flexDirection="column"
						width={innerColumns - listWidth}
						height={panelRows}
						borderStyle="single"
						borderTop={false}
						borderBottom={false}
						borderRight={false}
						borderColor="gray"
						paddingLeft={1}
					>
						{preview.data ? (
							<>
								<Text wrap="truncate">{`Stage: ${preview.data.stage}`}</Text>
								<MarkdownRows rows={previewLines.slice(previewTop, previewTop + previewRows)} />
							</>
						) : preview.error ? (
							<Text color="red">{preview.error}</Text>
						) : (
							<Text dimColor>{selectedId ? 'Loading preview…' : ''}</Text>
						)}
					</Box>
				</Box>
			) : error ? (
				<Text color="red">{error}</Text>
			) : (
				<Text dimColor>{loading ? 'Loading category…' : ''}</Text>
			)}
		</Frame>
	);
};
