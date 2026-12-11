/**
 * @maytoni/polar-chart — полярная КСС в квадрате 40 × 40 мм, одинаковая во всех проектах MAYTONI.
 */
import { renderPolarSvg, type PolarOptions } from './chart';
import { readPhotometry } from './read';

export * from './chart';
export * from './read';
export { beamAngle, compactSymmetry, computeFlux, intensityC, toTypeC } from './photometry';
export type { PhotometryType, PolarPhotometry, Symmetry } from './photometry';

/** Файл IES или LDT (текст или байты) → SVG. Тип файла — по расширению, иначе по содержимому. */
export function polarSvgFromFile(input: string | Uint8Array, fileName = '', opts: PolarOptions = {}): string {
  return renderPolarSvg(readPhotometry(input, fileName), opts);
}

export const VERSION = '1.0.0';
