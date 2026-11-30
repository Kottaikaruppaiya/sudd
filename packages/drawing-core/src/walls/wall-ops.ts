import { distanceBetween, pointToSegmentDistanceMm, roundMm } from '@orvexa/geometry-engine';
import type { Point2D, WallDrawingObject } from '@orvexa/shared-types';

export function wallLengthMm(wall: WallDrawingObject): number {
  return distanceBetween(wall.start, wall.end);
}

export function wallAngleDeg(wall: WallDrawingObject): number {
  return Math.round(((Math.atan2(wall.end.y - wall.start.y, wall.end.x - wall.start.x) * 180) / Math.PI) * 100) / 100;
}

export function splitWallAtPoint(
  wall: WallDrawingObject,
  splitPt: Point2D,
  newIdA: string,
  newIdB: string,
): [WallDrawingObject, WallDrawingObject] | null {
  const dist = pointToSegmentDistanceMm(splitPt, wall.start, wall.end);
  if (dist > 150) return null;

  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1) return null;

  const t = Math.max(0.05, Math.min(0.95, ((splitPt.x - wall.start.x) * dx + (splitPt.y - wall.start.y) * dy) / lenSq));
  const projected: Point2D = {
    x: roundMm(wall.start.x + t * dx),
    y: roundMm(wall.start.y + t * dy),
  };

  return [
    { ...wall, id: newIdA, end: projected },
    { ...wall, id: newIdB, start: projected },
  ];
}

export function canJoinWalls(a: WallDrawingObject, b: WallDrawingObject): boolean {
  const tol = 50;
  const touches =
    distanceBetween(a.end, b.start) <= tol ||
    distanceBetween(a.start, b.end) <= tol ||
    distanceBetween(a.end, b.end) <= tol ||
    distanceBetween(a.start, b.start) <= tol;
  if (!touches) return false;
  const angA = ((wallAngleDeg(a) % 180) + 180) % 180;
  const angB = ((wallAngleDeg(b) % 180) + 180) % 180;
  return Math.abs(angA - angB) < 2 || Math.abs(Math.abs(angA - angB) - 180) < 2;
}

export function joinCollinearWalls(
  a: WallDrawingObject,
  b: WallDrawingObject,
  joinedId: string,
): WallDrawingObject | null {
  if (!canJoinWalls(a, b)) return null;
  const pts = [a.start, a.end, b.start, b.end];
  let bestPair: [Point2D, Point2D] = [pts[0], pts[1]];
  let maxD = -1;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = distanceBetween(pts[i], pts[j]);
      if (d > maxD) {
        maxD = d;
        bestPair = [pts[i], pts[j]];
      }
    }
  }
  return {
    ...a,
    id: joinedId,
    start: bestPair[0],
    end: bestPair[1],
  };
}

export function projectOpeningOntoWall(
  wall: WallDrawingObject,
  rawPos: Point2D,
): { position: Point2D; angleDeg: number } {
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1) {
    return { position: wall.start, angleDeg: 0 };
  }
  const t = Math.max(0.1, Math.min(0.9, ((rawPos.x - wall.start.x) * dx + (rawPos.y - wall.start.y) * dy) / lenSq));
  return {
    position: {
      x: roundMm(wall.start.x + t * dx),
      y: roundMm(wall.start.y + t * dy),
    },
    angleDeg: wallAngleDeg(wall),
  };
}
