/**
 * Полярная КСС в квадрате 40 × 40 мм (каталог MAYTONI): данные → готовый SVG-текст.
 * Алгоритм и константы — спецификация «Полярная КСС в квадрате» и docs/decisions.md редактора.
 */

import { beamAngle, compactSymmetry, computeFlux, intensityC, toTypeC, type PolarPhotometry } from './photometry';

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
  /** Предел γ: 90 (вниз) или 180. */
  gLimit: number;
  /** Значение подписанной дуги. */
  ringValue: number;
  /** Шаг колец. */
  ringStep: number;
  /** Масштаб, мм на единицу. */
  k: number;
  /** Начало координат, мм. */
  origin: [number, number];
  /**
   * Куда светит светильник — по сетке γ файла: down — γ ≤ 90°, up — γ ≥ 90°, both — сетка переходит через 90°.
   * Начало координат: down — 8,8 % высоты сетки от верха, up — столько же от низа, both — середина сетки;
   * у up подписи у верхнего края сетки («150°»), у остальных — у нижнего («30°»).
   */
  mode: 'down' | 'up' | 'both';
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

  // куда светит — по сетке углов файла (не по значениям): γ только до 90° — вниз, только от 90° — вверх,
  // сетка переходит через 90° — в обе полусферы (даже если силы света выше горизонта нулевые)
  const gMin = c.vAngles[0] ?? 0;
  const gMax = c.vAngles[c.vAngles.length - 1] ?? 0;
  const mode: PolarModel['mode'] = gMax <= 90 + 1e-6 ? 'down' : gMin >= 90 - 1e-6 ? 'up' : 'both';
  const gLimit = mode === 'down' ? 90 : 180;
  const gs = c.vAngles.filter((g) => g <= gLimit + 1e-9);
  const curve = (cc: number) => gs.map((g) => [g, intensityC(c, cc, g) * factor] as [number, number]);
  const cs = compactSymmetry(c);
  // у светильников вверх пучок — вокруг γ 180°: угол считаем по отражённым данным (γ → 180° − γ)
  const csB = mode === 'up'
    ? { ...cs, vAngles: cs.vAngles.map((g) => 180 - g).reverse(), candela: cs.candela.map((row) => [...row].reverse()) }
    : cs;

  const series: PolarSeries[] = (axial ? [planes[0] ?? 0] : planes).map((pc) => {
    const main = curve(pc);
    const opposite = curve(pc + 180);
    const right = main.map(([g, v]) => [v * Math.sin(g * RAD), v * Math.cos(g * RAD)] as [number, number]);
    const left = opposite.map(([g, v]) => [-v * Math.sin(g * RAD), v * Math.cos(g * RAD)] as [number, number]);
    const b = beamAngle(csB, pc % 180);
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
  // расчёт — в системе, где подписи внизу: у светильников вверх кривые отражены по вертикали (y' = −y)
  const sg = mode === 'up' ? -1 : 1;
  let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  for (const s of series) for (const [x, yy] of s.points) { const y = sg * yy; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const topPad = fs * 0.3;
  const room = hub * 1.2;
  const labelMid = GB - inset - fs * 0.35;
  // начало координат — по центру по горизонтали; по вертикали — у края (8,8 % высоты сетки) или посередине
  const oyF = mode === 'both' ? GB / 2 : topPad + room;
  const kx = (SIDE * 0.47) / Math.max(-x0, x1, 1e-9);
  const kFor = (rv: number) => (labelMid - oyF) / rv;
  // кривые над началом координат (в сторону от подписей) должны поместиться до края сетки
  const fitsTop = (kk: number) => -y0 * kk <= oyF - topPad + 1e-9;
  let ringValue = nice(Math.max(y1, 1e-9) * 1.02);
  let k = kFor(ringValue);
  const labelTop = labelMid - fs * 0.55;
  const hitsLabel = (kk: number, rv: number) => {
    const oyy = labelMid - rv * kk;
    const hw = (String(rv).length + unitLabel.length + 1) * fs * 0.3 + fs * 0.3;
    return series.some((s) => s.points.some(([x, y]) => Math.abs(x * kk) <= hw && oyy + sg * y * kk > labelTop));
  };
  for (let i = 0; i < 60 && (k > kx || !fitsTop(k) || hitsLabel(k, ringValue)); i++) {
    ringValue = nice(ringValue * 1.001);
    k = kFor(ringValue);
  }
  const m0 = ringValue / 10 ** Math.floor(Math.log10(ringValue));
  const div: Record<number, number> = { 1: 5, 1.2: 4, 1.5: 5, 2: 4, 2.5: 5, 3: 3, 4: 4, 5: 5, 6: 4, 8: 4 };
  const ringStep = ringValue / div[Math.round(m0 * 10) / 10] || ringValue / 5;
  return { series, unitLabel, factor, gLimit, ringValue, ringStep, k, origin: [SIDE / 2, mode === 'up' ? GB - oyF : oyF], mode };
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
  // не больше 200 колец — защита от вырожденных данных
  if (ringStep > 0 && k > 0 && Number.isFinite(far))
    for (let v = ringStep; v <= far + ringStep && rings.length < 200; v += ringStep) if (v * k > hub * 1.3) rings.push(Math.round(v / ringStep) * ringStep);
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

  // подписи у края сетки: угол на луче, ближайшем к углу квадрата (у светильников вверх — 180° − γ), значение дуги — на луче 0° (180°)
  const font = esc(opts.fontFamily ?? POLAR.fontFamily);
  const text = `fill="${ink}" font-family="${font}" style="font-variant-numeric: tabular-nums"`;
  const halo = `stroke="${rgb(POLAR.paper)}" stroke-width="${POLAR.halo}" stroke-linejoin="round" paint-order="stroke"`;
  // строка подписей: у нижнего края сетки, у светильников вверх — зеркально у верхнего
  const flip = m.mode === 'up';
  const labelMid = GB - inset - fs * 0.35;
  const rowY = flip ? GB - labelMid + fs * 0.35 : GB - inset;
  const oyF = flip ? GB - oy : oy; // начало координат в системе «подписи внизу»
  const atRow = (dx: number, dy: number) => (dy > 1e-9 ? ox + (dx * (labelMid - oyF)) / dy : ox);
  const fmt = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 3, useGrouping: false });
  // подписанный луч — ближайший к углу квадрата: из лучей через 15° — тот, что пересекает строку подписей
  // ближе всего к крайнему положению подписи у края (вниз и вверх — обычно 30° / 150°, в обе стороны — 45°);
  // подпись, которая не помещается, сдвигается внутрь квадрата
  const angText = (g: number) => `${flip ? 180 - g : g}°`;
  const halfOf = (g: number) => angText(g).length * fs * 0.3;
  const reach = (g: number) => atRow(Math.sin(g * RAD), Math.cos(g * RAD)) - ox;
  let ga = 15;
  const miss = (g: number) => Math.abs(reach(g) - (SIDE / 2 - inset - halfOf(g)));
  for (let g = 30; g <= 75; g += 15) if (miss(g) < miss(ga) - 1e-9) ga = g;
  const half = halfOf(ga);
  // подпись угла не ближе к центру, чем полуширина подписи дуги + своя полуширина + зазор
  const ringText = `${fmt(ringValue)} ${m.unitLabel}`;
  const minOff = (String(ringValue).length + m.unitLabel.length + 1) * fs * 0.3 + half + fs * 0.3;
  out.push(`<g ${text} font-size="${n(fs)}" text-anchor="middle">`);
  for (const sg of [-1, 1]) {
    const off = Math.max(reach(ga), minOff);
    const x = Math.min(SIDE - inset - half, Math.max(inset + half, ox + sg * off));
    out.push(`<text x="${n(x)}" y="${n(rowY)}" ${halo}>${angText(ga)}</text>`);
  }
  out.push(`<text x="${n(ox)}" y="${n(rowY)}" ${halo}>${esc(ringText)}</text>`);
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
