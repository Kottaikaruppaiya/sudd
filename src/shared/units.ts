export type DimensionUnit = 'mm' | 'cm' | 'm' | 'ft' | 'in';

export const MM_PER_INCH = 25.4;
export const MM_PER_FOOT = 304.8;
export const MM_PER_CM = 10;
export const MM_PER_METER = 1000;
export const SQMM_PER_SQM = 1_000_000;
export const SQMM_PER_SQFT = MM_PER_FOOT * MM_PER_FOOT; // 92,903.04

export function toMm(value: number, unit: DimensionUnit): number {
  if (!Number.isFinite(value)) return 0;
  switch (unit) {
    case 'mm':
      return Math.round(value);
    case 'cm':
      return Math.round(value * MM_PER_CM);
    case 'm':
      return Math.round(value * MM_PER_METER);
    case 'in':
      return Math.round(value * MM_PER_INCH);
    case 'ft':
      return Math.round(value * MM_PER_FOOT);
  }
}

export function fromMm(mm: number, unit: DimensionUnit): number {
  if (!Number.isFinite(mm)) return 0;
  switch (unit) {
    case 'mm':
      return Math.round(mm);
    case 'cm':
      return Number((mm / MM_PER_CM).toFixed(2));
    case 'm':
      return Number((mm / MM_PER_METER).toFixed(3));
    case 'in':
      return Number((mm / MM_PER_INCH).toFixed(2));
    case 'ft':
      return Number((mm / MM_PER_FOOT).toFixed(2));
  }
}

export function sqMmToSqM(sqMm: number): number {
  return Number((sqMm / SQMM_PER_SQM).toFixed(2));
}

export function sqMmToSqFt(sqMm: number): number {
  return Number((sqMm / SQMM_PER_SQFT).toFixed(2));
}

export function formatLength(mm: number, unit: DimensionUnit = 'ft'): string {
  if (unit === 'ft') {
    const totalInches = Math.round(mm / MM_PER_INCH);
    const feet = Math.floor(totalInches / 12);
    const inches = totalInches % 12;
    return inches === 0 ? `${feet}' 0"` : `${feet}' ${inches}"`;
  }
  if (unit === 'm') return `${(mm / MM_PER_METER).toFixed(2)} m`;
  if (unit === 'cm') return `${(mm / MM_PER_CM).toFixed(1)} cm`;
  if (unit === 'in') return `${(mm / MM_PER_INCH).toFixed(1)} in`;
  return `${Math.round(mm)} mm`;
}

export function formatArea(sqMm: number): string {
  return `${sqMmToSqFt(sqMm).toLocaleString('en-IN')} sq.ft (${sqMmToSqM(sqMm).toLocaleString('en-IN')} sq.m)`;
}
