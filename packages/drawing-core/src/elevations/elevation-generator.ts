import { boundingBox } from '@orvexa/geometry-engine';
import type {
  DoorDrawingObject,
  DrawingDocument,
  ElevationViewData,
  SectionViewData,
  StaircaseDrawingObject,
  WallDrawingObject,
  WindowDrawingObject,
} from '@orvexa/shared-types';

const DEFAULT_PARAPET_MM = 900;
const DEFAULT_SLAB_THICKNESS_MM = 150;
const DEFAULT_DOOR_HEIGHT_MM = 2100;
const DEFAULT_WINDOW_HEIGHT_MM = 1200;

export function generateElevations(floorDrawings: DrawingDocument[]): ElevationViewData[] {
  const sorted = [...floorDrawings].sort((a, b) => a.floorLevel - b.floorLevel);
  const views: Array<'FRONT' | 'REAR' | 'LEFT' | 'RIGHT'> = ['FRONT', 'REAR', 'LEFT', 'RIGHT'];

  // Gather global bounding box across all floors
  const allPts = sorted.flatMap((doc) =>
    doc.objects.flatMap((o) => {
      if (o.type === 'wall') return [o.start, o.end];
      if (o.type === 'room') return o.polygon;
      return [];
    }),
  );
  const globalBox = boundingBox(allPts);

  return views.map((view) => {
    const isHorizontalView = view === 'FRONT' || view === 'REAR';
    const minCoord = isHorizontalView ? globalBox.minX : globalBox.minY;
    const totalWidthMm = Math.max(3000, isHorizontalView ? globalBox.widthMm : globalBox.heightMm);

    let currentElevMm = 450; // plinth height 450 mm above GL
    const levels: ElevationViewData['levels'] = [];

    for (const doc of sorted) {
      const floorH = doc.floorHeightMm || 3000;
      const allWalls = doc.objects.filter((o): o is WallDrawingObject => o.type === 'wall');
      const wallById = new Map(allWalls.map((w) => [w.id, w]));
      const extWalls = allWalls.filter((w) => w.isExternal);
      const doors = doc.objects.filter((o): o is DoorDrawingObject => o.type === 'door');
      const windows = doc.objects.filter((o): o is WindowDrawingObject => o.type === 'window');

      const isWallAlignedWithView = (w: WallDrawingObject) => {
        const dx = Math.abs(w.end.x - w.start.x);
        const dy = Math.abs(w.end.y - w.start.y);
        return isHorizontalView ? dx >= dy : dy > dx;
      };

      const targetFace =
        view === 'FRONT'
          ? globalBox.minY
          : view === 'REAR'
            ? globalBox.maxY
            : view === 'LEFT'
              ? globalBox.minX
              : globalBox.maxX;

      const wallSegments: { x1: number; x2: number }[] = [];
      for (const w of extWalls) {
        if (!isWallAlignedWithView(w)) continue;
        const p1 = isHorizontalView ? w.start.x - minCoord : w.start.y - minCoord;
        const p2 = isHorizontalView ? w.end.x - minCoord : w.end.y - minCoord;
        const x1 = Math.min(p1, p2);
        const x2 = Math.max(p1, p2);
        if (x2 - x1 > 100) {
          wallSegments.push({ x1, x2 });
        }
      }

      const isOpeningVisibleOnView = (
        hostWallId: string | null,
        position: { x: number; y: number },
        angleDeg: number,
      ): boolean => {
        if (hostWallId) {
          const hostWall = wallById.get(hostWallId);
          if (!hostWall || !hostWall.isExternal) return false;
          if (!isWallAlignedWithView(hostWall)) return false;
          const wallMidDepth = isHorizontalView
            ? (hostWall.start.y + hostWall.end.y) / 2
            : (hostWall.start.x + hostWall.end.x) / 2;
          return Math.abs(wallMidDepth - targetFace) <= 1500;
        }
        // Fallback for unhosted manual CAD openings: match orientation and facade proximity
        const normAngle = ((angleDeg % 180) + 180) % 180;
        const looksHorizontal = normAngle < 45 || normAngle > 135;
        if (isHorizontalView !== looksHorizontal) return false;
        const depthCoord = isHorizontalView ? position.y : position.x;
        return Math.abs(depthCoord - targetFace) <= 600;
      };

      const openings: ElevationViewData['levels'][number]['openings'] = [];
      for (const d of doors) {
        if (!isOpeningVisibleOnView(d.hostWallId, d.position, d.angleDeg)) continue;
        const pos = isHorizontalView ? d.position.x - minCoord : d.position.y - minCoord;
        openings.push({
          kind: 'DOOR',
          x: Math.max(0, pos - d.widthMm / 2),
          width: d.widthMm,
          sillOffsetMm: 0,
          heightMm: Math.min(DEFAULT_DOOR_HEIGHT_MM, floorH - DEFAULT_SLAB_THICKNESS_MM),
        });
      }

      for (const win of windows) {
        if (!isOpeningVisibleOnView(win.hostWallId, win.position, win.angleDeg)) continue;
        const pos = isHorizontalView ? win.position.x - minCoord : win.position.y - minCoord;
        const sill = win.sillHeightMm || 900;
        const winH = (win.lintelHeightMm || 2100) - sill || DEFAULT_WINDOW_HEIGHT_MM;
        openings.push({
          kind: 'WINDOW',
          x: Math.max(0, pos - win.widthMm / 2),
          width: win.widthMm,
          sillOffsetMm: sill,
          heightMm: Math.min(winH, floorH - sill),
        });
      }

      levels.push({
        floorLevel: doc.floorLevel,
        label: doc.floorLabel,
        baseElevationMm: currentElevMm,
        topElevationMm: currentElevMm + floorH,
        wallSegments: wallSegments.length > 0 ? wallSegments : [{ x1: 0, x2: totalWidthMm }],
        openings,
      });

      currentElevMm += floorH;
    }

    return {
      view,
      totalWidthMm,
      totalHeightMm: currentElevMm + DEFAULT_PARAPET_MM,
      levels,
      parapetHeightMm: DEFAULT_PARAPET_MM,
    };
  });
}

