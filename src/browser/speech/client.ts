import type { SttClient, SttModelInfo, SttTranscribeOptions } from '../../core/ports.js';
import { PipelineError } from '../../core/utils/errors.js';

/**
 * Browser `SttClient` stub when running outside the Tauri Whisper host.
 */
export class BrowserSttClient implements SttClient {
	async transcribe(_samples: Float32Array, _options?: SttTranscribeOptions): Promise<string> {
		throw new PipelineError(
			'Local Whisper speech-to-text is not available in browser mode.',
			'invalid',
		);
	}

	async listModels(): Promise<SttModelInfo[]> {
		return [];
	}
}
