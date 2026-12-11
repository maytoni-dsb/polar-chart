/**
 * Фотометрия — ровно то, что нужно графику: сетка углов, силы света и поток для кд/клм.
 * Код перенесён из MAYTONI Photometry Editor (src/core: angles, flux, typeb, ops.compactSymmetry)
 * без изменений в расчётах.
 */

export type PhotometryType = 'C' | 'B' | 'A';
export type Symmetry = 'none' | 'axial' | 'c0c180' | 'c90c270' | 'quadrant' | 'bilateral';

export interface PolarPhotometry {
  /** Тип фотометрии: C (обычно), B (прожекторы), A. */
  photometryType: PhotometryType;
  /** Симметрия хранимых плоскостей (тип C) или bilateral / axial (тип B). */
  symmetry: Symmetry;
  /** Плоскости C (тип C) или углы H (тип B), по возрастанию. */
  hAngles: number[];
  /** Углы γ (тип C) или V (тип B), по возрастанию. */
  vAngles: number[];
  /** Силы света, кд: candela[i][j] — плоскость hAngles[i], угол vAngles[j]. */
  candela: number[][];
  /**
   * Поток для пересчёта в кд/клм, лм: поток первого комплекта ламп (LDT) или
   * lumens × число ламп (IES). null или 0 — берётся расчётный поток.
   */
  flux: number | null;
}

const EPS = 1e-6;
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

type Grid = Pick<PolarPhotometry, 'symmetry' | 'hAngles' | 'vAngles' | 'candela'>;

export function norm360(a: number): number {
  const r = a % 360;
  return r < 0 ? r + 360 : r;
}

function storedRange(sym: Symmetry): [number, number] {
  switch (sym) {
    case 'axial':
      return [0, 0];
    case 'quadrant':
      return [0, 90];
    case 'c0c180':
      return [0, 180];
    case 'c90c270':
      return [90, 270];
    default:
      return [0, 360];
  }
}

/** Переводит угол C в угол хранимой области с учётом симметрии. */
export function foldC(sym: Symmetry, c: number): number {
  let a = norm360(c);
  switch (sym) {
    case 'axial':
      return 0;
    case 'c0c180':
      return a > 180 ? 360 - a : a;
    case 'quadrant':
      if (a > 180) a = 360 - a;
      if (a > 90) a = 180 - a;
      return a;
    case 'c90c270':
      if (a < 90) return 180 - a;
      if (a > 270) return 540 - a;
      return a;
    default:
      return a;
  }
}

/** Индекс и доля для линейной интерполяции по возрастающему массиву. */
export function locate(arr: number[], x: number): { i: number; t: number } | null {
  const n = arr.length;
  if (n === 0) return null;
  if (n === 1) return Math.abs(x - arr[0]) < EPS ? { i: 0, t: 0 } : null;
  if (x < arr[0] - EPS || x > arr[n - 1] + EPS) return null;
  if (x <= arr[0]) return { i: 0, t: 0 };
  if (x >= arr[n - 1]) return { i: n - 2, t: 1 };
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] <= x) lo = mid;
    else hi = mid;
  }
  const span = arr[hi] - arr[lo];
  return { i: lo, t: span > 0 ? (x - arr[lo]) / span : 0 };
}

/** Значение в плоскости iH при угле v (линейно по γ). Вне диапазона — 0. */
function planeValue(p: Grid, iH: number, v: number): number {
  const loc = locate(p.vAngles, v);
  if (!loc) return 0;
  const row = p.candela[iH];
  if (loc.t === 0) return row[loc.i];
  return row[loc.i] * (1 - loc.t) + row[loc.i + 1] * loc.t;
}

/** Сила света (C, γ) для типа C: свёртка по симметрии, затем билинейная интерполяция. */
export function intensityC(p: Grid, c: number, g: number): number {
  const h = p.hAngles;
  if (h.length === 1) return planeValue(p, 0, g);
  const a = foldC(p.symmetry, c);
  if (p.symmetry === 'none') {
    // замыкание круга: между последней плоскостью и первой + 360
    const last = h[h.length - 1];
    if (a > last + EPS) {
      const span = h[0] + 360 - last;
      const t = span > 0 ? (a - last) / span : 0;
      return planeValue(p, h.length - 1, g) * (1 - t) + planeValue(p, 0, g) * t;
    }
    if (a < h[0] - EPS) {
      const span = h[0] + 360 - last;
      const t = span > 0 ? (a + 360 - last) / span : 0;
      return planeValue(p, h.length - 1, g) * (1 - t) + planeValue(p, 0, g) * t;
    }
  }
  const loc = locate(h, a);
  if (!loc) return 0;
  if (loc.t === 0) return planeValue(p, loc.i, g);
  return planeValue(p, loc.i, g) * (1 - loc.t) + planeValue(p, loc.i + 1, g) * loc.t;
}

