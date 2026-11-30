import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { PipelineError, formatZodIssues } from '../utils/errors.js';
import type { ToolRegistry } from './tools/index.js';
import { FileSystemPath } from '../../types.js';

const FRONT_MATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

const agentFrontMatterSchema = z.object({
	name: z.string().min(1),
	description: z.string().min(1),
	tools: z.array(z.string()).default([]),
});
export type AgentFrontMatter = z.infer<typeof agentFrontMatterSchema>;

export interface StageAgent {
	name: string;
	description: string;
	tools: string[];
	systemPrompt: string;
}

type AgentRegexpMatch = {
	frontmatter: string;
	systemPrompt: string;
};

/**
 * Provides methods to convert text to/from `StageAgent`.
 */
export class AgentDocument {
	private static extractAgentParts(text: string): AgentRegexpMatch {
		const match = FRONT_MATTER_PATTERN.exec(text);
		if (!match) {
			throw new PipelineError(`Agent file must start with YAML front matter between --- lines.`);
		}
		return {
			frontmatter: match[1],
			systemPrompt: match[2],
		};
	}

	private static parseAgentData(match: AgentRegexpMatch, ref: FileSystemPath): StageAgent {
		const file = `${ref.category}/agents/${ref.name}.md`;
		const frontmatter = match.frontmatter;
		if (!frontmatter) {
			throw new PipelineError(`Agent file ${file} has empty YAML front matter.`);
		}
		let raw: unknown;
		try {
			raw = parseYaml(frontmatter);
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			throw new PipelineError(`Invalid YAML front matter in ${file}: ${message}`);
		}
		const parsed = agentFrontMatterSchema.safeParse(raw);
		if (!parsed.success) {
			throw new PipelineError(`Invalid front matter in ${file}: ${formatZodIssues(parsed.error)}`);
		}
		const systemPrompt = match.systemPrompt?.trim();
		if (!systemPrompt) {
			throw new PipelineError(`Agent "${parsed.data?.name || '<unknown>'}" has no system prompt.`);
		}
		return {
			name: parsed.data.name,
			description: parsed.data.description,
			tools: parsed.data.tools,
			systemPrompt,
		};
	}

	private static validateTools(tools: string[], registry: ToolRegistry, ref: FileSystemPath): void {
		const file = `${ref.category}/agents/${ref.name}.md`;
		for (const tool of tools) {
			if (!Object.hasOwn(registry, tool)) {
				throw new PipelineError(`${file} lists unknown tool "${tool}".`);
			}
		}
	}

	/**
	 * Converts a StageAgent object into its corresponding text representation, including YAML front matter and the system prompt.
	 */
	static toText(agent: StageAgent): string {
		const { name, description, tools, systemPrompt } = agent;
		return `---
name: ${name}
description: ${description}
tools: [${tools.join(', ')}]
---
${systemPrompt}`;
	}

	/**
	 * Parses an agent file: YAML front matter, then the system prompt as the body.
	 * 
	 * @throws {PipelineError} When the agent file is invalid, such as missing front matter, invalid YAML, unknown tools, or missing system prompt.
	 */
	static fromText(text: string, ref: FileSystemPath, registry: ToolRegistry): StageAgent {
		const match = this.extractAgentParts(text);
		const parsed = this.parseAgentData(match, ref);

		this.validateTools(parsed.tools, registry, ref);

		return parsed;
	}
}
