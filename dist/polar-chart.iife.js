"use strict";
var PolarChart = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/index.ts
  var index_exports = {};
  __export(index_exports, {
    POLAR: () => POLAR,
    VERSION: () => VERSION,
    beamAngle: () => beamAngle,
    compactSymmetry: () => compactSymmetry,
    computeFlux: () => computeFlux,
    decodeBytes: () => decodeBytes,
    defaultPlanes: () => defaultPlanes,
    intensityC: () => intensityC,
    nice: () => nice,
    polarModel: () => polarModel,
    polarSvgFromFile: () => polarSvgFromFile,
    readIES: () => readIES,
    readLDT: () => readLDT,
    readPhotometry: () => readPhotometry,
    referenceFlux: () => referenceFlux,
    renderPolarSvg: () => renderPolarSvg,
    toTypeC: () => toTypeC
  });

  // src/photometry.ts
  var EPS = 1e-6;
  var RAD = Math.PI / 180;
  var DEG = 180 / Math.PI;
  function norm360(a) {
    const r = a % 360;
    return r < 0 ? r + 360 : r;
  }
  function storedRange(sym) {
    switch (sym) {
      case "axial":
        return [0, 0];
      case "quadrant":
        return [0, 90];
      case "c0c180":
        return [0, 180];
      case "c90c270":
        return [90, 270];
      default:
        return [0, 360];
    }
  }
  function foldC(sym, c) {
    let a = norm360(c);
    switch (sym) {
      case "axial":
        return 0;
      case "c0c180":
        return a > 180 ? 360 - a : a;
      case "quadrant":
        if (a > 180) a = 360 - a;
        if (a > 90) a = 180 - a;
        return a;
      case "c90c270":
        if (a < 90) return 180 - a;
        if (a > 270) return 540 - a;
        return a;
      default:
        return a;
    }
  }
  function locate(arr, x) {
    const n2 = arr.length;
    if (n2 === 0) return null;
    if (n2 === 1) return Math.abs(x - arr[0]) < EPS ? { i: 0, t: 0 } : null;
    if (x < arr[0] - EPS || x > arr[n2 - 1] + EPS) return null;
    if (x <= arr[0]) return { i: 0, t: 0 };
    if (x >= arr[n2 - 1]) return { i: n2 - 2, t: 1 };
    let lo = 0;
    let hi = n2 - 1;
    while (hi - lo > 1) {
      const mid = lo + hi >> 1;
      if (arr[mid] <= x) lo = mid;
      else hi = mid;
    }
    const span = arr[hi] - arr[lo];
    return { i: lo, t: span > 0 ? (x - arr[lo]) / span : 0 };
  }
  function planeValue(p, iH, v) {
    const loc = locate(p.vAngles, v);
    if (!loc) return 0;
    const row = p.candela[iH];
    if (loc.t === 0) return row[loc.i];
    return row[loc.i] * (1 - loc.t) + row[loc.i + 1] * loc.t;
  }
  function intensityC(p, c, g) {
    const h = p.hAngles;
    if (h.length === 1) return planeValue(p, 0, g);
    const a = foldC(p.symmetry, c);
    if (p.symmetry === "none") {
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
  function uniformStep(arr) {
    if (arr.length < 2) return 0;
    const step = arr[1] - arr[0];
    for (let i = 2; i < arr.length; i++) if (Math.abs(arr[i] - arr[i - 1] - step) > 1e-3) return 0;
    return step;
  }
  function storedPlanesFor(sym, dc) {
    const [a, b] = storedRange(sym);
    if (sym === "axial") return [0];
    const out = [];
    const end = sym === "none" ? 360 - dc / 2 : b + EPS;
    for (let c = a; c <= end; c += dc) out.push(Math.round(c * 1e6) / 1e6);
    return out;
  }
  function fullPlanes(p) {
    if (p.symmetry === "axial" || p.hAngles.length === 1) return [{ c: 0, values: p.candela[0] }];
    const set = /* @__PURE__ */ new Map();
    const add = (c, values) => {
      const k = Math.round(norm360(c) * 1e6) / 1e6;
      if (!set.has(k)) set.set(k, values);
    };
    p.hAngles.forEach((c, i) => {
      const v = p.candela[i];
      add(c, v);
      switch (p.symmetry) {
        case "c0c180":
          add(360 - c, v);
          break;
        case "c90c270":
          add(180 - c, v);
          break;
        case "quadrant":
          add(180 - c, v);
          add(180 + c, v);
          add(360 - c, v);
          break;
      }
    });
    return [...set.entries()].sort((x, y) => x[0] - y[0]).map(([c, values]) => ({ c, values }));
  }
  function peakValue(p) {
    let best = 0;
    for (const row of p.candela) for (const x of row) if (x > best) best = x;
    return best;
  }
  function computeFlux(p) {
    const g = p.vAngles;
    const planes = fullPlanes(p);
    const n2 = planes.length;
    const cw = planes.map((pl, i) => {
      if (n2 === 1) return 2 * Math.PI;
      const prev = i === 0 ? planes[n2 - 1].c - 360 : planes[i - 1].c;
      const next = i === n2 - 1 ? planes[0].c + 360 : planes[i + 1].c;
      return (next - prev) / 2 * RAD;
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
      for (let i = 0; i < n2; i++) s += planes[i].values[j] * cw[i];
      down += s * wDown;
      up += s * wUp;
    }
    return down + up;
  }
  function intensityB(p, h, v) {
    let hh = h;
    if (p.symmetry === "bilateral") hh = Math.abs(h);
    if (p.hAngles.length === 1) hh = p.hAngles[0];
    const lh = locate(p.hAngles, hh);
    const lv = locate(p.vAngles, v);
    if (!lh || !lv) return 0;
    const row = (i) => {
      const r = p.candela[i];
      return lv.t === 0 ? r[lv.i] : r[lv.i] * (1 - lv.t) + r[lv.i + 1] * lv.t;
    };
    if (p.hAngles.length === 1 || lh.t === 0) return row(lh.i);
    return row(lh.i) * (1 - lh.t) + row(lh.i + 1) * lh.t;
  }
  function cgToHV(c, g) {
    const sg = Math.sin(g * RAD);
    const x = sg * Math.cos(c * RAD);
    const y = sg * Math.sin(c * RAD);
    const z = -Math.cos(g * RAD);
    const h = Math.asin(Math.max(-1, Math.min(1, y))) * DEG;
    const v = Math.atan2(x, -z) * DEG;
    return { h, v };
  }
  function toTypeC(p) {
    if (p.photometryType !== "B") return p;
    const hAngles = [];
    for (let c = 0; c < 360 - 1e-9; c += 5) hAngles.push(Math.round(c * 1e6) / 1e6);
    const vAngles = [];
    for (let g = 0; g <= 180 + 1e-9; g += 2.5) vAngles.push(Math.round(g * 1e6) / 1e6);
    const candela = hAngles.map(
      (c) => vAngles.map((g) => {
        const { h, v } = cgToHV(c, g);
        return intensityB(p, h, v);
      })
    );
    return { ...p, photometryType: "C", symmetry: "none", hAngles, vAngles, candela };
  }
  function compactSymmetry(p) {
    if (p.symmetry !== "none" || p.hAngles.length < 2) return p;
    const cs = p.hAngles.filter((c) => c < 360 - EPS);
    const step = uniformStep(cs);
    if (!(step > 0) || Math.abs(cs[0]) > EPS || Math.abs(360 / step - Math.round(360 / step)) > 1e-6) return p;
    const pk = peakValue(p) || 1;
    const tol = pk * 1e-7;
    const same = (map) => cs.every((c) => p.vAngles.every((g) => Math.abs(intensityC(p, c, g) - intensityC(p, map(c), g)) <= tol));
    const axialOk = cs.every((c) => p.vAngles.every((g) => Math.abs(intensityC(p, c, g) - intensityC(p, 0, g)) <= tol));
    const div90 = Math.abs(90 / step - Math.round(90 / step)) < 1e-6;
    const div180 = Math.abs(180 / step - Math.round(180 / step)) < 1e-6;
    const s0 = div180 && same((c) => -c);
    const s90 = div90 && same((c) => 180 - c);
    let sym = "none";
    if (axialOk) sym = "axial";
    else if (s0 && s90) sym = "quadrant";
    else if (s0) sym = "c0c180";
    else if (s90) sym = "c90c270";
    if (sym === "none") return p;
    const hAngles = storedPlanesFor(sym, step);
    return { ...p, symmetry: sym, hAngles, candela: hAngles.map((c) => p.vAngles.map((g) => intensityC(p, c, g))) };
  }
  function beamAngle(p, c) {
    const pr = [];
    const v = p.vAngles;
    for (let j = v.length - 1; j >= 0; j--) if (v[j] > 1e-9) pr.push([-v[j], intensityC(p, c + 180, v[j])]);
    for (const g of v) pr.push([g, intensityC(p, c, g)]);
    let i0 = 0;
    for (let i = 1; i < pr.length; i++) if (pr[i][1] > pr[i0][1]) i0 = i;
    const max = pr[i0]?.[1] ?? 0;
    if (!(max > 0)) return null;
    const thr = 0.5 * max;
    const cross = (dir) => {
      for (let i = i0; i + dir >= 0 && i + dir < pr.length; i += dir) {
        const [a1, v1] = pr[i];
        const [a2, v2] = pr[i + dir];
        if (v2 < thr) return a1 + (v1 - thr) / (v1 - v2) * (a2 - a1);
      }
      return null;
    };
    const r = cross(1);
    const l = cross(-1);
    return r == null || l == null ? null : Math.round((r - l) * 10) / 10;
  }

  // src/chart.ts
  var POLAR = {
    side: 40,
    /** Кегль подписей, пт. */
    fontPt: 6,
    /** Толщина линий сетки, пт. */
    gridPt: 0.3,
    /** Толщина кривых, пт (2,5 × сетка). */
    curvePt: 0.75,
    /** Штрихи кривых по порядку плоскостей, мм. */
    dashes: [[], [1.2, 0.6], [2.4, 0.6, 0.4, 0.6], [0.6, 0.6]],
    fill: { r: 255, g: 255, b: 204 },
    fillOverlap: { r: 255, g: 255, b: 163 },
    ink: { r: 0, g: 0, b: 0 },
    paper: { r: 255, g: 255, b: 255 },
    /** Ширина белой подложки под подписями. */
    halo: 0.9,
    fontFamily: "'Suisse Intl', 'SuisseIntl', 'Suisse', 'Helvetica Neue', Helvetica, Arial, sans-serif"
  };
  var RAD2 = Math.PI / 180;
  var PT_MM = 25.4 / 72;
  var UNIT_LABEL = {
    ru: { cdklm: "\u043A\u0434/\u043A\u043B\u043C", cd: "\u043A\u0434" },
    en: { cdklm: "cd/klm", cd: "cd" },
    de: { cdklm: "cd/klm", cd: "cd" }
  };
  function planeLabel(c) {
    const a = (c % 360 + 360) % 360;
    const b = (a + 180) % 360;
    const f = (v) => Number.isInteger(v) ? String(v) : v.toFixed(1);
    return `C${f(a)}\u2013C${f(b)}`;
  }
  function defaultPlanes(p) {
    return p.photometryType === "C" && (p.symmetry === "axial" || p.hAngles.length === 1) ? [0] : [0, 90];
  }
  function referenceFlux(p) {
    if (p.flux != null && p.flux > 0) return p.flux;
    const computed = computeFlux(toTypeC(p));
    return computed > 0 ? computed : 1e3;
  }
  function nice(x) {
    const e = 10 ** Math.floor(Math.log10(x));
    for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * e >= x * (1 - 1e-9)) return m * e;
    return 10 * e;
  }
  function polarModel(p, opts = {}) {
    const lang = opts.lang ?? "ru";
    const unit = opts.unit ?? "cdklm";
    const c = toTypeC(p);
    const factor = unit === "cdklm" ? 1e3 / referenceFlux(p) : 1;
    const axial = c.symmetry === "axial" || c.hAngles.length === 1;
    const planes = (opts.planes?.length ? opts.planes : defaultPlanes(p)).slice(0, 6);
    const gMin = c.vAngles[0] ?? 0;
    const gMax = c.vAngles[c.vAngles.length - 1] ?? 0;
    const mode = gMax <= 90 + 1e-6 ? "down" : gMin >= 90 - 1e-6 ? "up" : "both";
    const gLimit = mode === "down" ? 90 : 180;
    const gs = c.vAngles.filter((g) => g <= gLimit + 1e-9);
    const curve = (cc) => gs.map((g) => [g, intensityC(c, cc, g) * factor]);
    const cs = compactSymmetry(c);
    const csB = mode === "up" ? { ...cs, vAngles: cs.vAngles.map((g) => 180 - g).reverse(), candela: cs.candela.map((row) => [...row].reverse()) } : cs;
    const series = (axial ? [planes[0] ?? 0] : planes).map((pc) => {
      const main = curve(pc);
      const opposite = curve(pc + 180);
      const right = main.map(([g, v]) => [v * Math.sin(g * RAD2), v * Math.cos(g * RAD2)]);
      const left = opposite.map(([g, v]) => [-v * Math.sin(g * RAD2), v * Math.cos(g * RAD2)]);
      const b = beamAngle(csB, pc % 180);
      return { c: pc, label: planeLabel(axial ? 0 : pc), beam: b != null && b <= 180 ? b : null, points: [...left.reverse(), ...right] };
    });
    const unitLabel = UNIT_LABEL[lang][unit];
    const SIDE = POLAR.side;
    const fs = POLAR.fontPt * PT_MM;
    const inset = fs * 0.3;
    const band = fs * 1.15 * 2 + fs * 0.35;
    const GB = SIDE - band;
    const hub = 0.05 * SIDE;
    const sg = mode === "up" ? -1 : 1;
    let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
    for (const s of series) for (const [x, yy] of s.points) {
      const y = sg * yy;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const topPad = fs * 0.3;
    const room = hub * 1.2;
    const labelMid = GB - inset - fs * 0.35;
    const oyF = mode === "both" ? GB / 2 : topPad + room;
    const kx = SIDE * 0.47 / Math.max(-x0, x1, 1e-9);
    const kFor = (rv) => (labelMid - oyF) / rv;
    const fitsTop = (kk) => -y0 * kk <= oyF - topPad + 1e-9;
    let ringValue = nice(Math.max(y1, 1e-9) * 1.02);
    let k = kFor(ringValue);
    const labelTop = labelMid - fs * 0.55;
    const hitsLabel = (kk, rv) => {
      const oyy = labelMid - rv * kk;
      const hw = (String(rv).length + unitLabel.length + 1) * fs * 0.3 + fs * 0.3;
      return series.some((s) => s.points.some(([x, y]) => Math.abs(x * kk) <= hw && oyy + sg * y * kk > labelTop));
    };
    for (let i = 0; i < 60 && (k > kx || !fitsTop(k) || hitsLabel(k, ringValue)); i++) {
      ringValue = nice(ringValue * 1.001);
      k = kFor(ringValue);
    }
    const m0 = ringValue / 10 ** Math.floor(Math.log10(ringValue));
    const div = { 1: 5, 1.2: 4, 1.5: 5, 2: 4, 2.5: 5, 3: 3, 4: 4, 5: 5, 6: 4, 8: 4 };
    const ringStep = ringValue / div[Math.round(m0 * 10) / 10] || ringValue / 5;
    return { series, unitLabel, factor, gLimit, ringValue, ringStep, k, origin: [SIDE / 2, mode === "up" ? GB - oyF : oyF], mode };
  }
  var counter = 0;
  var esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  var n = (x) => String(Math.round(x * 1e4) / 1e4 || 0);
  var rgb = (c) => `rgb(${c.r},${c.g},${c.b})`;
  function renderPolarSvg(p, opts = {}) {
    const lang = opts.lang ?? "ru";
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
    const X = (x) => ox + x * k;
    const Y = (y) => oy + y * k;
    const far = Math.max(Math.hypot(ox, oy), Math.hypot(SIDE - ox, oy), Math.hypot(ox, GB - oy), Math.hypot(SIDE - ox, GB - oy)) / k;
    const rings = [];
    if (ringStep > 0 && k > 0 && Number.isFinite(far)) {
      for (let v = ringStep; v <= far + ringStep && rings.length < 200; v += ringStep) if (v * k > hub * 1.3) rings.push(Math.round(v / ringStep) * ringStep);
    }
    const edge = (dx, dy) => {
      let t = Infinity;
      if (dx > 1e-9) t = Math.min(t, (SIDE - ox) / dx);
      if (dx < -1e-9) t = Math.min(t, -ox / dx);
      if (dy > 1e-9) t = Math.min(t, (GB - oy) / dy);
      if (dy < -1e-9) t = Math.min(t, -oy / dy);
      return t > 0 && Number.isFinite(t) ? [ox + dx * t, oy + dy * t] : null;
    };
    const path = (c) => c.map(([x, y], i) => `${i ? "L" : "M"}${X(x).toFixed(3)} ${Y(y).toFixed(3)}`).join("") + "Z";
    const gridW = POLAR.gridPt * PT_MM;
    const curveW = POLAR.curvePt * PT_MM;
    const ink = rgb(POLAR.ink);
    const grid = `fill="none" stroke="${ink}" stroke-width="${n(gridW)}"`;
    const curveAttrs = (i) => {
      const d = POLAR.dashes[i];
      return `fill="none" stroke="${ink}" stroke-width="${n(curveW)}" stroke-linejoin="round"${d?.length ? ` stroke-dasharray="${d.join(" ")}"` : ""}`;
    };
    const out = [];
    const size = esc(opts.size ?? "40mm");
    const cls = opts.className ? ` class="${esc(opts.className)}"` : "";
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIDE} ${SIDE}" width="${size}" height="${size}"${cls} role="img">`);
    out.push("<defs>");
    out.push(`<clipPath id="${id}-grid"><rect x="0" y="0" width="${SIDE}" height="${n(GB)}"/></clipPath>`);
    if (m.series[0]) out.push(`<clipPath id="${id}-c0"><path d="${path(m.series[0].points)}"/></clipPath>`);
    out.push("</defs>");
    out.push(`<g clip-path="url(#${id}-grid)">`);
    for (const s of m.series) out.push(`<path d="${path(s.points)}" fill="${rgb(POLAR.fill)}"/>`);
    for (const s of m.series.slice(1)) out.push(`<path d="${path(s.points)}" fill="${rgb(POLAR.fillOverlap)}" clip-path="url(#${id}-c0)"/>`);
    out.push(`<circle cx="${n(ox)}" cy="${n(oy)}" r="${n(hub)}" ${grid}/>`);
    for (const r of rings) out.push(`<circle cx="${n(ox)}" cy="${n(oy)}" r="${n(r * k)}" ${grid}/>`);
    for (let g = 0; g <= 180; g += 15)
      for (const sgn of g === 0 || g === 180 ? [1] : [1, -1]) {
        const dx = sgn * Math.sin(g * RAD2);
        const dy = Math.cos(g * RAD2);
        const end = edge(dx, dy);
        if (end) out.push(`<line x1="${n(ox + dx * hub)}" y1="${n(oy + dy * hub)}" x2="${n(end[0])}" y2="${n(end[1])}" ${grid}/>`);
      }
    m.series.forEach((s, i) => out.push(`<path d="${path(s.points)}" ${curveAttrs(i)}/>`));
    out.push("</g>");
    const font = esc(opts.fontFamily ?? POLAR.fontFamily);
    const text = `fill="${ink}" font-family="${font}" style="font-variant-numeric: tabular-nums"`;
    const halo = `stroke="${rgb(POLAR.paper)}" stroke-width="${POLAR.halo}" stroke-linejoin="round" paint-order="stroke"`;
    const flip = m.mode === "up";
    const labelMid = GB - inset - fs * 0.35;
    const rowY = flip ? GB - labelMid + fs * 0.35 : GB - inset;
    const oyF = flip ? GB - oy : oy;
    const atRow = (dx, dy) => dy > 1e-9 ? ox + dx * (labelMid - oyF) / dy : ox;
    const fmt = (v) => v.toLocaleString(lang, { maximumFractionDigits: 3, useGrouping: false });
    const angText = (g) => `${flip ? 180 - g : g}\xB0`;
    const halfOf = (g) => angText(g).length * fs * 0.3;
    const reach = (g) => atRow(Math.sin(g * RAD2), Math.cos(g * RAD2)) - ox;
    let ga = 15;
    const miss = (g) => Math.abs(reach(g) - (SIDE / 2 - inset - halfOf(g)));
    for (let g = 30; g <= 75; g += 15) if (miss(g) < miss(ga) - 1e-9) ga = g;
    const half = halfOf(ga);
    const ringText = `${fmt(ringValue)} ${m.unitLabel}`;
    const minOff = (String(ringValue).length + m.unitLabel.length + 1) * fs * 0.3 + half + fs * 0.3;
    out.push(`<g ${text} font-size="${n(fs)}" text-anchor="middle">`);
    for (const sg of [-1, 1]) {
      const off = Math.max(reach(ga), minOff);
      const x = Math.min(SIDE - inset - half, Math.max(inset + half, ox + sg * off));
      out.push(`<text x="${n(x)}" y="${n(rowY)}" ${halo}>${angText(ga)}</text>`);
    }
    out.push(`<text x="${n(ox)}" y="${n(rowY)}" ${halo}>${esc(ringText)}</text>`);
    out.push("</g>");
    const nLeg = m.series.length;
    const yLast = SIDE - inset - fs * 0.1;
    const legY = (i) => nLeg === 1 ? yLast : yLast - fs * 1.15 * (1 - i % 2);
    const legX = (i) => inset + Math.floor(i / 2) * fs * 6.6;
    out.push(`<g ${text} font-size="${n(fs * 0.85)}">`);
    m.series.forEach((s, i) => {
      const y = legY(i) - fs * 0.28;
      out.push(`<line x1="${n(legX(i))}" y1="${n(y)}" x2="${n(legX(i) + fs * 2.2)}" y2="${n(y)}" ${curveAttrs(i)}/>`);
      out.push(`<text x="${n(legX(i) + fs * 2.7)}" y="${n(legY(i))}">${esc(s.label)}</text>`);
      if (s.beam != null) out.push(`<text x="${n(SIDE - inset)}" y="${n(legY(i))}" text-anchor="end">\u03B1 = ${Math.round(s.beam)}\xB0</text>`);
    });
    out.push("</g>");
    out.push("</svg>");
    return out.join("");
  }

  // src/read.ts
  var EPS2 = 1e-6;
  function decodeBytes(bytes) {
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1252").decode(bytes);
    }
    if (text.charCodeAt(0) === 65279) text = text.slice(1);
    return text;
  }
  var splitLines = (text) => text.split(/\r\n|\r|\n/);
  var tokenize = (text) => text.split(/[\s,]+/).filter((t) => t.length > 0);
  function parseNum(s) {
    const t = s.trim().replace(",", ".");
    return t === "" ? NaN : Number(t);
  }
  function symmetryFromIesHorizontal(first, last, count) {
    if (count === 1) return "axial";
    if (Math.abs(first) < EPS2 && Math.abs(last - 90) < EPS2) return "quadrant";
    if (Math.abs(first) < EPS2 && Math.abs(last - 180) < EPS2) return "c0c180";
    if (Math.abs(first - 90) < EPS2 && Math.abs(last - 270) < EPS2) return "c90c270";
    if (Math.abs(first) < EPS2 && Math.abs(last - 360) < EPS2) return "none";
    return null;
  }
  function readIES(input) {
    const text = typeof input === "string" ? input : decodeBytes(input);
    const lines = splitLines(text);
    if (lines.every((l) => l.trim() === "")) throw new Error("empty-file");
    const tiltLine = lines.findIndex((l) => /^TILT\s*=/i.test(l.trim()));
    if (tiltLine < 0) throw new Error("header-incomplete: TILT");
    const tiltValue = lines[tiltLine].trim().replace(/^TILT\s*=\s*/i, "");
    const nums = tokenize(lines.slice(tiltLine + 1).join("\n")).map(Number).filter(Number.isFinite);
    let k = 0;
    const take = (count, where) => {
      if (k + count > nums.length) throw new Error(`header-incomplete: ${where}`);
      const r = nums.slice(k, k + count);
      k += count;
      return r;
    };
    if (/^INCLUDE$/i.test(tiltValue)) {
      const [, n2] = take(2, "TILT");
      take(2 * n2, "TILT data");
    }
    const [nLamps, lumens, multiplier, nvRaw, nhRaw, ptype] = take(10, "line 10");
    take(3, "ballast line");
    const nv = Math.round(nvRaw);
    const nh = Math.round(nhRaw);
    const vAngles = take(nv, "vertical angles");
    const hAngles = take(nh, "horizontal angles");
    const values = nums.slice(k, k + nv * nh);
    while (values.length < nv * nh) values.push(0);
    const mult = multiplier || 1;
    const candela = [];
    for (let i = 0; i < nh; i++) candela.push(values.slice(i * nv, (i + 1) * nv).map((x) => x * mult));
    const photometryType = ptype === 2 ? "B" : ptype === 3 ? "A" : "C";
    let symmetry = "none";
    if (photometryType === "C") symmetry = symmetryFromIesHorizontal(hAngles[0], hAngles[nh - 1], nh) ?? "none";
    else if (nh > 1 && hAngles[0] >= 0) symmetry = "bilateral";
    else if (nh === 1) symmetry = "axial";
    const flux = lumens < 0 ? null : lumens * Math.max(nLamps, 1);
    return { photometryType, symmetry, hAngles, vAngles, candela, flux };
  }
  var ISYM_TO_SYM = { 0: "none", 1: "axial", 2: "c0c180", 3: "c90c270", 4: "quadrant" };
  function range(a, b) {
    const out = [];
    for (let i = a; i <= b; i++) out.push(i);
    return out;
  }
  function readLDT(input) {
    const text = typeof input === "string" ? input : decodeBytes(input);
    const L = splitLines(text).map((l) => l.trim());
    if (L.every((l) => l === "")) throw new Error("empty-file");
    if (L.length < 26) throw new Error("header-incomplete: LDT header");
    const num = (i) => {
      const n3 = parseNum(L[i] ?? "");
      return Number.isNaN(n3) ? 0 : n3;
    };
    let isym = num(2);
    if (![0, 1, 2, 3, 4].includes(isym)) isym = 0;
    const mc = Math.round(num(3));
    const ng = Math.round(num(5));
    const n2 = Math.max(0, Math.round(num(25)));
    const flux = n2 > 0 ? Math.abs(num(28)) : 0;
    const tail = [];
    for (const tok of tokenize(L.slice(26 + 6 * n2).join("\n"))) {
      const v = parseNum(tok);
      if (!Number.isNaN(v)) tail.push(v);
    }
    if (tail.length < 10 + mc + ng) throw new Error("header-incomplete: LDT angles");
    const cList = tail.slice(10, 10 + mc);
    const gList = tail.slice(10 + mc, 10 + mc + ng);
    const data = tail.slice(10 + mc + ng);
    let idx;
    switch (isym) {
      case 1:
        idx = [0];
        break;
      case 2:
        idx = range(0, mc / 2);
        break;
      case 3: {
        const s = 3 * mc / 4;
        idx = range(0, mc / 2).map((k) => (s + k) % mc);
        break;
      }
      case 4:
        idx = range(0, mc / 4);
        break;
      default:
        idx = range(0, mc - 1);
    }
    let symmetry = ISYM_TO_SYM[isym];
    if (isym !== 0 && idx.length < mc && data.length >= mc * ng && mc > 1) {
      idx = range(0, mc - 1);
      symmetry = "none";
    }
    if (isym === 0 && mc === 1) symmetry = "axial";
    while (data.length < idx.length * ng) data.push(0);
    const cf = num(23) || 1;
    const scale = cf * flux / 1e3;
    let planes = idx.map((ci, k) => ({
      c: symmetry === "axial" ? 0 : cList[ci] ?? 0,
      values: data.slice(k * ng, (k + 1) * ng).map((v) => v * scale)
    }));
    if (symmetry === "c90c270") {
      planes = planes.map((pl) => ({ c: ((180 - pl.c) % 360 + 360) % 360, values: pl.values }));
      planes.sort((a, b) => a.c - b.c);
    }
    return {
      photometryType: "C",
      symmetry,
      hAngles: planes.map((pl) => pl.c),
      vAngles: gList,
      candela: planes.map((pl) => pl.values),
      flux
    };
  }
  function readPhotometry(input, fileName = "") {
    const text = typeof input === "string" ? input : decodeBytes(input);
    if (/\.ldt$/i.test(fileName)) return readLDT(text);
    if (/\.ies$/i.test(fileName)) return readIES(text);
    return /^\s*TILT\s*=/im.test(text) ? readIES(text) : readLDT(text);
  }

  // src/index.ts
  function polarSvgFromFile(input, fileName = "", opts = {}) {
    return renderPolarSvg(readPhotometry(input, fileName), opts);
  }
  var VERSION = "1.1.0";
  return __toCommonJS(index_exports);
})();
