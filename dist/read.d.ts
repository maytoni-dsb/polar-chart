/**
 * Чтение IES (LM-63) и LDT (EULUMDAT) — только данные для графика.
 * Логика перенесена из MAYTONI Photometry Editor (src/core/ies.ts, ldt.ts, text.ts) без изменений.
 */
import type { PolarPhotometry } from './photometry';
/** Текст файла: UTF-8 (с BOM или без), при ошибке — Windows-1252. */
export declare function decodeBytes(bytes: Uint8Array): string;
export declare function readIES(input: string | Uint8Array): PolarPhotometry;
export declare function readLDT(input: string | Uint8Array): PolarPhotometry;
/** IES или LDT — по расширению имени файла, иначе по содержимому (строка TILT= — IES). */
export declare function readPhotometry(input: string | Uint8Array, fileName?: string): PolarPhotometry;