export function generateCrossSection(
  floorDrawings: DrawingDocument[],
  cutAxis: 'X' | 'Y' = 'X',
): SectionViewData {
  const sorted = [...floorDrawings].sort((a, b) => a.floorLevel - b.floorLevel);
  const allPts = sorted.flatMap((doc) =>
    doc.objects.flatMap((o) => {
      if (o.type === 'wall') return [o.start, o.end];
      if (o.type === 'room') return o.polygon;
      return [];
    }),
  );
  const box = boundingBox(allPts);
  const cutCoord = cutAxis === 'X' ? box.minY + box.heightMm / 2 : box.minX + box.widthMm / 2;
  const minSpan = cutAxis === 'X' ? box.minX : box.minY;
  const totalWidthMm = Math.max(3000, cutAxis === 'X' ? box.widthMm : box.heightMm);

  let currentBaseMm = 450; // Plinth +450 mm above ground level
  const floors: SectionViewData['floors'] = [];

  for (const doc of sorted) {
    const floorH = doc.floorHeightMm || 3000;
    const walls = doc.objects.filter((o): o is WallDrawingObject => o.type === 'wall');
    const stairs = doc.objects.filter((o): o is StaircaseDrawingObject => o.type === 'staircase');

    const cutWalls: { positionMm: number; thicknessMm: number }[] = [];
    for (const w of walls) {
      if (cutAxis === 'X') {
        const minY = Math.min(w.start.y, w.end.y);
        const maxY = Math.max(w.start.y, w.end.y);
        if (cutCoord >= minY - 50 && cutCoord <= maxY + 50 && Math.abs(w.end.x - w.start.x) < 250) {
          cutWalls.push({ positionMm: w.start.x - minSpan, thicknessMm: w.thicknessMm });
        }
      } else {
        const minX = Math.min(w.start.x, w.end.x);
        const maxX = Math.max(w.start.x, w.end.x);
        if (cutCoord >= minX - 50 && cutCoord <= maxX + 50 && Math.abs(w.end.y - w.start.y) < 250) {
          cutWalls.push({ positionMm: w.start.y - minSpan, thicknessMm: w.thicknessMm });
        }
      }
    }

    floors.push({
      floorLevel: doc.floorLevel,
      label: doc.floorLabel,
      slabBottomMm: currentBaseMm - DEFAULT_SLAB_THICKNESS_MM,
      floorTopMm: currentBaseMm,
      clearHeightMm: floorH - DEFAULT_SLAB_THICKNESS_MM,
      cutWalls,
      hasStaircaseCut: stairs.length > 0,
    });

    currentBaseMm += floorH;
  }

  return {
    label: `Section ${cutAxis}-${cutAxis}'`,
    cutAxis,
    cutCoordinateMm: Math.round(cutCoord),
    totalWidthMm,
    totalHeightMm: currentBaseMm + DEFAULT_PARAPET_MM,
    groundLevelMm: 0,
    floors,
    roofSlabTopMm: currentBaseMm,
    parapetTopMm: currentBaseMm + DEFAULT_PARAPET_MM,
  };
}
