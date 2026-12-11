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
type Grid = Pick<PolarPhotometry, 'symmetry' | 'hAngles' | 'vAngles' | 'candela'>;
export declare function norm360(a: number): number;
/** Переводит угол C в угол хранимой области с учётом симметрии. */
export declare function foldC(sym: Symmetry, c: number): number;
/** Индекс и доля для линейной интерполяции по возрастающему массиву. */
export declare function locate(arr: number[], x: number): {
    i: number;
    t: number;
} | null;
/** Сила света (C, γ) для типа C: свёртка по симметрии, затем билинейная интерполяция. */
export declare function intensityC(p: Grid, c: number, g: number): number;
/** Максимальная сила света. */
export declare function peakValue(p: Grid): number;
/** Полный поток фотометрии типа C, лм (интегрирование по зонам). */
export declare function computeFlux(p: Grid): number;
/**
 * Тип B → тип C, сетка C 5° × γ 2,5°: ось прибора — в надир, полярная ось B — ось C90–C270,
 * +V наклоняет к C0, +H — к C90. Тип C и A возвращаются как есть.
 */
export declare function toTypeC(p: PolarPhotometry): PolarPhotometry;
/** Сводит полную («none») равномерную сетку к симметрии, если данные ей точно удовлетворяют. */
export declare function compactSymmetry(p: PolarPhotometry): PolarPhotometry;
/**
 * Угол рассеивания (IES, LM-63): ширина профиля пары C / C + 180° на уровне 50 % от максимума
 * в плоскости, с линейной интерполяцией пересечения; до 0,1°. null — профиль не опускается ниже 50 %.
 */
export declare function beamAngle(p: Grid, c: number): number | null;
export {};
