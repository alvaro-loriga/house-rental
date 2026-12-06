// Publishes a second copy of the site to GitHub Pages (branch gh-pages of the origin remote),
// as a fallback address for when the Cloudflare one cannot be reached.
//
//   npm run deploy:github
//
// The site is served under /<repository name>/, so it is built with that base path. It talks
// to the same Supabase project as the main site (values from .env).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (command, options = {}) => execSync(command, { cwd: root, stdio: 'inherit', ...options });
const read = (command) => execSync(command, { cwd: root, encoding: 'utf8' }).trim();

const remote = read('git remote get-url origin');
const repository = remote.replace(/\.git$/, '').split('/').pop();
const base = `/${repository}/`;
const out = path.join(root, 'dist-github');

run('npx tsc --noEmit');
run(`npx vite build --outDir dist-github --emptyOutDir`, { env: { ...process.env, VITE_BASE: base } });

// GitHub Pages has no rewrite rules: unknown paths get 404.html, which boots the app on that URL.
fs.copyFileSync(path.join(out, 'index.html'), path.join(out, '404.html'));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
for (const cloudflareOnly of ['_redirects', '_headers']) fs.rmSync(path.join(out, cloudflareOnly), { force: true });

const commit = read('git rev-parse --short HEAD');
const git = (args) => run(`git ${args}`, { cwd: out });
fs.rmSync(path.join(out, '.git'), { recursive: true, force: true });
git('init -q -b gh-pages');
git('add -A');
git(`-c user.name="deploy" -c user.email="deploy@users.noreply.github.com" commit -q -m "Site build from ${commit}"`);
git(`push -q -f ${remote} gh-pages`);
fs.rmSync(path.join(out, '.git'), { recursive: true, force: true });
console.log(`Published ${base} from ${commit} to the gh-pages branch of ${remote}`);
