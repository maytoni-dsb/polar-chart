/**
 * Эталоны: SVG каждого файла из tests/fixtures должен совпадать байт в байт с tests/expected.
 * Если график меняется намеренно — обновить эталоны: UPDATE=1 npm test (и описать изменение в CHANGELOG).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nice, polarModel, polarSvgFromFile, readPhotometry, renderPolarSvg } from '../src/index';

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

  describe('куда светит (по сетке γ файла): начало координат и подписи', () => {
    const base = readPhotometry(readFileSync(join(dir, 'sample_01.ldt'), 'latin1'), 'a.ldt'); // γ 0…180°
    const iOf = (g: number) => base.vAngles.findIndex((v) => Math.abs(v - g) < 1e-6);
    const lowIdx = base.vAngles.map((g, j) => (g <= 90 + 1e-6 ? j : -1)).filter((j) => j >= 0);
    const down = { ...base, vAngles: lowIdx.map((j) => base.vAngles[j]), candela: base.candela.map((row) => lowIdx.map((j) => row[j])) };
    const upG = down.vAngles.map((g) => 180 - g).reverse();
    const up = { ...base, vAngles: upG, candela: base.candela.map((row) => upG.map((g) => row[iOf(180 - g)])) };
    const GB = 40 - ((6 * 25.4) / 72) * 2.65;
    const angleLabels = (svg: string) => [...svg.matchAll(/<text x="([\d.]+)"[^>]*>(\d+)°</g)].map((x) => [Number(x[1]), x[2]] as const);
    it('γ 0…90° — вниз: 3,035 мм от верха сетки, подписи «30°»', () => {
      const m = polarModel(down);
      expect(m.mode).toBe('down');
      expect(m.origin[0]).toBe(20);
      expect(m.origin[1]).toBeCloseTo(3.035, 3);
      expect(angleLabels(renderPolarSvg(down, { idPrefix: 'd' })).map((l) => l[1])).toEqual(['30', '30']);
    });
    it('γ 90…180° — вверх: зеркально, подписи «150°» сверху, тот же масштаб и α', () => {
      const m = polarModel(up);
      const d = polarModel(down);
      expect(m.mode).toBe('up');
      expect(m.origin[1]).toBeCloseTo(GB - 3.035, 3);
      expect(m.ringValue).toBe(d.ringValue);
      expect(m.k).toBeCloseTo(d.k, 9);
      expect(m.series.map((s) => s.beam)).toEqual(d.series.map((s) => s.beam));
      expect(angleLabels(renderPolarSvg(up, { idPrefix: 'u' })).map((l) => l[1])).toEqual(['150', '150']);
    });
    it('γ 0…180° — в обе стороны, даже без света вверх: середина сетки, подписи «45°» далеко от значения дуги', () => {
      const m = polarModel(base);
      expect(m.mode).toBe('both');
      expect(m.origin[1]).toBeCloseTo(GB / 2, 6);
      const ls = angleLabels(renderPolarSvg(base, { idPrefix: 'b' }));
      expect(ls.map((l) => l[1])).toEqual(['45', '45']);
      for (const [x] of ls) expect(Math.abs(x - 20)).toBeGreaterThan(10);
    });
  });
});
