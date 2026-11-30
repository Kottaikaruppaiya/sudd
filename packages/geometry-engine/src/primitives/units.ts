import type { DimensionUnit, Point2D } from '@orvexa/shared-types';

const MM_PER_UNIT: Record<DimensionUnit, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
  ft: 304.8,
};

const SQ_MM_PER_SQ_M = 1_000_000;
const SQ_MM_PER_SQ_FT = 92_903.04;

export function roundMm(value: number): number {
  return Math.round(value * 100) / 100;
}

export function toMm(value: number, unit: DimensionUnit): number {
  return roundMm(value * MM_PER_UNIT[unit]);
}

export function fromMm(mm: number, unit: DimensionUnit): number {
  return Math.round((mm / MM_PER_UNIT[unit]) * 1000) / 1000;
}

export function formatLengthFromMm(mm: number, unit: DimensionUnit): string {
  const val = fromMm(mm, unit);
  if (unit === 'mm') return `${Math.round(val)} mm`;
  if (unit === 'cm') return `${val.toFixed(1)} cm`;
  if (unit === 'm') return `${val.toFixed(2)} m`;
  if (unit === 'in') return `${val.toFixed(1)} in`;
  const feet = Math.floor(val);
  const inches = Math.round((val - feet) * 12);
  if (inches === 12) return `${feet + 1}' 0"`;
  return `${feet}' ${inches}"`;
}

export function sqMmToSqM(areaMm2: number): number {
  return Math.round((areaMm2 / SQ_MM_PER_SQ_M) * 100) / 100;
}

export function sqMmToSqFt(areaMm2: number): number {
  return Math.round((areaMm2 / SQ_MM_PER_SQ_FT) * 100) / 100;
}

export function distanceBetween(a: Point2D, b: Point2D): number {
  return roundMm(Math.hypot(b.x - a.x, b.y - a.y));
}

export function midpoint(a: Point2D, b: Point2D): Point2D {
  return {
    x: roundMm((a.x + b.x) / 2),
    y: roundMm((a.y + b.y) / 2),
  };
}

export function rotatePoint(p: Point2D, origin: Point2D, angleDeg: number): Point2D {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - origin.x;
  const dy = p.y - origin.y;
  return {
    x: roundMm(origin.x + dx * cos - dy * sin),
    y: roundMm(origin.y + dx * sin + dy * cos),
  };
}

/**
 * Parses architectural lengths such as:
 * - "16'3\"" or "18'6.5\"" or "11'"
 * - "52'-9.0\"" or "40'-0.5\""
 * - "6.10m" or "6.10 m"
 * - "3000mm" or "3000 mm"
 * Returns exact value in millimetres, or null if unparseable.
 */
export function parseArchitecturalDimensionToMm(input: string): number | null {
  const s = input.trim().replace(/[′’]/g, "'").replace(/[″”]/g, '"');
  if (!s) return null;

  // Feet & optional inches: 18'6.5", 52'-9.0", 11', 2'6"
  const ftInMatch = s.match(/^(\d+(?:\.\d+)?)\s*'\s*(?:-?\s*(\d+(?:\.\d+)?)\s*(?:"|in)?)?$/i);
  if (ftInMatch) {
    const feet = Number(ftInMatch[1]);
    const inches = ftInMatch[2] ? Number(ftInMatch[2]) : 0;
    if (!Number.isFinite(feet) || !Number.isFinite(inches) || inches >= 12.01) {
      return null;
    }
    return roundMm(feet * 304.8 + inches * 25.4);
  }

  // Metric m / cm / mm
  const mMatch = s.match(/^(\d+(?:\.\d+)?)\s*m$/i);
  if (mMatch) return roundMm(Number(mMatch[1]) * 1000);

  const cmMatch = s.match(/^(\d+(?:\.\d+)?)\s*cm$/i);
  if (cmMatch) return roundMm(Number(cmMatch[1]) * 10);

  const mmMatch = s.match(/^(\d+(?:\.\d+)?)\s*mm$/i);
  if (mmMatch) return roundMm(Number(mmMatch[1]));

  return null;
}

/**
 * Parses architectural size pairs such as:
 * - "16'3\"x13'6\""
 * - "11' X 18'6.5\""
 * - "10'4.5\" x 9'9\""
 * - "4'X7'"
 */
export function parseDimensionPairToMm(
  input: string,
): { widthMm: number; depthMm: number } | null {
  const normalized = input
    .trim()
    .replace(/[′’]/g, "'")
    .replace(/[″”]/g, '"')
    .replace(/×/g, 'x');
  const parts = normalized.split(/\s*[xX]\s*/);
  if (parts.length < 2) return null;
  const w = parseArchitecturalDimensionToMm(parts[0]);
  const d = parseArchitecturalDimensionToMm(parts[1]);
  if (!w || !d || w <= 0 || d <= 0) return null;
  return { widthMm: w, depthMm: d };
}

