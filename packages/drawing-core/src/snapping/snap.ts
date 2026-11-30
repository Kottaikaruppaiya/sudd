import { distanceBetween, midpoint, roundMm } from '@orvexa/geometry-engine';
import type { DrawingObject, Point2D } from '@orvexa/shared-types';

export interface SnapOptions {
  gridSnap: boolean;
  gridSizeMm: number;
  endpointSnap: boolean;
  midpointSnap: boolean;
  orthoLock: boolean;
  anchorPoint?: Point2D | null;
  snapToleranceMm?: number;
}

export interface SnapResult {
  point: Point2D;
  snapType: 'ENDPOINT' | 'MIDPOINT' | 'ORTHO' | 'GRID' | 'FREE';
  guideLine?: { from: Point2D; to: Point2D };
}

export function snapPoint(
  raw: Point2D,
  objects: DrawingObject[],
  options: SnapOptions,
): SnapResult {
  const tol = options.snapToleranceMm ?? 250;

  if (options.endpointSnap || options.midpointSnap) {
    let bestDist = tol;
    let bestPt: Point2D | null = null;
    let bestType: 'ENDPOINT' | 'MIDPOINT' | null = null;

    for (const obj of objects) {
      const endpoints: Point2D[] = [];
      const midpoints: Point2D[] = [];

      if (obj.type === 'wall' || obj.type === 'line' || obj.type === 'dimension') {
        endpoints.push(obj.start, obj.end);
        midpoints.push(midpoint(obj.start, obj.end));
      } else if (obj.type === 'rect') {
        const p1 = { x: obj.x, y: obj.y };
        const p2 = { x: obj.x + obj.widthMm, y: obj.y };
        const p3 = { x: obj.x + obj.widthMm, y: obj.y + obj.heightMm };
        const p4 = { x: obj.x, y: obj.y + obj.heightMm };
        endpoints.push(p1, p2, p3, p4);
        midpoints.push(midpoint(p1, p2), midpoint(p2, p3), midpoint(p3, p4), midpoint(p4, p1));
      } else if (obj.type === 'polygon' || obj.type === 'polyline') {
        endpoints.push(...obj.points);
      } else if (obj.type === 'lift') {
        const p1 = obj.origin;
        const p2 = { x: obj.origin.x + obj.widthMm, y: obj.origin.y };
        const p3 = { x: obj.origin.x + obj.widthMm, y: obj.origin.y + obj.lengthMm };
        const p4 = { x: obj.origin.x, y: obj.origin.y + obj.lengthMm };
        endpoints.push(p1, p2, p3, p4);
        midpoints.push({
          x: obj.origin.x + obj.widthMm / 2,
          y: obj.origin.y + obj.lengthMm / 2,
        });
      } else if (obj.type === 'column') {
        endpoints.push(obj.position);
        midpoints.push(obj.position);
      }

      if (options.endpointSnap) {
        for (const ep of endpoints) {
          const d = distanceBetween(raw, ep);
          if (d < bestDist) {
            bestDist = d;
            bestPt = ep;
            bestType = 'ENDPOINT';
          }
        }
      }

      if (options.midpointSnap) {
        for (const mp of midpoints) {
          const d = distanceBetween(raw, mp);
          if (d < bestDist) {
            bestDist = d;
            bestPt = mp;
            bestType = 'MIDPOINT';
          }
        }
      }
    }

    if (bestPt && bestType) {
      return { point: { x: roundMm(bestPt.x), y: roundMm(bestPt.y) }, snapType: bestType };
    }
  }

  let candidate: Point2D = { x: roundMm(raw.x), y: roundMm(raw.y) };
  let snapType: SnapResult['snapType'] = 'FREE';
  let guideLine: SnapResult['guideLine'];

  if (options.orthoLock && options.anchorPoint) {
    const dx = Math.abs(raw.x - options.anchorPoint.x);
    const dy = Math.abs(raw.y - options.anchorPoint.y);
    if (dx >= dy) {
      candidate = { x: roundMm(raw.x), y: roundMm(options.anchorPoint.y) };
    } else {
      candidate = { x: roundMm(options.anchorPoint.x), y: roundMm(raw.y) };
    }
    snapType = 'ORTHO';
    guideLine = { from: options.anchorPoint, to: candidate };
  }

  if (options.gridSnap && options.gridSizeMm > 0) {
    const gx = Math.round(candidate.x / options.gridSizeMm) * options.gridSizeMm;
    const gy = Math.round(candidate.y / options.gridSizeMm) * options.gridSizeMm;
    candidate = {
      x: options.orthoLock && options.anchorPoint && Math.abs(raw.x - options.anchorPoint.x) < Math.abs(raw.y - options.anchorPoint.y)
        ? candidate.x
        : roundMm(gx),
      y: options.orthoLock && options.anchorPoint && Math.abs(raw.x - options.anchorPoint.x) >= Math.abs(raw.y - options.anchorPoint.y)
        ? candidate.y
        : roundMm(gy),
    };
    if (snapType === 'FREE') snapType = 'GRID';
  }

  return { point: candidate, snapType, guideLine };
}
