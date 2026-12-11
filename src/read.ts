/**
 * Чтение IES (LM-63) и LDT (EULUMDAT) — только данные для графика.
 * Логика перенесена из MAYTONI Photometry Editor (src/core/ies.ts, ldt.ts, text.ts) без изменений.
 */

import type { PhotometryType, PolarPhotometry, Symmetry } from './photometry';

const EPS = 1e-6;

/** Текст файла: UTF-8 (с BOM или без), при ошибке — Windows-1252. */
export function decodeBytes(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text;
}

const splitLines = (text: string) => text.split(/\r\n|\r|\n/);
const tokenize = (text: string) => text.split(/[\s,]+/).filter((t) => t.length > 0);
function parseNum(s: string): number {
  const t = s.trim().replace(',', '.');
  return t === '' ? NaN : Number(t);
}

function symmetryFromIesHorizontal(first: number, last: number, count: number): Symmetry | null {
  if (count === 1) return 'axial';
  if (Math.abs(first) < EPS && Math.abs(last - 90) < EPS) return 'quadrant';
  if (Math.abs(first) < EPS && Math.abs(last - 180) < EPS) return 'c0c180';
  if (Math.abs(first - 90) < EPS && Math.abs(last - 270) < EPS) return 'c90c270';
  if (Math.abs(first) < EPS && Math.abs(last - 360) < EPS) return 'none';
  return null;
}

export function readIES(input: string | Uint8Array): PolarPhotometry {
  const text = typeof input === 'string' ? input : decodeBytes(input);
  const lines = splitLines(text);
  if (lines.every((l) => l.trim() === '')) throw new Error('empty-file');
  const tiltLine = lines.findIndex((l) => /^TILT\s*=/i.test(l.trim()));
  if (tiltLine < 0) throw new Error('header-incomplete: TILT');
  const tiltValue = lines[tiltLine].trim().replace(/^TILT\s*=\s*/i, '');
  const nums = tokenize(lines.slice(tiltLine + 1).join('\n')).map(Number).filter(Number.isFinite);
  let k = 0;
  const take = (count: number, where: string): number[] => {
    if (k + count > nums.length) throw new Error(`header-incomplete: ${where}`);
    const r = nums.slice(k, k + count);
    k += count;
    return r;
  };
  if (/^INCLUDE$/i.test(tiltValue)) {
    const [, n] = take(2, 'TILT');
    take(2 * n, 'TILT data');
  }
  const [nLamps, lumens, multiplier, nvRaw, nhRaw, ptype] = take(10, 'line 10');
  take(3, 'ballast line');
  const nv = Math.round(nvRaw);
  const nh = Math.round(nhRaw);
  const vAngles = take(nv, 'vertical angles');
  const hAngles = take(nh, 'horizontal angles');
  const values = nums.slice(k, k + nv * nh);
  while (values.length < nv * nh) values.push(0);
  const mult = multiplier || 1;
  const candela: number[][] = [];
  for (let i = 0; i < nh; i++) candela.push(values.slice(i * nv, (i + 1) * nv).map((x) => x * mult));

  const photometryType: PhotometryType = ptype === 2 ? 'B' : ptype === 3 ? 'A' : 'C';
  let symmetry: Symmetry = 'none';
  if (photometryType === 'C') symmetry = symmetryFromIesHorizontal(hAngles[0], hAngles[nh - 1], nh) ?? 'none';
  else if (nh > 1 && hAngles[0] >= 0) symmetry = 'bilateral';
  else if (nh === 1) symmetry = 'axial';

  const flux = lumens < 0 ? null : lumens * Math.max(nLamps, 1);
  return { photometryType, symmetry, hAngles, vAngles, candela, flux };
}

const ISYM_TO_SYM: Record<number, Symmetry> = { 0: 'none', 1: 'axial', 2: 'c0c180', 3: 'c90c270', 4: 'quadrant' };

function range(a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

export function readLDT(input: string | Uint8Array): PolarPhotometry {
  const text = typeof input === 'string' ? input : decodeBytes(input);
  const L = splitLines(text).map((l) => l.trim());
  if (L.every((l) => l === '')) throw new Error('empty-file');
  if (L.length < 26) throw new Error('header-incomplete: LDT header');
  const num = (i: number): number => {
    const n = parseNum(L[i] ?? '');
    return Number.isNaN(n) ? 0 : n;
  };
  let isym = num(2);
  if (![0, 1, 2, 3, 4].includes(isym)) isym = 0;
  const mc = Math.round(num(3));
  const ng = Math.round(num(5));
  const n = Math.max(0, Math.round(num(25)));
  // силы света в LDT относятся к первому комплекту ламп
  const flux = n > 0 ? Math.abs(num(28)) : 0;

  const tail: number[] = [];
  for (const tok of tokenize(L.slice(26 + 6 * n).join('\n'))) {
    const v = parseNum(tok);
    if (!Number.isNaN(v)) tail.push(v);
  }
  if (tail.length < 10 + mc + ng) throw new Error('header-incomplete: LDT angles');
  const cList = tail.slice(10, 10 + mc);
  const gList = tail.slice(10 + mc, 10 + mc + ng);
  const data = tail.slice(10 + mc + ng);

  let idx: number[];
  switch (isym) {
    case 1:
      idx = [0];
      break;
    case 2:
      idx = range(0, mc / 2);
      break;
    case 3: {
      const s = (3 * mc) / 4;
      idx = range(0, mc / 2).map((k) => (s + k) % mc);
      break;
    }
    case 4:
      idx = range(0, mc / 4);
      break;
    default:
      idx = range(0, mc - 1);
  }
  let symmetry: Symmetry = ISYM_TO_SYM[isym];
  // симметрия указана, а записаны все плоскости
  if (isym !== 0 && idx.length < mc && data.length >= mc * ng && mc > 1) {
    idx = range(0, mc - 1);
    symmetry = 'none';
  }
  if (isym === 0 && mc === 1) symmetry = 'axial';
  while (data.length < idx.length * ng) data.push(0);

  const cf = num(23) || 1;
  const scale = (cf * flux) / 1000;
  let planes = idx.map((ci, k) => ({
    c: symmetry === 'axial' ? 0 : (cList[ci] ?? 0),
    values: data.slice(k * ng, (k + 1) * ng).map((v) => v * scale),
  }));
  if (symmetry === 'c90c270') {
    planes = planes.map((pl) => ({ c: (((180 - pl.c) % 360) + 360) % 360, values: pl.values }));
    planes.sort((a, b) => a.c - b.c);
  }
  return {
    photometryType: 'C',
    symmetry,
    hAngles: planes.map((pl) => pl.c),
    vAngles: gList,
    candela: planes.map((pl) => pl.values),
    flux,
  };
}

/** IES или LDT — по расширению имени файла, иначе по содержимому (строка TILT= — IES). */
export function readPhotometry(input: string | Uint8Array, fileName = ''): PolarPhotometry {
  const text = typeof input === 'string' ? input : decodeBytes(input);
  if (/\.ldt$/i.test(fileName)) return readLDT(text);
  if (/\.ies$/i.test(fileName)) return readIES(text);
  return /^\s*TILT\s*=/im.test(text) ? readIES(text) : readLDT(text);
}
