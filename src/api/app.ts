import { createHash, timingSafeEqual } from 'node:crypto';
import express, { type ErrorRequestHandler, type RequestHandler } from 'express';
import { z } from 'zod';
import type { PipelineService } from '../core/service/pipeline-service.js';
import { PipelineError, formatZodIssues, type ErrorKind } from '../core/utils/errors.js';

const categoryBody = z.object({
	name: z.string(),
	title: z.string(),
	template: z.string().optional(),
});
const templateBody = z.object({ template: z.string() });
const instanceBody = z.object({ category: z.string() });
const transitionBody = z.object({ target: z.string().min(1), category: z.string().optional() });
const noteBody = z.object({ text: z.string(), category: z.string().optional() });
const listQuery = z.object({ category: z.string().optional(), stage: z.string().optional() });
const fileQuery = z.object({ category: z.string() });
const workspaceBody = z.object({
	name: z.string(),
	path: z.string(),
	description: z.string().optional(),
});
const selectBody = z.object({ name: z.string() });
const providerBody = z.object({ name: z.string() });
const modelBody = z.object({ model: z.string() });

function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
	const result = schema.safeParse(input);
	if (!result.success) {
		throw new PipelineError(`Invalid request: ${formatZodIssues(result.error)}`, 'invalid');
	}
	return result.data;
}

/** HTTP status for each error kind. Unexpected errors (not PipelineError) are 500. */
const HTTP_STATUS: Record<ErrorKind, number> = {
	invalid: 400,
	not_found: 404,
	conflict: 409,
	failed: 422,
};

const handleError: ErrorRequestHandler = (err, _req, res, _next) => {
	if (err instanceof PipelineError) {
		res.status(HTTP_STATUS[err.kind]).json({ error: err.message });
		return;
	}
	if (
		typeof err === 'object' &&
		err !== null &&
		'type' in err &&
		err.type === 'entity.parse.failed'
	) {
		res.status(400).json({ error: 'Request body is not valid JSON.' });
		return;
	}
	console.error(err);
	res.status(500).json({ error: 'Internal server error.' });
};

/** Rejects any /api request whose bearer token does not match. Runs before body parsing. */
function requireToken(token: string): RequestHandler {
	const expected = createHash('sha256').update(token).digest();
	return (req, res, next) => {
		const header = req.get('authorization') ?? '';
		const presented = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
		const actual = createHash('sha256').update(presented).digest();
		if (timingSafeEqual(actual, expected)) {
			next();
			return;
		}
		res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Unauthorized' });
	};
}

export interface ApiOptions {
	/** Bearer token every /api request must present. */
	token: string;
}

/** HTTP adapter over the pipeline service. It parses requests and serialises results, nothing more. */
export function createApiApp(service: PipelineService, options: ApiOptions): express.Express {
	const app = express();
	app.use('/api', requireToken(options.token));
	app.use(express.json());

	app.get('/api/instances', async (req, res) => {
		res.json(await service.listInstances(parse(listQuery, req.query)));
	});

	app.post('/api/instances', async (req, res) => {
		const body = parse(instanceBody, req.body);
		res.status(201).json(await service.createInstance(body.category));
	});

	app.post('/api/instances/:id/transition', async (req, res) => {
		const body = parse(transitionBody, req.body);
		const result = await service.transitionInstance(req.params.id, body.target, {
			category: body.category,
		});
		res.json(result);
	});

	app.get('/api/instances/:id/file', async (req, res) => {
		const query = parse(fileQuery, req.query);
		res.json(await service.getInstanceFile({ category: query.category, id: req.params.id }));
	});

	app.post('/api/instances/:id/notes', async (req, res) => {
		const body = parse(noteBody, req.body);
		res.status(201).json(
			await service.addInstanceNote({
				category: body.category,
				id: req.params.id,
				text: body.text,
			}),
		);
	});

	app.put('/api/instances/:id/notes/:noteId', async (req, res) => {
		const body = parse(noteBody, req.body);
		const noteId = Number(req.params.noteId);
		if (!Number.isInteger(noteId) || noteId < 1) {
			throw new PipelineError(`Invalid note id "${req.params.noteId}".`, 'invalid');
		}
		res.json(
			await service.updateInstanceNote({
				category: body.category,
				id: req.params.id,
				noteId,
				text: body.text,
			}),
		);
	});

	app.post('/api/categories', async (req, res) => {
		const body = parse(categoryBody, req.body);
		res.status(201).json(await service.createCategory(body.name, body.title, body.template));
	});

	app.get('/api/categories/:name/template', async (req, res) => {
		res.json({ template: await service.getCategoryTemplate(req.params.name) });
	});

	app.get('/api/categories/:name/ai-queue', async (req, res) => {
		res.json(await service.listAiQueue(req.params.name));
	});

	app.get('/api/ai-queue', async (_req, res) => {
		res.json(await service.listAllAiQueues());
	});

	app.put('/api/categories/:name/template', async (req, res) => {
		await service.updateCategoryTemplate(req.params.name, parse(templateBody, req.body).template);
		res.status(204).end();
	});

	app.get('/api/workspaces', async (_req, res) => {
		res.json(await service.listWorkspaces());
	});

	app.post('/api/workspaces', async (req, res) => {
		await service.addWorkspace(parse(workspaceBody, req.body));
		res.status(201).end();
	});

	app.put('/api/workspaces/selected', async (req, res) => {
		await service.selectWorkspace(parse(selectBody, req.body).name);
		res.status(204).end();
	});

	app.get('/api/settings/providers', async (_req, res) => {
		res.json(await service.listProviders());
	});

	app.put('/api/settings/provider', async (req, res) => {
		await service.setProvider(parse(providerBody, req.body).name);
		res.status(204).end();
	});

	app.get('/api/settings/models', async (_req, res) => {
		res.json(await service.modelChoices());
	});

	app.put('/api/settings/model', async (req, res) => {
		await service.setModel(parse(modelBody, req.body).model);
		res.status(204).end();
	});

	app.use(handleError);
	return app;
}
