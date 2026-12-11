/**
 * @maytoni/polar-chart — полярная КСС в квадрате 40 × 40 мм, одинаковая во всех проектах MAYTONI.
 */
import { type PolarOptions } from './chart';
export * from './chart';
export * from './read';
export { beamAngle, compactSymmetry, computeFlux, intensityC, toTypeC } from './photometry';
export type { PhotometryType, PolarPhotometry, Symmetry } from './photometry';
/** Файл IES или LDT (текст или байты) → SVG. Тип файла — по расширению, иначе по содержимому. */
export declare function polarSvgFromFile(input: string | Uint8Array, fileName?: string, opts?: PolarOptions): string;
export declare const VERSION = "1.0.0";
