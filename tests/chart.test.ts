/**
 * Эталоны: SVG каждого файла из tests/fixtures должен совпадать байт в байт с tests/expected.
 * Если график меняется намеренно — обновить эталоны: UPDATE=1 npm test (и описать изменение в CHANGELOG).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nice, polarModel, polarSvgFromFile, readPhotometry } from '../src/index';

const dir = join(__dirname, 'fixtures');
const exp = join(__dirname, 'expected');
const files = readdirSync(dir).filter((f) => /\.(ies|ldt)$/i.test(f));

describe('эталонные SVG', () => {
  for (const f of files) {
    it(f, () => {
      const svg = polarSvgFromFile(new Uint8Array(readFileSync(join(dir, f))), f, { idPrefix: 'pc' });
      const out = join(exp, f.replace(/\.\w+$/, '') + (f.endsWith('.ies') ? '.ies' : '') + '.svg');
      if (process.env.UPDATE || !existsSync(out)) writeFileSync(out, svg + '\n');
      expect(svg + '\n').toBe(readFileSync(out, 'utf8'));
    });
  }
});

describe('масштаб и подписи', () => {
  const model = (f: string) => polarModel(readPhotometry(new Uint8Array(readFileSync(join(dir, f))), f));
  it('подписанная дуга и угол рассеивания', () => {
    const m = model('sample_01.ldt');
    expect(m.ringValue).toBe(2000);
    expect(m.series.map((s) => s.label)).toEqual(['C0–C180', 'C90–C270']);
    expect(m.series.map((s) => Math.round(s.beam ?? -1))).toEqual([30, 59]);
  });
  it('IES и LDT одного светильника дают один график (до округления значений в IES)', () => {
    const a = model('sample_07.ldt');
    const b = model('sample_07.ies');
    expect(b.ringValue).toBe(a.ringValue);
    expect(b.series.map((s) => s.beam)).toEqual(a.series.map((s) => s.beam));
    let d = 0;
    a.series.forEach((s, i) => s.points.forEach(([x, y], j) => { const [u, v] = b.series[i].points[j]; d = Math.max(d, Math.abs(x - u) * a.k, Math.abs(y - v) * a.k); }));
    expect(d).toBeLessThan(0.002); // мм
  });
  it('тип B пересчитывается в C', () => {
    const m = model('typeb.ies');
    expect(m.ringValue).toBe(600);
  });
  it('ряд круглых значений', () => {
    expect([0.9, 1, 1.1, 1.3, 2.2, 2.6, 3.5, 4.5, 5.5, 7, 9].map(nice)).toEqual([1, 1, 1.2, 1.5, 2.5, 3, 4, 5, 6, 8, 10]);
  });
  it('кд вместо кд/клм и английские подписи', () => {
    const svg = polarSvgFromFile(readFileSync(join(dir, 'sample_01.ldt'), 'latin1'), 'a.ldt', { unit: 'cd', lang: 'en' });
    expect(svg).toMatch(/ cd</);
  });
});
