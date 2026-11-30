import z from "zod";
import { PipelineError } from "../utils/errors.js";
import { TOOL_REGISTRY, ToolRegistry } from "../llm/tools/index.js";
import { FileTypeApi, DataAccessLayer, FileSystemPath } from "../../types.js";
import { AgentDocument, StageAgent } from "../llm/agent-document.js";

export class JsonFileApi<T> implements FileTypeApi<T> {
	private fs: DataAccessLayer;
	private schema: z.ZodTypeAny;

	constructor(fileSystem: DataAccessLayer, schema: z.ZodTypeAny) {
		this.fs = fileSystem;
		this.schema = schema;
	}

	private validateSchema(value: unknown): T {
		if (this.schema) {
			const result = this.schema.safeParse(value);
			if (!result.success) {
				throw new PipelineError(`Schema validation failed: ${result.error.message}`, 'invalid');
			}
			return result.data as T;
		}
		return value as T;
	}

	async read(key: FileSystemPath): Promise<T | null> {
		const result = await this.fs.readJson(key);
		if (result) {
			return this.validateSchema(result);
		}
		return null;
	}

	async write(key: FileSystemPath, value: T): Promise<void> {
		const validated = this.validateSchema(value);
		await this.fs.writeJson(key, validated);
	}

	async update(key: FileSystemPath, value: T): Promise<void> {
		const existing = await this.fs.readJson(key);
		const validated = this.validateSchema(value);
		if (existing) {
			const updated = { ...existing, ...validated };
			await this.fs.writeJson(key, updated);
		} else {
			await this.fs.writeJson(key, validated);
		}
	}

	async delete(key: FileSystemPath): Promise<void> {
		if (typeof this.fs.deleteJson === 'function') {
			await this.fs.deleteJson(key);
		}
	}
}

export class MarkdownFileApi implements FileTypeApi<string> {
	private fs: DataAccessLayer;

	constructor(fileSystem: DataAccessLayer) {
		this.fs = fileSystem;
	}

	/** Reads a Markdown file as text. Returns null if the file does not exist. */
	async read(key: FileSystemPath): Promise<string | null> {
		const result = await this.fs.readText(key);
		return result ?? null;
	}

	/** Writes a Markdown file, replacing any existing content. */
	async write(key: FileSystemPath, content: string): Promise<void> {
		await this.fs.writeText(key, content);
	}

	/** Deletes a Markdown file, if it exists. */
	async delete(key: FileSystemPath): Promise<void> {
		if (typeof this.fs.deleteText === 'function') {
			await this.fs.deleteText(key);
		}
	}

	/** Updates a Markdown file by replacing its content. If the file does not exist, it is created. */
	async update(key: FileSystemPath, content: string): Promise<void> {
		await this.fs.updateText(key, content);
	}
}

export class AgentFileApi implements FileTypeApi<StageAgent> {
	private fs: DataAccessLayer;
	private registry: ToolRegistry;

	constructor(fileSystem: DataAccessLayer, registry: ToolRegistry = TOOL_REGISTRY) {
		this.fs = fileSystem;
		this.registry = registry;
	}

	/** Reads an agent Markdown file as text. Returns null if the file does not exist. */
	async read(key: FileSystemPath): Promise<StageAgent | null> {
		const result = await this.fs.readText(key);
		if (!result) {
			return null;
		}
		return AgentDocument.fromText(result, key, this.registry);
	}

	/** Writes an agent Markdown file, replacing any existing content. */
	async write(key: FileSystemPath, content: StageAgent): Promise<void> {
		const markdown = AgentDocument.toText(content);
		await this.fs.writeText(key, markdown);
	}

	/** Updates an agent Markdown file by replacing its content. If the file does not exist, it is created. */
	async update(key: FileSystemPath, content: StageAgent): Promise<void> {
		const markdown = AgentDocument.toText(content);
		await this.fs.updateText(key, markdown);
	}

	/** Deletes an agent Markdown file, if it exists. */
	async delete(key: FileSystemPath): Promise<void> {
		if (typeof this.fs.deleteText === 'function') {
			await this.fs.deleteText(key);
		}
	}
}
