import { useEffect, useState } from 'react';
import { useStdout } from 'ink';

export interface TerminalSize {
	columns: number;
	rows: number;
}

export function useTerminalSize(): TerminalSize {
	// Ink types stdout as a web WritableStream, but at runtime it is the Node stream.
	const stdout = useStdout().stdout as NodeJS.WriteStream;
	const read = (): TerminalSize => ({
		columns: stdout.columns || 80,
		rows: stdout.rows || 24,
	});
	const [size, setSize] = useState(read);

	useEffect(() => {
		const onResize = () => setSize(read());
		stdout.on('resize', onResize);
		return () => {
			stdout.off('resize', onResize);
		};
		// `read` only depends on `stdout`, which is stable for the app's lifetime.
	}, [stdout]);

	return size;
}
