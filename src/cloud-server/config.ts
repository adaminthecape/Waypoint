import { configDotenv } from 'dotenv';
import { resolve } from 'node:path';

export interface CloudServerConfig {
	host: string;
	port: number;
	cloudRoot: string;
	serverKey: string;
	jwtSecret: string;
	jwtTtlSeconds: number;
}

const DEFAULT_HOST = '0.0.0.0';
const DEFAULT_PORT = 3200;
const DEFAULT_JWT_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const MIN_SECRET_LENGTH = 16;

configDotenv({ path: ['.env.local', '.env'], quiet: true });

/**
 * Loads cloud server configuration from environment variables.
 * Throws if required secrets (`CLOUD_SERVER_KEY`, `CLOUD_JWT_SECRET`) or `CLOUD_ROOT` are missing or invalid.
 */
export function loadCloudServerConfig(env: NodeJS.ProcessEnv = process.env): CloudServerConfig {
	const host = env.CLOUD_SERVER_HOST?.trim() || DEFAULT_HOST;
	const rawPort = env.CLOUD_SERVER_PORT?.trim();
	const port = rawPort ? Number(rawPort) : DEFAULT_PORT;
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(`Invalid CLOUD_SERVER_PORT: ${rawPort}`);
	}

	const rawRoot = env.CLOUD_ROOT?.trim();
	if (!rawRoot) {
		throw new Error('CLOUD_ROOT must be set to the directory where cloud workspaces are stored.');
	}

	const serverKey = env.CLOUD_SERVER_KEY ?? '';
	if (serverKey.length < MIN_SECRET_LENGTH) {
		throw new Error(`CLOUD_SERVER_KEY must be at least ${MIN_SECRET_LENGTH} characters.`);
	}

	const jwtSecret = env.CLOUD_JWT_SECRET ?? '';
	if (jwtSecret.length < MIN_SECRET_LENGTH) {
		throw new Error(`CLOUD_JWT_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`);
	}

	const rawTtl = env.CLOUD_JWT_TTL_SECONDS?.trim();
	const jwtTtlSeconds = rawTtl ? Number(rawTtl) : DEFAULT_JWT_TTL_SECONDS;
	if (!Number.isInteger(jwtTtlSeconds) || jwtTtlSeconds <= 0) {
		throw new Error(`Invalid CLOUD_JWT_TTL_SECONDS: ${rawTtl}`);
	}

	return {
		host,
		port,
		cloudRoot: resolve(rawRoot),
		serverKey,
		jwtSecret,
		jwtTtlSeconds,
	};
}
