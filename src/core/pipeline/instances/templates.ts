import { appendLinesToSection, type InstanceMeta, promoteSectionHeadings } from './document-helpers.js';

/**
 * Sections every new instance starts with. Other sections, such as Checklist or Remarks, are created
 * the first time something writes to them. A category template that already defines one keeps its own copy.
 */
const DEFAULT_SECTIONS = ['Content'];

export function renderInstanceTemplate(meta: InstanceMeta, title: string, template: string): string {
	const categoryBody = template.trimEnd();
	const templateSections = new Set([...categoryBody.matchAll(/^## (.+?)\s*$/gm)].map((m) => m[1]));
	return [
		'```json',
		JSON.stringify(meta),
		'```',
		'',
		`# ${title}`,
		'',
		...(categoryBody ? [categoryBody, ''] : []),
		...DEFAULT_SECTIONS.filter((heading) => !templateSections.has(heading)).flatMap((heading) => [
			`## ${heading}`,
			'',
		]),
		'## Timeline',
		`- ${meta.created_at} created (${meta.status})`,
		'',
	].join('\n');
}

/** The instance document with `body` under `## Content`. */
export function renderNoteBody(meta: InstanceMeta, title: string, template: string, body: string): string {
	return appendLinesToSection(
		renderInstanceTemplate(meta, title, template),
		'Content',
		['', ...promoteSectionHeadings(body)],
	);
}
