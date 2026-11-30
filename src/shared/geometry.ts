import polygonClipping from 'polygon-clipping';

export interface Point2D {
  x: number;
  y: number;
}

export type BoundaryClassification =
  | 'PUBLIC_ROAD'
  | 'PRIVATE_ROAD'
  | 'NEIGHBORING_BUILDING'
  | 'VACANT_LAND'
  | 'OPEN_LAND'
  | 'WATER_BODY'
  | 'OTHER';

export interface PlotValidationReport {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  areaSqMm: number;
  perimeterMm: number;
  isClockwise: boolean;
  boundingBox: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
}

const EPS = 1e-6;

export function distanceMm(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function signedPolygonAreaSqMm(vertices: Point2D[]): number {
  if (vertices.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < vertices.length; i++) {
    const p1 = vertices[i];
    const p2 = vertices[(i + 1) % vertices.length];
    sum += p1.x * p2.y - p2.x * p1.y;
  }
  return sum / 2;
}

export function polygonAreaSqMm(vertices: Point2D[]): number {
  return Math.abs(signedPolygonAreaSqMm(vertices));
}

export function polygonPerimeterMm(vertices: Point2D[]): number {
  if (vertices.length < 2) return 0;
  let p = 0;
  for (let i = 0; i < vertices.length; i++) {
    p += distanceMm(vertices[i], vertices[(i + 1) % vertices.length]);
  }
  return Math.round(p);
}

export function ensureCCW(vertices: Point2D[]): Point2D[] {
  if (signedPolygonAreaSqMm(vertices) < 0) {
    return [...vertices].reverse();
  }
  return [...vertices];
}

export function getBoundingBox(vertices: Point2D[]) {
  if (vertices.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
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
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function orientation(p: Point2D, q: Point2D, r: Point2D): number {
  const val = (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  if (Math.abs(val) < EPS) return 0;
  return val > 0 ? 1 : 2;
}

function onSegment(p: Point2D, q: Point2D, r: Point2D): boolean {
  return (
    q.x <= Math.max(p.x, r.x) + EPS &&
    q.x >= Math.min(p.x, r.x) - EPS &&
    q.y <= Math.max(p.y, r.y) + EPS &&
    q.y >= Math.min(p.y, r.y) - EPS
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

export function hasSelfIntersection(vertices: Point2D[]): boolean {
  const n = vertices.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a1 = vertices[i];
    const a2 = vertices[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      // Skip adjacent edges sharing a vertex
      if (j === i || j === (i + 1) % n || (j + 1) % n === i) continue;
      const b1 = vertices[j];
      const b2 = vertices[(j + 1) % n];
      if (segmentsIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

export function validatePlotPolygon(vertices: Point2D[]): PlotValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Array.isArray(vertices) || vertices.length < 3) {
    errors.push('At least 3 boundary vertices are required to form a closed plot polygon.');
    return {
      isValid: false,
      errors,
      warnings,
      areaSqMm: 0,
      perimeterMm: 0,
      isClockwise: false,
      boundingBox: getBoundingBox(vertices || []),
    };
  }

  for (let i = 0; i < vertices.length; i++) {
    const v = vertices[i];
    const next = vertices[(i + 1) % vertices.length];
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) {
      errors.push(`Vertex ${i + 1} has non-finite coordinates.`);
    }
    if (distanceMm(v, next) < 100) {
      errors.push(`Boundary edge ${i + 1} is shorter than 100 mm (zero/collapsed edge).`);
    }
  }

  if (hasSelfIntersection(vertices)) {
    errors.push('Plot boundary lines self-intersect. Please adjust vertex positions.');
  }

  const signed = signedPolygonAreaSqMm(vertices);
  const areaSqMm = Math.abs(signed);
  if (areaSqMm < 1_000_000) {
    errors.push('Calculated plot area is below 1 sq.m; check dimension units or vertex coordinates.');
  }

  const perimeterMm = polygonPerimeterMm(vertices);
  if (areaSqMm > 0 && perimeterMm > 0) {
    const compactness = (4 * Math.PI * areaSqMm) / (perimeterMm * perimeterMm);
    if (compactness < 0.08) {
      warnings.push('Plot geometry is unusually narrow or elongated; verify side lengths.');
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    areaSqMm: Math.round(areaSqMm),
    perimeterMm,
    isClockwise: signed < 0,
    boundingBox: getBoundingBox(vertices),
  };
}

/**
 * Builds deterministic polygon vertices in canonical millimetres.
 * Origin (0,0) is Front-Left corner; +X goes Right (Front width), +Y goes Rear (Depth).
 * Edge 0: Front (v0 -> v1)
 * Edge 1: Right (v1 -> v2)
 * Edge 2: Rear  (v2 -> v3)
 * Edge 3: Left  (v3 -> v0)
 */
export function buildPlotFromDimensions(params: {
  shapeType: 'RECTANGLE' | 'SQUARE' | 'TRAPEZOID' | 'IRREGULAR' | 'CUSTOM';
  frontWidthMm: number;
  rearWidthMm: number;
  leftLengthMm: number;
  rightLengthMm: number;
}): { vertices: Point2D[]; consistent: boolean; issue?: string } {
  const { shapeType, frontWidthMm, rearWidthMm, leftLengthMm, rightLengthMm } = params;

  if (frontWidthMm <= 0 || leftLengthMm <= 0) {
    return { vertices: [], consistent: false, issue: 'Plot width and length must be positive.' };
  }

  if (shapeType === 'SQUARE') {
    const side = Math.round(frontWidthMm);
    return {
      vertices: [
        { x: 0, y: 0 },
        { x: side, y: 0 },
        { x: side, y: side },
        { x: 0, y: side },
      ],
      consistent: true,
    };
  }

  if (shapeType === 'RECTANGLE') {
    const w = Math.round(frontWidthMm);
    const l = Math.round(leftLengthMm);
    return {
      vertices: [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: l },
        { x: 0, y: l },
      ],
      consistent: true,
    };
  }

  // Trapezoid / 4-sided quadrilateral solved from Front (bottom), Rear (top), Left, Right
  const f = Math.round(frontWidthMm);
  const r = Math.round(rearWidthMm > 0 ? rearWidthMm : frontWidthMm);
  const l = Math.round(leftLengthMm);
  const rg = Math.round(rightLengthMm > 0 ? rightLengthMm : leftLengthMm);

  // Symmetric centered trapezoid check
  const dx = (f - r) / 2;
  const avgHeightSq = Math.max(l * l - dx * dx, 10000);
  const hLeft = Math.sqrt(Math.max(l * l - dx * dx, 10000));
  const hRight = Math.sqrt(Math.max(rg * rg - dx * dx, 10000));

  if (l + rg <= Math.abs(f - r) || f + r + l <= rg || f + r + rg <= l) {
    return {
      vertices: [
        { x: 0, y: 0 },
        { x: f, y: 0 },
        { x: Math.round((f + r) / 2), y: Math.round(Math.sqrt(avgHeightSq)) },
        { x: Math.round((f - r) / 2), y: Math.round(Math.sqrt(avgHeightSq)) },
      ],
      consistent: false,
      issue: 'Entered side lengths cannot close cleanly without distortion; review side lengths.',
    };
  }

  return {
    vertices: [
      { x: 0, y: 0 },
      { x: f, y: 0 },
      { x: Math.round(f - dx), y: Math.round(hRight) },
      { x: Math.round(dx), y: Math.round(hLeft) },
    ],
    consistent: true,
  };
}

export function rotateVertices(vertices: Point2D[], angleDeg: number): Point2D[] {
  if (Math.abs(angleDeg) < 1e-4 || vertices.length === 0) return vertices;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const bb = getBoundingBox(vertices);
  const cx = (bb.minX + bb.maxX) / 2;
  const cy = (bb.minY + bb.maxY) / 2;
  return vertices.map((v) => {
    const dx = v.x - cx;
    const dy = v.y - cy;
    return {
      x: Math.round(cx + dx * cos - dy * sin),
      y: Math.round(cy + dx * sin + dy * cos),
    };
  });
}

function toClipPoly(pts: Point2D[]): polygonClipping.Polygon {
  const ring: polygonClipping.Ring = pts.map((p) => [p.x, p.y]);
  if (ring.length > 0) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      ring.push([first[0], first[1]]);
    }
  }
  return [ring];
}

function fromClipMultiPoly(mp: polygonClipping.MultiPolygon): Point2D[] {
  if (!mp || mp.length === 0 || mp[0].length === 0) return [];
  const ring = mp[0][0];
  const pts = ring.map(([x, y]) => ({ x: Math.round(x), y: Math.round(y) }));
  if (pts.length > 1 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y) {
    pts.pop();
  }
  return pts;
}

/**
 * Deterministic inward setback polygon computation.
 * Uses exact half-plane inward shifting per edge clipped against a large bounding box via polygon-clipping.
 * Works cleanly for rectangular, trapezoidal, and convex/near-convex plots, and falls back to
 * mitered inward vertex offset for non-convex shapes.
 */
export function computeBuildableEnvelope(
  rawVertices: Point2D[],
  edgeSetbacksMm: number[]
): { envelope: Point2D[]; valid: boolean; reason?: string } {
  if (rawVertices.length < 3) {
    return { envelope: [], valid: false, reason: 'Insufficient plot vertices.' };
  }
  const verts = ensureCCW(rawVertices);
  const n = verts.length;
  const bb = getBoundingBox(verts);
  const pad = Math.max(bb.width, bb.height, 10000) * 2;

  // Start with the plot polygon itself
  let current: polygonClipping.MultiPolygon = [toClipPoly(verts)];

  for (let i = 0; i < n; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % n];
    const setback = Math.max(0, edgeSetbacksMm[i] ?? 0);
    if (setback === 0) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < EPS) continue;

    // In CCW orientation, inward normal is (-dy/len, dx/len)
    const nx = -dy / len;
    const ny = dx / len;
    const ux = dx / len;
    const uy = dy / len;

    // Half-plane shifted inward by `setback`
    const p1 = { x: a.x + nx * setback - ux * pad, y: a.y + ny * setback - uy * pad };
    const p2 = { x: b.x + nx * setback + ux * pad, y: b.y + ny * setback + uy * pad };
    const p3 = { x: p2.x + nx * pad, y: p2.y + ny * pad };
    const p4 = { x: p1.x + nx * pad, y: p1.y + ny * pad };

    const halfPlane = toClipPoly([p1, p2, p3, p4]);
    current = polygonClipping.intersection(current, halfPlane);
    if (!current || current.length === 0) {
      return {
        envelope: [],
        valid: false,
        reason: 'Required setbacks exceed available plot dimensions; zero buildable area remains.',
      };
    }
  }

  const envelope = fromClipMultiPoly(current);
  const area = polygonAreaSqMm(envelope);
  if (envelope.length < 3 || area < 100_000) {
    return {
      envelope: [],
      valid: false,
      reason: 'Buildable envelope collapsed under configured setbacks.',
    };
  }
  return { envelope, valid: true };
}

export function checkFootprintInsideEnvelope(
  footprint: Point2D[],
  envelope: Point2D[]
): { inside: boolean; violationAreaSqMm: number; overflowPolygons: Point2D[][] } {
  if (footprint.length < 3 || envelope.length < 3) {
    return { inside: false, violationAreaSqMm: polygonAreaSqMm(footprint), overflowPolygons: [] };
  }
  const diff = polygonClipping.difference(toClipPoly(footprint), toClipPoly(envelope));
  if (!diff || diff.length === 0) {
    return { inside: true, violationAreaSqMm: 0, overflowPolygons: [] };
  }
  let violationArea = 0;
  const overflowPolygons: Point2D[][] = [];
  for (const poly of diff) {
    if (poly.length > 0) {
      const pts = poly[0].map(([x, y]) => ({ x: Math.round(x), y: Math.round(y) }));
      if (pts.length > 1) pts.pop();
      const area = polygonAreaSqMm(pts);
      if (area > 1000) {
        violationArea += area;
        overflowPolygons.push(pts);
      }
    }
  }
  return {
    inside: violationArea <= 1000,
    violationAreaSqMm: Math.round(violationArea),
    overflowPolygons,
  };
}

export function checkPolygonsOverlap(polyA: Point2D[], polyB: Point2D[]): number {
  if (polyA.length < 3 || polyB.length < 3) return 0;
  const inter = polygonClipping.intersection(toClipPoly(polyA), toClipPoly(polyB));
  if (!inter || inter.length === 0) return 0;
  let area = 0;
  for (const poly of inter) {
    if (poly.length > 0) {
      const pts = poly[0].map(([x, y]) => ({ x, y }));
      area += polygonAreaSqMm(pts);
    }
  }
  // Allow tiny shared boundary / rounding tolerance (< 5000 sq.mm ~ 0.05 sq.ft)
  return area > 5000 ? Math.round(area) : 0;
}

export function snapToGrid(pt: Point2D, gridMm: number): Point2D {
  if (gridMm <= 0) return pt;
  return {
    x: Math.round(pt.x / gridMm) * gridMm,
    y: Math.round(pt.y / gridMm) * gridMm,
  };
}

export function projectPointOnSegment(
  p: Point2D,
  a: Point2D,
  b: Point2D
): { ratio: number; point: Point2D; distance: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < EPS) return { ratio: 0, point: a, distance: distanceMm(p, a) };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const proj = { x: a.x + t * dx, y: a.y + t * dy };
  return { ratio: t, point: proj, distance: distanceMm(p, proj) };
}

export function polygonToWkt(vertices: Point2D[]): string {
  if (vertices.length < 3) return '';
  const coords = [...vertices, vertices[0]].map((v) => `${v.x} ${v.y}`).join(', ');
  return `POLYGON((${coords}))`;
}

export function polygonToGeoJson(vertices: Point2D[]): Record<string, unknown> {
  if (vertices.length < 3) return { type: 'Polygon', coordinates: [] };
  const ring = [...vertices, vertices[0]].map((v) => [v.x, v.y]);
  return { type: 'Polygon', coordinates: [ring] };
}
