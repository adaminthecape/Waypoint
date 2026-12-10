import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
	base: process.env.VITE_BASE_PATH || '/',
	envDir: '..',
	plugins: [vue(), tailwindcss()],
	server: {
		port: 3161,
		strictPort: true,
	},
	build: {
		outDir: '../dist/vue',
		emptyOutDir: true,
	},
	resolve: {
		alias: {
			'@': fileURLToPath(new URL('./src', import.meta.url)),
			'@browser': fileURLToPath(new URL('../src/browser', import.meta.url)),
			'@core': fileURLToPath(new URL('../src/core', import.meta.url)),
			'@tauri': fileURLToPath(new URL('../src/tauri', import.meta.url)),
		}
	}
})
