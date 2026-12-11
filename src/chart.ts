/**
 * Полярная КСС в квадрате 40 × 40 мм (каталог MAYTONI): данные → готовый SVG-текст.
 * Алгоритм и константы — спецификация «Полярная КСС в квадрате» и docs/decisions.md редактора.
 */

import { beamAngle, compactSymmetry, computeFlux, intensityC, peakValue, toTypeC, type PolarPhotometry } from './photometry';

export type Lang = 'ru' | 'en' | 'de';
export type Unit = 'cdklm' | 'cd';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface PolarOptions {
  /** Плоскости C: каждая рисуется парой C / C + 180°. По умолчанию — [0] для осевой симметрии, иначе [0, 90]. */
  planes?: number[];
  /** Единицы: кд/клм (по умолчанию) или кд. */
  unit?: Unit;
  /** Язык подписей и запись чисел. По умолчанию ru. */
  lang?: Lang;
  /** Ширина и высота SVG (CSS-размер). По умолчанию «40mm»; рисунок масштабируется целиком. */
  size?: string;
  /** Шрифт подписей. По умолчанию Suisse Intl с запасными. */
  fontFamily?: string;
  /** Префикс id для clipPath (уникальный на странице). По умолчанию — счётчик. */
  idPrefix?: string;
  /** Класс корневого элемента svg. */
  className?: string;
}

/** Постоянные оформления (мм, если не сказано иное). Менять — только вместе со спецификацией. */
export const POLAR = {
  side: 40,
  /** Кегль подписей, пт. */
  fontPt: 6,
  /** Толщина линий сетки, пт. */
  gridPt: 0.3,
  /** Толщина кривых, пт (2,5 × сетка). */
  curvePt: 0.75,
  /** Штрихи кривых по порядку плоскостей, мм. */
  dashes: [[], [1.2, 0.6], [2.4, 0.6, 0.4, 0.6], [0.6, 0.6]] as number[][],
  fill: { r: 255, g: 255, b: 204 } as Rgb,
  fillOverlap: { r: 255, g: 255, b: 163 } as Rgb,
  ink: { r: 0, g: 0, b: 0 } as Rgb,
  paper: { r: 255, g: 255, b: 255 } as Rgb,
  /** Ширина белой подложки под подписями. */
  halo: 0.9,
  fontFamily: "'Suisse Intl', 'SuisseIntl', 'Suisse', 'Helvetica Neue', Helvetica, Arial, sans-serif",
} as const;

const RAD = Math.PI / 180;
const PT_MM = 25.4 / 72;

const UNIT_LABEL: Record<Lang, Record<Unit, string>> = {
  ru: { cdklm: 'кд/клм', cd: 'кд' },
  en: { cdklm: 'cd/klm', cd: 'cd' },
  de: { cdklm: 'cd/klm', cd: 'cd' },
};

export interface PolarSeries {
  /** Плоскость C. */
  c: number;
  /** Подпись «C0–C180». */
  label: string;
  /** Угол рассеивания (IES, 50 %), до 0,1°; null — не пишется. */
  beam: number | null;
  /** Точки кривой [x, y] в единицах графика (y вниз): слева C + 180°, справа C. */
  points: Array<[number, number]>;
}

export interface PolarModel {
  series: PolarSeries[];
  unitLabel: string;
  /** Множитель кд → единицы графика. */
  factor: number;
  /** Предел γ: 90 или 180. */
  gLimit: number;
  /** Значение подписанной дуги. */
  ringValue: number;
  /** Шаг колец. */
  ringStep: number;
  /** Масштаб, мм на единицу. */
  k: number;
  /** Начало координат, мм. */
  origin: [number, number];
}

function planeLabel(c: number): string {
  const a = ((c % 360) + 360) % 360;
  const b = (a + 180) % 360;
  const f = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  return `C${f(a)}–C${f(b)}`;
}

