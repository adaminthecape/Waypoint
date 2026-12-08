const LEADING_JSON_BLOCK_RE = /^```json\r?\n([\s\S]*?)\r?\n```\s*/;

export interface SplitTaskDocument {
	metadataJson: string | null;
	body: string;
}

/**
 * Separates a leading ```json metadata block from the markdown document body
 * so views can display pure markdown while keeping raw metadata inspectable.
 */
export function splitTaskDocument(text: string): SplitTaskDocument {
	const match = LEADING_JSON_BLOCK_RE.exec(text);
	if (!match) {
		return { metadataJson: null, body: text };
	}
	return {
		metadataJson: match[1].trim(),
		body: text.slice(match[0].length),
	};
}
