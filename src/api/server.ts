import { createNodeApp } from '../node/composition.js';
import { createApiApp } from './app.js';

const host = process.env.API_HOST ?? '127.0.0.1';
const port = Number(process.env.API_PORT ?? 3160);
const token = process.env.API_TOKEN ?? '';

if (token.length < 16) {
	console.error('API_TOKEN must be set to at least 16 characters in .env before starting the API.');
	process.exit(1);
}

createApiApp(createNodeApp().service, { token }).listen(port, host, () => {
	console.log(`agent-pipeline API listening on http://${host}:${port}`);
});
