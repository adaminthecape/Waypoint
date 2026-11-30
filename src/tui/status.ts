import type { PipelineService } from '../core/service/pipeline-service.js';
import type { AppStatus } from './types.js';
import { messageOf } from './utils.js';

export async function loadStatus(service: PipelineService): Promise<AppStatus> {
	try {
		const [settings, pending] = await Promise.all([
			service.getSettings(),
			service.listInstances({ stage: 'pending' }),
		]);
		return {
			items: [settings.workspace ?? 'no workspace', `pending: ${pending.length}`, settings.model],
		};
	} catch (err) {
		return { items: ['no workspace'], error: messageOf(err) };
	}
}