function uniformStep(arr: number[]): number {
  if (arr.length < 2) return 0;
  const step = arr[1] - arr[0];
  for (let i = 2; i < arr.length; i++) if (Math.abs(arr[i] - arr[i - 1] - step) > 1e-3) return 0;
  return step;
}

function storedPlanesFor(sym: Symmetry, dc: number): number[] {
  const [a, b] = storedRange(sym);
  if (sym === 'axial') return [0];
  const out: number[] = [];
  const end = sym === 'none' ? 360 - dc / 2 : b + EPS;
  for (let c = a; c <= end; c += dc) out.push(Math.round(c * 1e6) / 1e6);
  return out;
}

/** Хранимые плоскости, развёрнутые на полный круг [0, 360). */
function fullPlanes(p: Grid): Array<{ c: number; values: number[] }> {
  if (p.symmetry === 'axial' || p.hAngles.length === 1) return [{ c: 0, values: p.candela[0] }];
  const set = new Map<number, number[]>();
  const add = (c: number, values: number[]) => {
    const k = Math.round(norm360(c) * 1e6) / 1e6;
    if (!set.has(k)) set.set(k, values);
  };
  p.hAngles.forEach((c, i) => {
    const v = p.candela[i];
    add(c, v);
    switch (p.symmetry) {
      case 'c0c180':
        add(360 - c, v);
        break;
      case 'c90c270':
        add(180 - c, v);
        break;
      case 'quadrant':
        add(180 - c, v);
        add(180 + c, v);
        add(360 - c, v);
        break;
    }
  });
  return [...set.entries()].sort((x, y) => x[0] - y[0]).map(([c, values]) => ({ c, values }));
}

/** Максимальная сила света. */
export function peakValue(p: Grid): number {
  let best = 0;
  for (const row of p.candela) for (const x of row) if (x > best) best = x;
  return best;
}

/** Полный поток фотометрии типа C, лм (интегрирование по зонам). */
export function computeFlux(p: Grid): number {
  const g = p.vAngles;
  const planes = fullPlanes(p);
  const n = planes.length;
  const cw = planes.map((pl, i) => {
    if (n === 1) return 2 * Math.PI;
    const prev = i === 0 ? planes[n - 1].c - 360 : planes[i - 1].c;
    const next = i === n - 1 ? planes[0].c + 360 : planes[i + 1].c;
    return ((next - prev) / 2) * RAD;
  });
  let down = 0;
  let up = 0;
  const n1 = g.length;
  for (let j = 0; j < n1; j++) {
    const lo = j === 0 ? g[0] : (g[j - 1] + g[j]) / 2;
    const hi = j === n1 - 1 ? g[n1 - 1] : (g[j] + g[j + 1]) / 2;
    const wTotal = Math.cos(lo * RAD) - Math.cos(hi * RAD);
    let wDown = 0;
    if (hi <= 90) wDown = wTotal;
    else if (lo < 90) wDown = Math.cos(lo * RAD) - Math.cos(90 * RAD);
    const wUp = wTotal - wDown;
    let s = 0;
    for (let i = 0; i < n; i++) s += planes[i].values[j] * cw[i];
    down += s * wDown;
    up += s * wUp;
  }
  return down + up;
}

// ——— тип B → тип C ———

function intensityB(p: PolarPhotometry, h: number, v: number): number {
  let hh = h;
  if (p.symmetry === 'bilateral') hh = Math.abs(h);
  if (p.hAngles.length === 1) hh = p.hAngles[0];
  const lh = locate(p.hAngles, hh);
  const lv = locate(p.vAngles, v);
  if (!lh || !lv) return 0;
  const row = (i: number) => {
    const r = p.candela[i];
    return lv.t === 0 ? r[lv.i] : r[lv.i] * (1 - lv.t) + r[lv.i + 1] * lv.t;
  };
  if (p.hAngles.length === 1 || lh.t === 0) return row(lh.i);
  return row(lh.i) * (1 - lh.t) + row(lh.i + 1) * lh.t;
}

