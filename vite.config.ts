import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // '/' on Cloudflare Pages; '/<repository>/' for the GitHub Pages copy (scripts/deploy-github-pages.mjs).
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
