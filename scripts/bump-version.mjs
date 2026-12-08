import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { configDotenv } from 'dotenv';

configDotenv({ path: ['.env.local', '.env'], quiet: true });

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

/**
 * Compute the next semver string given the current version and bump kind.
 * @param {string} current
 * @param {string} bumpArg
 * @returns {string}
 */
function computeNextVersion(current, bumpArg) {
	const match = SEMVER_RE.exec(current);
	if (!match) {
		throw new Error(`Current package.json version "${current}" is not valid X.Y.Z semver.`);
	}

	const [, majorStr, minorStr, patchStr] = match;
	const major = Number(majorStr);
	const minor = Number(minorStr);
	const patch = Number(patchStr);

	if (bumpArg === 'patch') {
		return `${major}.${minor}.${patch + 1}`;
	}
	if (bumpArg === 'minor') {
		return `${major}.${minor + 1}.0`;
	}
	if (bumpArg === 'major') {
		return `${major + 1}.0.0`;
	}
	if (SEMVER_RE.test(bumpArg)) {
		return bumpArg;
	}

	throw new Error(
		`Invalid version argument "${bumpArg}". Use "patch", "minor", "major", or an explicit "X.Y.Z" version.`,
	);
}

/**
 * Run a shell command synchronously and abort if it fails.
 * @param {string} command
 * @param {string[]} args
 * @param {boolean} dryRun
 */
function runCommand(command, args, dryRun) {
	console.log(`\n> ${command} ${args.join(' ')}`);
	if (dryRun) {
		return;
	}

	const result = spawnSync(command, args, {
		stdio: 'inherit',
		shell: process.platform === 'win32',
	});

	if (result.error) {
		throw result.error;
	}
	if (result.status !== 0) {
		throw new Error(`Command failed with exit code ${result.status ?? 1}: ${command} ${args.join(' ')}`);
	}
}

/**
 * Read a required environment variable and throw if it is missing or empty.
 * @param {string} name
 * @returns {string}
 */
function requireEnv(name) {
	const value = process.env[name]?.trim();
	if (!value) {
		throw new Error(`Missing required environment variable: ${name}`);
	}
	return value;
}

/**
 * Resolve the MSI path from RELEASE_MSI_PATH or RELEASE_MSI_DIR + tauri.conf.json.
 * @param {string} rootDir
 * @returns {string}
 */
function resolveMsiPath(rootDir) {
	const explicitPath = process.env.RELEASE_MSI_PATH?.trim();
	if (explicitPath) {
		return explicitPath;
	}

	const msiDir = process.env.RELEASE_MSI_DIR?.trim();
	if (!msiDir) {
		throw new Error('Missing required environment variable: RELEASE_MSI_PATH (or RELEASE_MSI_DIR)');
	}

	const tauriConfPath = path.join(rootDir, 'src-tauri', 'tauri.conf.json');
	const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
	if (!tauriConf.productName || !tauriConf.version) {
		throw new Error('src-tauri/tauri.conf.json must define both "productName" and "version".');
	}
	const msiName = `${tauriConf.productName}_${tauriConf.version}_x64_en-US.msi`;
	return path.join(msiDir, msiName);
}

function main() {
	const rawArgs = process.argv.slice(2);
	const dryRun = rawArgs.includes('--dry-run');
	const positionalArgs = rawArgs.filter((arg) => arg !== '--dry-run');
	const bumpArg = positionalArgs[0] ?? 'patch';

	const rootDir = process.cwd();
	const destBaseDir = requireEnv('RELEASE_DEST_DIR');
	const apkSrc = requireEnv('RELEASE_APK_PATH');
	const msiSrc = resolveMsiPath(rootDir);

	const pkgPath = path.join(rootDir, 'package.json');
	const pkgRaw = fs.readFileSync(pkgPath, 'utf8');
	const pkg = JSON.parse(pkgRaw);

	const currentVersion = pkg.version;
	const nextVersion = computeNextVersion(currentVersion, bumpArg);

	console.log(`Bumping version: ${currentVersion} -> ${nextVersion}${dryRun ? ' (dry-run)' : ''}`);

	if (!dryRun) {
		const updatedPkgRaw = pkgRaw.replace(
			/("version"\s*:\s*")([^"]+)(")/,
			`$1${nextVersion}$3`,
		);
		if (updatedPkgRaw === pkgRaw) {
			throw new Error('Failed to update "version" field in package.json.');
		}
		fs.writeFileSync(pkgPath, updatedPkgRaw, 'utf8');
	}

	runCommand('npm', ['install'], dryRun);
	runCommand('npm', ['run', 'gui:build'], dryRun);
	runCommand('npm', ['run', 'android:build:debug'], dryRun);

	const destDir = path.join(destBaseDir, nextVersion);

	console.log(`\nCreating release folder: ${destDir}`);
	if (!dryRun) {
		fs.mkdirSync(destDir, { recursive: true });
	}

	for (const src of [apkSrc, msiSrc]) {
		const dest = path.join(destDir, path.basename(src));
		console.log(`Copying ${src} -> ${dest}`);
		if (!dryRun) {
			if (!fs.existsSync(src)) {
				throw new Error(`Build artifact not found: ${src}`);
			}
			fs.copyFileSync(src, dest);
		}
	}

	console.log(`\nRelease ${nextVersion} complete.`);
}

try {
	main();
} catch (err) {
	console.error(`\nError: ${err instanceof Error ? err.message : String(err)}`);
	process.exit(1);
}