function cgToHV(c: number, g: number): { h: number; v: number } {
  const sg = Math.sin(g * RAD);
  const x = sg * Math.cos(c * RAD);
  const y = sg * Math.sin(c * RAD);
  const z = -Math.cos(g * RAD);
  const h = Math.asin(Math.max(-1, Math.min(1, y))) * DEG;
  const v = Math.atan2(x, -z) * DEG;
  return { h, v };
}

/**
 * Тип B → тип C, сетка C 5° × γ 2,5°: ось прибора — в надир, полярная ось B — ось C90–C270,
 * +V наклоняет к C0, +H — к C90. Тип C и A возвращаются как есть.
 */
export function toTypeC(p: PolarPhotometry): PolarPhotometry {
  if (p.photometryType !== 'B') return p;
  const hAngles: number[] = [];
  for (let c = 0; c < 360 - 1e-9; c += 5) hAngles.push(Math.round(c * 1e6) / 1e6);
  const vAngles: number[] = [];
  for (let g = 0; g <= 180 + 1e-9; g += 2.5) vAngles.push(Math.round(g * 1e6) / 1e6);
  const candela = hAngles.map((c) =>
    vAngles.map((g) => {
      const { h, v } = cgToHV(c, g);
      return intensityB(p, h, v);
    }),
  );
  return { ...p, photometryType: 'C', symmetry: 'none', hAngles, vAngles, candela };
}

/** Сводит полную («none») равномерную сетку к симметрии, если данные ей точно удовлетворяют. */
export function compactSymmetry(p: PolarPhotometry): PolarPhotometry {
  if (p.symmetry !== 'none' || p.hAngles.length < 2) return p;
  const cs = p.hAngles.filter((c) => c < 360 - EPS);
  const step = uniformStep(cs);
  if (!(step > 0) || Math.abs(cs[0]) > EPS || Math.abs(360 / step - Math.round(360 / step)) > 1e-6) return p;
  const pk = peakValue(p) || 1;
  const tol = pk * 1e-7;
  const same = (map: (c: number) => number) =>
    cs.every((c) => p.vAngles.every((g) => Math.abs(intensityC(p, c, g) - intensityC(p, map(c), g)) <= tol));
  const axialOk = cs.every((c) => p.vAngles.every((g) => Math.abs(intensityC(p, c, g) - intensityC(p, 0, g)) <= tol));
  const div90 = Math.abs(90 / step - Math.round(90 / step)) < 1e-6;
  const div180 = Math.abs(180 / step - Math.round(180 / step)) < 1e-6;
  const s0 = div180 && same((c) => -c);
  const s90 = div90 && same((c) => 180 - c);
  let sym: Symmetry = 'none';
  if (axialOk) sym = 'axial';
  else if (s0 && s90) sym = 'quadrant';
  else if (s0) sym = 'c0c180';
  else if (s90) sym = 'c90c270';
  if (sym === 'none') return p;
  const hAngles = storedPlanesFor(sym, step);
  return { ...p, symmetry: sym, hAngles, candela: hAngles.map((c) => p.vAngles.map((g) => intensityC(p, c, g))) };
}

/**
 * Угол рассеивания (IES, LM-63): ширина профиля пары C / C + 180° на уровне 50 % от максимума
 * в плоскости, с линейной интерполяцией пересечения; до 0,1°. null — профиль не опускается ниже 50 %.
 */
export function beamAngle(p: Grid, c: number): number | null {
  const pr: Array<[number, number]> = [];
  const v = p.vAngles;
  for (let j = v.length - 1; j >= 0; j--) if (v[j] > 1e-9) pr.push([-v[j], intensityC(p, c + 180, v[j])]);
  for (const g of v) pr.push([g, intensityC(p, c, g)]);
  let i0 = 0;
  for (let i = 1; i < pr.length; i++) if (pr[i][1] > pr[i0][1]) i0 = i;
  const max = pr[i0]?.[1] ?? 0;
  if (!(max > 0)) return null;
  const thr = 0.5 * max;
  const cross = (dir: 1 | -1): number | null => {
    for (let i = i0; i + dir >= 0 && i + dir < pr.length; i += dir) {
      const [a1, v1] = pr[i];
      const [a2, v2] = pr[i + dir];
      if (v2 < thr) return a1 + ((v1 - thr) / (v1 - v2)) * (a2 - a1);
    }
    return null;
  };
  const r = cross(1);
  const l = cross(-1);
  return r == null || l == null ? null : Math.round((r - l) * 10) / 10;
}
