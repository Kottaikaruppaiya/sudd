import type {
  PlotBoundarySide,
  PlotGeometryValidation,
  Point2D,
  RoomDrawingObject,
  WallDrawingObject,
} from '@orvexa/shared-types';
import {
  isPolygonContainedIn,
  isPolygonSelfIntersecting,
  polygonAreaMm2,
  polygonPerimeterMm,
  polygonsOverlap,
} from '../polygons/polygon-ops.ts';
import { distanceBetween, sqMmToSqFt, sqMmToSqM } from '../primitives/units.ts';

export function validatePlotGeometry(
  verticesMm: Point2D[],
  boundarySides: PlotBoundarySide[],
): PlotGeometryValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (verticesMm.length < 3) {
    errors.push('At least 3 boundary vertices are required to form a closed plot.');
  }

  let hasImpossibleDimensions = false;
  let hasInconsistentLengths = false;

  for (let i = 0; i < verticesMm.length; i++) {
    const a = verticesMm[i];
    const b = verticesMm[(i + 1) % verticesMm.length];
    const edgeLen = distanceBetween(a, b);
    if (edgeLen < 300) {
      hasImpossibleDimensions = true;
      errors.push(`Boundary edge ${i + 1} length (${edgeLen} mm) is below minimum 300 mm.`);
    }
    const side = boundarySides.find((s) => s.edgeIndex === i);
    if (side?.enteredLengthMm && Math.abs(side.enteredLengthMm - edgeLen) > 25) {
      hasInconsistentLengths = true;
      warnings.push(
        `${side.label}: entered length (${side.enteredLengthMm} mm) differs from vertex geometry (${edgeLen} mm).`,
      );
    }
  }

  if (boundarySides.length !== verticesMm.length) {
    warnings.push(
      `Boundary classification count (${boundarySides.length}) does not match vertex count (${verticesMm.length}).`,
    );
  }

  const isSelfIntersecting = isPolygonSelfIntersecting(verticesMm);
  if (isSelfIntersecting) {
    errors.push('Plot boundary polygon is self-intersecting.');
  }

  const areaMm2 = isSelfIntersecting ? 0 : Math.round(polygonAreaMm2(verticesMm));
  if (!isSelfIntersecting && areaMm2 < 1_000_000) {
    hasImpossibleDimensions = true;
    errors.push('Calculated plot area is below 1.0 sq.m (impossible residential plot size).');
  }

  const perimeterMm = polygonPerimeterMm(verticesMm);

  return {
    isValid: errors.length === 0,
    isSelfIntersecting,
    hasImpossibleDimensions,
    hasInconsistentLengths,
    areaMm2,
    areaSqM: sqMmToSqM(areaMm2),
    areaSqFt: sqMmToSqFt(areaMm2),
    perimeterMm,
    errors,
    warnings,
  };
}

export interface DrawingGeometryCheckResult {
  isValid: boolean;
  disconnectedWallIds: string[];
  overlappingRoomPairs: [string, string][];
  outOfEnvelopeRoomIds: string[];
  invalidDimensionWallIds: string[];
}

export function validateDrawingGeometry(
  walls: WallDrawingObject[],
  rooms: RoomDrawingObject[],
  buildableEnvelopeMm: Point2D[],
): DrawingGeometryCheckResult {
  const disconnectedWallIds: string[] = [];
  const invalidDimensionWallIds: string[] = [];

  for (const wall of walls) {
    const len = distanceBetween(wall.start, wall.end);
    if (len < 150 || wall.thicknessMm < 75 || wall.thicknessMm > 600) {
      invalidDimensionWallIds.push(wall.id);
    }
    // Check if at least one endpoint connects within 25mm to another wall endpoint/segment
    if (walls.length > 1) {
      const connected = walls.some((other) => {
        if (other.id === wall.id) return false;
        return (
          distanceBetween(wall.start, other.start) <= 25 ||
          distanceBetween(wall.start, other.end) <= 25 ||
          distanceBetween(wall.end, other.start) <= 25 ||
          distanceBetween(wall.end, other.end) <= 25
        );
      });
      if (!connected) {
        disconnectedWallIds.push(wall.id);
      }
    }
  }

  const overlappingRoomPairs: [string, string][] = [];
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      if (rooms[i].floorLevel !== rooms[j].floorLevel) continue;
      if (polygonsOverlap(rooms[i].polygon, rooms[j].polygon)) {
        overlappingRoomPairs.push([rooms[i].id, rooms[j].id]);
      }
    }
  }

  const outOfEnvelopeRoomIds: string[] = [];
  if (buildableEnvelopeMm.length >= 3) {
    for (const room of rooms) {
      if (!isPolygonContainedIn(room.polygon, buildableEnvelopeMm)) {
        outOfEnvelopeRoomIds.push(room.id);
      }
    }
  }

  return {
    isValid:
      disconnectedWallIds.length === 0 &&
      overlappingRoomPairs.length === 0 &&
      outOfEnvelopeRoomIds.length === 0 &&
      invalidDimensionWallIds.length === 0,
    disconnectedWallIds,
    overlappingRoomPairs,
    outOfEnvelopeRoomIds,
    invalidDimensionWallIds,
  };
}