/** Плоскости по умолчанию: одна для осевой симметрии, C0–C180 и C90–C270 — для остальных. */
export function defaultPlanes(p: PolarPhotometry): number[] {
  return p.photometryType === 'C' && (p.symmetry === 'axial' || p.hAngles.length === 1) ? [0] : [0, 90];
}

/** Поток для кд/клм: из файла, если он больше 0, иначе расчётный (а если и он 0 — 1000 лм). */
export function referenceFlux(p: PolarPhotometry): number {
  if (p.flux != null && p.flux > 0) return p.flux;
  const computed = computeFlux(toTypeC(p));
  return computed > 0 ? computed : 1000;
}

/** Наименьшее круглое значение ряда 1; 1,2; 1,5; 2; 2,5; 3; 4; 5; 6; 8 × 10ⁿ, не меньшее x. */
export function nice(x: number): number {
  const e = 10 ** Math.floor(Math.log10(x));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * e >= x * (1 - 1e-9)) return m * e;
  return 10 * e;
}

/** Геометрия графика: кривые, масштаб, подписанная дуга. */
export function polarModel(p: PolarPhotometry, opts: PolarOptions = {}): PolarModel {
  const lang = opts.lang ?? 'ru';
  const unit = opts.unit ?? 'cdklm';
  const c = toTypeC(p);
  const factor = unit === 'cdklm' ? 1000 / referenceFlux(p) : 1;
  const axial = c.symmetry === 'axial' || c.hAngles.length === 1;
  const planes = (opts.planes?.length ? opts.planes : defaultPlanes(p)).slice(0, 6);

  // есть ли заметный свет выше горизонта (больше 0,5 % от максимума)
  let up = 0;
  c.candela.forEach((row) => row.forEach((x, j) => { if (c.vAngles[j] > 90 + 1e-6) up = Math.max(up, x); }));
  const pk = peakValue(c);
  const gLimit = pk > 0 && up > 0.005 * pk ? 180 : 90;
  const gs = c.vAngles.filter((g) => g <= gLimit + 1e-9);
  const curve = (cc: number) => gs.map((g) => [g, intensityC(c, cc, g) * factor] as [number, number]);
  const cs = compactSymmetry(c);

  const series: PolarSeries[] = (axial ? [planes[0] ?? 0] : planes).map((pc) => {
    const main = curve(pc);
    const opposite = curve(pc + 180);
    const right = main.map(([g, v]) => [v * Math.sin(g * RAD), v * Math.cos(g * RAD)] as [number, number]);
    const left = opposite.map(([g, v]) => [-v * Math.sin(g * RAD), v * Math.cos(g * RAD)] as [number, number]);
    const b = beamAngle(cs, pc % 180);
    return { c: pc, label: planeLabel(axial ? 0 : pc), beam: b != null && b <= 180 ? b : null, points: [...left.reverse(), ...right] };
  });
  const unitLabel = UNIT_LABEL[lang][unit];

  // ——— масштаб ———
  const SIDE = POLAR.side;
  const fs = POLAR.fontPt * PT_MM;
  const inset = fs * 0.3;
  const band = fs * 1.15 * 2 + fs * 0.35;
  const GB = SIDE - band;
  const hub = 0.05 * SIDE;
  let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  for (const s of series) for (const [x, y] of s.points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const topPad = fs * 0.3;
  const room = hub * 1.2;
  const labelMid = GB - inset - fs * 0.35;
  const kx = (SIDE * 0.47) / Math.max(-x0, x1, 1e-9);
  const kFor = (rv: number) => {
    const kA = (labelMid - topPad - room) / rv;
    return -y0 * kA <= room ? kA : (labelMid - topPad) / (rv - y0);
  };
  let ringValue = nice(Math.max(y1, 1e-9) * 1.02);
  let k = kFor(ringValue);
  const labelTop = labelMid - fs * 0.55;
  const hitsLabel = (kk: number, rv: number) => {
    const oyy = labelMid - rv * kk;
    const hw = (String(rv).length + unitLabel.length + 1) * fs * 0.3 + fs * 0.3;
    return series.some((s) => s.points.some(([x, y]) => Math.abs(x * kk) <= hw && oyy + y * kk > labelTop));
  };
  for (let i = 0; i < 16 && (k > kx || hitsLabel(k, ringValue)); i++) {
    ringValue = nice(ringValue * 1.001);
    k = kFor(ringValue);
  }
  const m0 = ringValue / 10 ** Math.floor(Math.log10(ringValue));
  const div: Record<number, number> = { 1: 5, 1.2: 4, 1.5: 5, 2: 4, 2.5: 5, 3: 3, 4: 4, 5: 5, 6: 4, 8: 4 };
  const ringStep = ringValue / div[Math.round(m0 * 10) / 10] || ringValue / 5;
  return { series, unitLabel, factor, gLimit, ringValue, ringStep, k, origin: [SIDE / 2, labelMid - ringValue * k] };
}

// ——— SVG ———

let counter = 0;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Число для атрибута: до 4 знаков, без хвостовых нулей. */
const n = (x: number) => String(Math.round(x * 1e4) / 1e4 || 0);
const rgb = (c: Rgb) => `rgb(${c.r},${c.g},${c.b})`;

/** Полярная КСС в квадрате — готовый SVG (viewBox 0 0 40 40, единицы — мм). */
export function renderPolarSvg(p: PolarPhotometry, opts: PolarOptions = {}): string {
  const lang = opts.lang ?? 'ru';
  const m = polarModel(p, opts);
  const id = opts.idPrefix ?? `pc${++counter}`;
  const SIDE = POLAR.side;
  const fs = POLAR.fontPt * PT_MM;
  const inset = fs * 0.3;
  const band = fs * 1.15 * 2 + fs * 0.35;
  const GB = SIDE - band;
  const hub = 0.05 * SIDE;
  const { k, ringValue, ringStep } = m;
  const [ox, oy] = m.origin;
  const X = (x: number) => ox + x * k;
  const Y = (y: number) => oy + y * k;

  const far = Math.max(Math.hypot(ox, oy), Math.hypot(SIDE - ox, oy), Math.hypot(ox, GB - oy), Math.hypot(SIDE - ox, GB - oy)) / k;
  const rings: number[] = [];
  for (let v = ringStep; v <= far + ringStep; v += ringStep) if (v * k > hub * 1.3) rings.push(Math.round(v / ringStep) * ringStep);
  const edge = (dx: number, dy: number): [number, number] | null => {
    let t = Infinity;
    if (dx > 1e-9) t = Math.min(t, (SIDE - ox) / dx);
    if (dx < -1e-9) t = Math.min(t, -ox / dx);
    if (dy > 1e-9) t = Math.min(t, (GB - oy) / dy);
    if (dy < -1e-9) t = Math.min(t, -oy / dy);
    return t > 0 && Number.isFinite(t) ? [ox + dx * t, oy + dy * t] : null;
  };
  const path = (c: Array<[number, number]>) => c.map(([x, y], i) => `${i ? 'L' : 'M'}${X(x).toFixed(3)} ${Y(y).toFixed(3)}`).join('') + 'Z';

  const gridW = POLAR.gridPt * PT_MM;
  const curveW = POLAR.curvePt * PT_MM;
  const ink = rgb(POLAR.ink);
  const grid = `fill="none" stroke="${ink}" stroke-width="${n(gridW)}"`;
  const curveAttrs = (i: number) => {
    const d = POLAR.dashes[i];
    return `fill="none" stroke="${ink}" stroke-width="${n(curveW)}" stroke-linejoin="round"${d?.length ? ` stroke-dasharray="${d.join(' ')}"` : ''}`;
  };

  const out: string[] = [];
  const size = esc(opts.size ?? '40mm');
  const cls = opts.className ? ` class="${esc(opts.className)}"` : '';
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIDE} ${SIDE}" width="${size}" height="${size}"${cls} role="img">`);
  out.push('<defs>');
  out.push(`<clipPath id="${id}-grid"><rect x="0" y="0" width="${SIDE}" height="${n(GB)}"/></clipPath>`);
  if (m.series[0]) out.push(`<clipPath id="${id}-c0"><path d="${path(m.series[0].points)}"/></clipPath>`);
  out.push('</defs>');

  out.push(`<g clip-path="url(#${id}-grid)">`);
  for (const s of m.series) out.push(`<path d="${path(s.points)}" fill="${rgb(POLAR.fill)}"/>`);
  for (const s of m.series.slice(1)) out.push(`<path d="${path(s.points)}" fill="${rgb(POLAR.fillOverlap)}" clip-path="url(#${id}-c0)"/>`);
  out.push(`<circle cx="${n(ox)}" cy="${n(oy)}" r="${n(hub)}" ${grid}/>`);
  for (const r of rings) out.push(`<circle cx="${n(ox)}" cy="${n(oy)}" r="${n(r * k)}" ${grid}/>`);
  for (let g = 0; g <= 180; g += 15)
    for (const sgn of g === 0 || g === 180 ? [1] : [1, -1]) {
      const dx = sgn * Math.sin(g * RAD);
      const dy = Math.cos(g * RAD);
      const end = edge(dx, dy);
      if (end) out.push(`<line x1="${n(ox + dx * hub)}" y1="${n(oy + dy * hub)}" x2="${n(end[0])}" y2="${n(end[1])}" ${grid}/>`);
    }
  m.series.forEach((s, i) => out.push(`<path d="${path(s.points)}" ${curveAttrs(i)}/>`));
  out.push('</g>');

  // подписи у нижнего края сетки: «30°» на лучах ±30°, значение дуги — на луче 0°
  const font = esc(opts.fontFamily ?? POLAR.fontFamily);
  const text = `fill="${ink}" font-family="${font}" style="font-variant-numeric: tabular-nums"`;
  const halo = `stroke="${rgb(POLAR.paper)}" stroke-width="${POLAR.halo}" stroke-linejoin="round" paint-order="stroke"`;
  const rowY = GB - inset;
  const atRow = (dx: number, dy: number) => (dy > 1e-9 ? ox + (dx * (rowY - fs * 0.35 - oy)) / dy : ox);
  const half30 = fs * 0.9;
  const fmt = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 3, useGrouping: false });
  out.push(`<g ${text} font-size="${n(fs)}" text-anchor="middle">`);
  for (const sg of [-1, 1]) {
    const x = Math.min(SIDE - inset - half30, Math.max(inset + half30, atRow(sg * Math.sin(30 * RAD), Math.cos(30 * RAD))));
    out.push(`<text x="${n(x)}" y="${n(rowY)}" ${halo}>30°</text>`);
  }
  out.push(`<text x="${n(ox)}" y="${n(rowY)}" ${halo}>${esc(`${fmt(ringValue)} ${m.unitLabel}`)}</text>`);
  out.push('</g>');

  // нижняя полоса: легенда и «α = …°» в строке каждой плоскости
  const nLeg = m.series.length;
  const yLast = SIDE - inset - fs * 0.1;
  const legY = (i: number) => (nLeg === 1 ? yLast : yLast - fs * 1.15 * (1 - (i % 2)));
  const legX = (i: number) => inset + Math.floor(i / 2) * fs * 6.6;
  out.push(`<g ${text} font-size="${n(fs * 0.85)}">`);
  m.series.forEach((s, i) => {
    const y = legY(i) - fs * 0.28;
    out.push(`<line x1="${n(legX(i))}" y1="${n(y)}" x2="${n(legX(i) + fs * 2.2)}" y2="${n(y)}" ${curveAttrs(i)}/>`);
    out.push(`<text x="${n(legX(i) + fs * 2.7)}" y="${n(legY(i))}">${esc(s.label)}</text>`);
    if (s.beam != null) out.push(`<text x="${n(SIDE - inset)}" y="${n(legY(i))}" text-anchor="end">α = ${Math.round(s.beam)}°</text>`);
  });
  out.push('</g>');
  out.push('</svg>');
  return out.join('');
}
