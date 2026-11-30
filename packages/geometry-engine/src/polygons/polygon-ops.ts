import polygonClipping from 'polygon-clipping';
import type { CompassDirection, Point2D } from '@orvexa/shared-types';
import { distanceBetween, rotatePoint, roundMm } from '../primitives/units.ts';

type Ring = [number, number][];
type MultiPoly = Ring[][];

export function signedPolygonAreaMm2(vertices: Point2D[]): number {
  if (vertices.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function polygonAreaMm2(vertices: Point2D[]): number {
  return Math.abs(signedPolygonAreaMm2(vertices));
}

export function ensureCounterClockwise(vertices: Point2D[]): Point2D[] {
  if (signedPolygonAreaMm2(vertices) < 0) {
    return [...vertices].reverse();
  }
  return [...vertices];
}

export function polygonPerimeterMm(vertices: Point2D[]): number {
  if (vertices.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < vertices.length; i++) {
    total += distanceBetween(vertices[i], vertices[(i + 1) % vertices.length]);
  }
  return roundMm(total);
}

export function polygonCentroid(vertices: Point2D[]): Point2D {
  if (vertices.length === 0) return { x: 0, y: 0 };
  const area = signedPolygonAreaMm2(vertices);
  if (Math.abs(area) < 1e-3) {
    const sx = vertices.reduce((acc, p) => acc + p.x, 0) / vertices.length;
    const sy = vertices.reduce((acc, p) => acc + p.y, 0) / vertices.length;
    return { x: roundMm(sx), y: roundMm(sy) };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < vertices.length; i++) {
    const p0 = vertices[i];
    const p1 = vertices[(i + 1) % vertices.length];
    const cross = p0.x * p1.y - p1.x * p0.y;
    cx += (p0.x + p1.x) * cross;
    cy += (p0.y + p1.y) * cross;
  }
  const factor = 1 / (6 * area);
  return { x: roundMm(cx * factor), y: roundMm(cy * factor) };
}

export function boundingBox(vertices: Point2D[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  widthMm: number;
  heightMm: number;
} {
  if (vertices.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, widthMm: 0, heightMm: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const v of vertices) {
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
  }
  return {
    minX: roundMm(minX),
    minY: roundMm(minY),
    maxX: roundMm(maxX),
    maxY: roundMm(maxY),
    widthMm: roundMm(maxX - minX),
    heightMm: roundMm(maxY - minY),
  };
}

function orientation(a: Point2D, b: Point2D, c: Point2D): number {
  const val = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
  if (Math.abs(val) < 1e-6) return 0;
  return val > 0 ? 1 : 2;
}

function onSegment(a: Point2D, b: Point2D, c: Point2D): boolean {
  return (
    b.x <= Math.max(a.x, c.x) + 1e-6 &&
    b.x >= Math.min(a.x, c.x) - 1e-6 &&
    b.y <= Math.max(a.y, c.y) + 1e-6 &&
    b.y >= Math.min(a.y, c.y) - 1e-6
  );
}

export function segmentsIntersect(p1: Point2D, q1: Point2D, p2: Point2D, q2: Point2D): boolean {
  const o1 = orientation(p1, q1, p2);
  const o2 = orientation(p1, q1, q2);
  const o3 = orientation(p2, q2, p1);
  const o4 = orientation(p2, q2, q1);

  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(p1, p2, q1)) return true;
  if (o2 === 0 && onSegment(p1, q2, q1)) return true;
  if (o3 === 0 && onSegment(p2, p1, q2)) return true;
  if (o4 === 0 && onSegment(p2, q1, q2)) return true;
  return false;
}

export function isPolygonSelfIntersecting(vertices: Point2D[]): boolean {
  const n = vertices.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a1 = vertices[i];
    const a2 = vertices[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent closing edge
      const b1 = vertices[j];
      const b2 = vertices[(j + 1) % n];
      if (segmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

export function isPointInPolygon(point: Point2D, polygon: Point2D[]): boolean {
  if (polygon.length < 3) return false;
  // Check boundary tolerance first (2 mm tolerance)
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (pointToSegmentDistanceMm(point, a, b) <= 2) {
      return true;
    }
  }
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointToSegmentDistanceMm(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return distanceBetween(p, a);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const proj = { x: a.x + t * dx, y: a.y + t * dy };
  return distanceBetween(p, proj);
}

function toRing(poly: Point2D[]): Ring {
  const ring: Ring = poly.map((p) => [p.x, p.y]);
  if (ring.length > 0) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      ring.push([first[0], first[1]]);
    }
  }
  return ring;
}

function fromMultiPoly(mp: MultiPoly): Point2D[] {
  if (!mp || mp.length === 0 || mp[0].length === 0) return [];
  const outer = mp[0][0];
  const pts = outer.map(([x, y]) => ({ x: roundMm(x), y: roundMm(y) }));
  if (pts.length > 1) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.abs(first.x - last.x) < 0.1 && Math.abs(first.y - last.y) < 0.1) {
      pts.pop();
    }
  }
  return pts;
}

export function intersectPolygons(a: Point2D[], b: Point2D[]): Point2D[] {
  if (a.length < 3 || b.length < 3) return [];
  const res = polygonClipping.intersection([[toRing(a)]], [[toRing(b)]]);
  return fromMultiPoly(res);
}

export function polygonsOverlap(a: Point2D[], b: Point2D[]): boolean {
  const inter = intersectPolygons(a, b);
  return polygonAreaMm2(inter) > 1000; // > 10 cm2 overlap
}

export function isPolygonContainedIn(inner: Point2D[], outer: Point2D[]): boolean {
  if (inner.length < 3 || outer.length < 3) return false;
  const diff = polygonClipping.difference([[toRing(inner)]], [[toRing(outer)]]);
  if (!diff || diff.length === 0) return true;
  const leftoverArea = diff.reduce((acc, poly) => {
    if (!poly[0]) return acc;
    const pts = poly[0].map(([x, y]) => ({ x, y }));
    return acc + polygonAreaMm2(pts);
  }, 0);
  // Allow tiny 200 mm^2 floating-point tolerance
  return leftoverArea < 200;
}

export function buildRectangularPlotVertices(widthMm: number, depthMm: number): Point2D[] {
  return [
    { x: 0, y: 0 },
    { x: roundMm(widthMm), y: 0 },
    { x: roundMm(widthMm), y: roundMm(depthMm) },
    { x: 0, y: roundMm(depthMm) },
  ];
}

export function buildTrapezoidalPlotVertices(
  frontWidthMm: number,
  rearWidthMm: number,
  leftLengthMm: number,
  rightLengthMm: number,
): { vertices: Point2D[]; warning: string | null } {
  const diff = (frontWidthMm - rearWidthMm) / 2;
  const avgDepth = (leftLengthMm + rightLengthMm) / 2;
  // Derive rear y coordinates safely using average depth if side lengths are incompatible with pure horizontal shift
  const dyLeft = Math.sqrt(Math.max(100, leftLengthMm * leftLengthMm - diff * diff));
  const dyRight = Math.sqrt(Math.max(100, rightLengthMm * rightLengthMm - diff * diff));
  const inconsistent = Math.abs(dyLeft - dyRight) > 50;
  const yLeft = Number.isFinite(dyLeft) ? roundMm(dyLeft) : roundMm(avgDepth);
  const yRight = Number.isFinite(dyRight) ? roundMm(dyRight) : roundMm(avgDepth);

  const vertices: Point2D[] = [
    { x: 0, y: 0 },
    { x: roundMm(frontWidthMm), y: 0 },
    { x: roundMm(frontWidthMm - diff), y: yRight },
    { x: roundMm(diff), y: yLeft },
  ];

  return {
    vertices,
    warning: inconsistent
      ? 'Entered left and right lengths produce a slanted rear edge; verify vertex coordinates directly.'
      : null,
  };
}

export function rotatePolygon(vertices: Point2D[], angleDeg: number): Point2D[] {
  const c = polygonCentroid(vertices);
  return vertices.map((v) => rotatePoint(v, c, angleDeg));
}

export function classifyCompassZone(
  point: Point2D,
  centroid: Point2D,
  northAngleDeg: number,
): CompassDirection {
  // Screen/CAD coords: +Y is up (North when northAngleDeg = 0), +X is East.
  const dx = point.x - centroid.x;
  const dy = point.y - centroid.y;
  // Standard compass bearing clockwise from North (0 = N, 90 = E, 180 = S, 270 = W)
  const mathAngleFromY = (Math.atan2(dx, dy) * 180) / Math.PI;
  const bearing = ((mathAngleFromY - northAngleDeg) % 360 + 360) % 360;
  const sectors: CompassDirection[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.floor(((bearing + 22.5) % 360) / 45);
  return sectors[idx];
}
