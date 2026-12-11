/**
 * polar-chart <файл.ies|.ldt> [--lang ru|en|de] [--unit cdklm|cd] [--planes 0,90] [--size 40mm] [-o out.svg]
 * Без -o — SVG в стандартный вывод.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { polarSvgFromFile, type Lang, type PolarOptions, type Unit } from './index';

const args = process.argv.slice(2);
const opts: PolarOptions = {};
let file = '';
let out = '';
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  const next = () => args[++i] ?? '';
  if (a === '--lang') opts.lang = next() as Lang;
  else if (a === '--unit') opts.unit = next() as Unit;
  else if (a === '--planes') opts.planes = next().split(',').map(Number);
  else if (a === '--size') opts.size = next();
  else if (a === '-o' || a === '--out') out = next();
  else if (a === '-h' || a === '--help') file = '';
  else file = a;
}
if (!file) {
  process.stderr.write('polar-chart <файл.ies|.ldt> [--lang ru|en|de] [--unit cdklm|cd] [--planes 0,90] [--size 40mm] [-o out.svg]\n');
  process.exit(1);
}
const svg = polarSvgFromFile(new Uint8Array(readFileSync(file)), file, { idPrefix: 'pc', ...opts });
if (out) writeFileSync(out, svg);
else process.stdout.write(svg + '\n');
