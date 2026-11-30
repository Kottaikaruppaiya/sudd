import type { PlotBoundarySide, Point2D } from '@orvexa/shared-types';
import {
  boundingBox,
  ensureCounterClockwise,
  intersectPolygons,
  pointToSegmentDistanceMm,
  polygonAreaMm2,
} from '../polygons/polygon-ops.ts';
import { roundMm } from '../primitives/units.ts';

export interface SetbackEnvelopeResult {
  buildableEnvelopeMm: Point2D[];
  envelopeAreaMm2: number;
  edgeSetbacksAppliedMm: number[];
  isEnvelopeEmpty: boolean;
}

/**
 * Computes the deterministic buildable envelope by offsetting each edge of the
 * plot polygon inward by its corresponding setback distance and intersecting
 * the inward half-planes with the original plot polygon.
 */
export function computeBuildableEnvelope(
  plotVerticesRaw: Point2D[],
  edgeSetbacksMm: number[],
): SetbackEnvelopeResult {
  if (plotVerticesRaw.length < 3) {
    return {
      buildableEnvelopeMm: [],
      envelopeAreaMm2: 0,
      edgeSetbacksAppliedMm: [],
      isEnvelopeEmpty: true,
    };
  }

  const ccw = ensureCounterClockwise(plotVerticesRaw);
  const bbox = boundingBox(ccw);
  const pad = Math.max(bbox.widthMm, bbox.heightMm, 50000) * 2;

  // Start with the original plot polygon
  let currentPoly: Point2D[] = ccw;

  for (let i = 0; i < ccw.length; i++) {
    const setback = Math.max(0, edgeSetbacksMm[i] ?? 0);
    if (setback <= 0) continue;

    const a = ccw[i];
    const b = ccw[(i + 1) % ccw.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;

    // For a CCW polygon, the inward unit normal of edge (a -> b) is (-dy/len, dx/len)
    const nx = -dy / len;
    const ny = dx / len;
    const ux = dx / len;
    const uy = dy / len;

    // Offset line origin moved inward by `setback`
    const ox = a.x + nx * setback;
    const oy = a.y + ny * setback;

    // Build a huge half-plane rectangle extending inward along (nx, ny)
    const halfPlane: Point2D[] = [
      { x: roundMm(ox - ux * pad), y: roundMm(oy - uy * pad) },
      { x: roundMm(ox + ux * (len + pad)), y: roundMm(oy + uy * (len + pad)) },
      {
        x: roundMm(ox + ux * (len + pad) + nx * pad),
        y: roundMm(oy + uy * (len + pad) + ny * pad),
      },
      { x: roundMm(ox - ux * pad + nx * pad), y: roundMm(oy - uy * pad + ny * pad) },
    ];

    currentPoly = intersectPolygons(currentPoly, halfPlane);
    if (currentPoly.length < 3) {
      return {
        buildableEnvelopeMm: [],
        envelopeAreaMm2: 0,
        edgeSetbacksAppliedMm: edgeSetbacksMm,
        isEnvelopeEmpty: true,
      };
    }
  }

  const area = polygonAreaMm2(currentPoly);
  return {
    buildableEnvelopeMm: currentPoly,
    envelopeAreaMm2: Math.round(area),
    edgeSetbacksAppliedMm: edgeSetbacksMm,
    isEnvelopeEmpty: area < 1000,
  };
}

export interface EdgeClearanceCheck {
  edgeIndex: number;
  label: string;
  requiredSetbackMm: number;
  actualMinClearanceMm: number;
  shortfallMm: number;
  compliant: boolean;
}

export function measureFootprintClearances(
  plotVerticesRaw: Point2D[],
  boundarySides: PlotBoundarySide[],
  requiredEdgeSetbacksMm: number[],
  footprintVertices: Point2D[],
): EdgeClearanceCheck[] {
  const ccw = ensureCounterClockwise(plotVerticesRaw);
  const results: EdgeClearanceCheck[] = [];

  for (let i = 0; i < ccw.length; i++) {
    const a = ccw[i];
    const b = ccw[(i + 1) % ccw.length];
    const req = requiredEdgeSetbacksMm[i] ?? 0;
    const side = boundarySides.find((s) => s.edgeIndex === i);

    let minDist = Infinity;
    for (const fp of footprintVertices) {
      const d = pointToSegmentDistanceMm(fp, a, b);
      if (d < minDist) minDist = d;
    }

    const actual = Number.isFinite(minDist) ? roundMm(minDist) : 0;
    const shortfall = req > actual + 1 ? roundMm(req - actual) : 0;
    results.push({
      edgeIndex: i,
      label: side?.label ?? `Edge ${i + 1}`,
      requiredSetbackMm: req,
      actualMinClearanceMm: actual,
      shortfallMm: shortfall,
      compliant: shortfall === 0,
    });
  }
  return results;
}
