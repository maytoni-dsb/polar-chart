// Сборка: ESM (npm), IIFE (страница без сборки: window.PolarChart), CLI (Node), типы (.d.ts).
import { build } from 'esbuild';
import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
const common = { bundle: true, target: 'es2020', legalComments: 'none' };
await build({ ...common, entryPoints: ['src/index.ts'], format: 'esm', outfile: 'dist/index.js' });
await build({ ...common, entryPoints: ['src/index.ts'], format: 'iife', globalName: 'PolarChart', outfile: 'dist/polar-chart.iife.js' });
await build({ ...common, entryPoints: ['src/cli.ts'], format: 'esm', platform: 'node', outfile: 'dist/cli.js', banner: { js: '#!/usr/bin/env node' } });
execSync('npx tsc -p tsconfig.build.json', { stdio: 'inherit' });
