/**
 * Полярная КСС в квадрате 40 × 40 мм (каталог MAYTONI): данные → готовый SVG-текст.
 * Алгоритм и константы — спецификация «Полярная КСС в квадрате» и docs/decisions.md редактора.
 */
import { type PolarPhotometry } from './photometry';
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
export declare const POLAR: {
    readonly side: 40;
    /** Кегль подписей, пт. */
    readonly fontPt: 6;
    /** Толщина линий сетки, пт. */
    readonly gridPt: 0.3;
    /** Толщина кривых, пт (2,5 × сетка). */
    readonly curvePt: 0.75;
    /** Штрихи кривых по порядку плоскостей, мм. */
    readonly dashes: number[][];
    readonly fill: Rgb;
    readonly fillOverlap: Rgb;
    readonly ink: Rgb;
    readonly paper: Rgb;
    /** Ширина белой подложки под подписями. */
    readonly halo: 0.9;
    readonly fontFamily: "'Suisse Intl', 'SuisseIntl', 'Suisse', 'Helvetica Neue', Helvetica, Arial, sans-serif";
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
/** Плоскости по умолчанию: одна для осевой симметрии, C0–C180 и C90–C270 — для остальных. */
export declare function defaultPlanes(p: PolarPhotometry): number[];
/** Поток для кд/клм: из файла, если он больше 0, иначе расчётный (а если и он 0 — 1000 лм). */
export declare function referenceFlux(p: PolarPhotometry): number;
/** Наименьшее круглое значение ряда 1; 1,2; 1,5; 2; 2,5; 3; 4; 5; 6; 8 × 10ⁿ, не меньшее x. */
export declare function nice(x: number): number;
/** Геометрия графика: кривые, масштаб, подписанная дуга. */
export declare function polarModel(p: PolarPhotometry, opts?: PolarOptions): PolarModel;
/** Полярная КСС в квадрате — готовый SVG (viewBox 0 0 40 40, единицы — мм). */
export declare function renderPolarSvg(p: PolarPhotometry, opts?: PolarOptions): string;
