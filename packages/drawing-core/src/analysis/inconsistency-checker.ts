import {
  boundingBox,
  distanceBetween,
  polygonAreaMm2,
  sqMmToSqFt,
} from '@orvexa/geometry-engine';
import type {
  ColumnDrawingObject,
  ColumnScheduleRow,
  DoorDrawingObject,
  DrawingAnalysisReport,
  DrawingDocument,
  ExtractionInconsistency,
  FloorAreaSummary,
  LiftShaftDrawingObject,
  OpeningScheduleRow,
  PlotData,
  RoomDrawingObject,
  StaircaseDrawingObject,
  WindowDrawingObject,
} from '@orvexa/shared-types';

export const STRUCTURAL_SEPARATION_NOTICE =
  'ARCHITECTURAL COORDINATION ONLY: Column grids and shaft alignments shown here are spatial architectural references. Structural sizing, footing design, reinforcement detailing, and load calculations must be independently engineered and certified by a qualified structural engineer.';

/**
 * Deterministically analyzes multi-floor CAD drawings for:
 * - Room area vs stated room dimensions mismatches
 * - Floor room-sum vs floor bounding footprint / stated built-up area deltas
 * - Site coverage (%) and FSI
 * - Vertical alignment of staircases, lift shafts, and structural columns across floors
 * - Door/Window marking schedule & Column schedule
 *
 * NEVER silently corrects or alters geometry.
 */
export function analyzeDrawingPackage(params: {
  projectId: string;
  drawings: DrawingDocument[];
  plot: PlotData | null;
}): DrawingAnalysisReport {
  const { projectId, drawings, plot } = params;
  const sorted = [...drawings].sort((a, b) => a.floorLevel - b.floorLevel);
  const inconsistencies: ExtractionInconsistency[] = [];
  const floorSummaries: FloorAreaSummary[] = [];

  const openingMap = new Map<string, OpeningScheduleRow>();
  const columnMap = new Map<string, ColumnScheduleRow>();

  let totalRoomSumMm2 = 0;
  let totalFootprintSumMm2 = 0;
  let groundEnvelopeMm2 = 0;

  for (const doc of sorted) {
    const rooms = doc.objects.filter((o): o is RoomDrawingObject => o.type === 'room');
    const doors = doc.objects.filter((o): o is DoorDrawingObject => o.type === 'door');
    const windows = doc.objects.filter((o): o is WindowDrawingObject => o.type === 'window');
    const columns = doc.objects.filter((o): o is ColumnDrawingObject => o.type === 'column');

    let floorRoomSumMm2 = 0;
    const pts: Array<{ x: number; y: number }> = [];

    for (const r of rooms) {
      const actualPolyArea = r.polygon.length >= 3 ? Math.round(polygonAreaMm2(r.polygon)) : r.areaMm2;
      floorRoomSumMm2 += actualPolyArea;
      pts.push(...r.polygon);

      // Check stated widthMm*depthMm vs actual polygon area
      const statedProduct = Math.round(r.widthMm * r.depthMm);
      if (statedProduct > 0 && actualPolyArea > 0) {
        const diffRatio = Math.abs(statedProduct - actualPolyArea) / actualPolyArea;
        if (diffRatio > 0.035) {
          inconsistencies.push({
            id: `room-dim-mismatch-${doc.id}-${r.id}`,
            severity: 'WARNING',
            code: 'ROOM_DIMENSION_AREA_MISMATCH',
            message: `${doc.floorLabel} · ${r.name}: labeled dimensions (${sqMmToSqFt(statedProduct)} sq.ft) differ from polygon geometry (${sqMmToSqFt(actualPolyArea)} sq.ft).`,
            details: 'Review room dimensions or polygon corners manually; ORVEXA never silently alters measurements.',
          });
        }
      }
    }

    for (const o of doc.objects) {
      if (o.type === 'wall') pts.push(o.start, o.end);
    }

    const floorBox = pts.length >= 2 ? boundingBox(pts) : null;
    const footprintEnvelopeMm2 = floorBox ? Math.round(floorBox.widthMm * floorBox.heightMm) : floorRoomSumMm2;
    const roomSumSqFt = sqMmToSqFt(floorRoomSumMm2);
    const envelopeSqFt = sqMmToSqFt(footprintEnvelopeMm2);

    totalRoomSumMm2 += floorRoomSumMm2;
    totalFootprintSumMm2 += footprintEnvelopeMm2;
    if (doc.floorLevel === 0) {
      groundEnvelopeMm2 = Math.max(groundEnvelopeMm2, footprintEnvelopeMm2);
    }

    let areaDeltaSqFt: number | null = null;
    if (doc.statedBuiltUpSqFt && doc.statedBuiltUpSqFt > 0) {
      const refArea = floorRoomSumMm2 > 0 ? roomSumSqFt : envelopeSqFt;
      areaDeltaSqFt = Math.round((doc.statedBuiltUpSqFt - refArea) * 100) / 100;
      if (Math.abs(areaDeltaSqFt) > 15 && refArea > 0) {
        inconsistencies.push({
          id: `floor-stated-area-delta-${doc.id}`,
          severity: 'WARNING',
          code: 'FLOOR_STATED_VS_COMPUTED_AREA_MISMATCH',
          message: `${doc.floorLabel}: stated built-up (${doc.statedBuiltUpSqFt} sq.ft) differs from computed room sum (${refArea} sq.ft) by ${areaDeltaSqFt > 0 ? '+' : ''}${areaDeltaSqFt} sq.ft.`,
          details: 'Includes external walls, corridors, staircase/lift shaft, or unmodeled balcony/service deductions.',
        });
      }
    }

    floorSummaries.push({
      drawingId: doc.id,
      floorLevel: doc.floorLevel,
      floorLabel: doc.floorLabel,
      floorKind: doc.floorKind ?? (doc.floorLevel === 0 ? 'GROUND' : 'UPPER'),
      roomCount: rooms.length,
      roomSumAreaMm2: floorRoomSumMm2,
      roomSumAreaSqFt: roomSumSqFt,
      footprintEnvelopeMm2,
      footprintEnvelopeSqFt: envelopeSqFt,
      statedBuiltUpSqFt: doc.statedBuiltUpSqFt ?? null,
      areaDeltaSqFt,
    });

    // Opening Marking Schedule aggregation
    for (const d of doors) {
      const mark = (d.mark || `D-${Math.round(d.widthMm)}`).trim().toUpperCase();
      const key = `DOOR:${mark}:${Math.round(d.widthMm)}:${Math.round(d.heightMm ?? 2100)}`;
      const existing = openingMap.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.floors.includes(doc.floorLabel)) existing.floors.push(doc.floorLabel);
      } else {
        openingMap.set(key, {
          mark,
          kind: 'DOOR',
          widthMm: Math.round(d.widthMm),
          heightMm: Math.round(d.heightMm ?? 2100),
          sillHeightMm: 0,
          count: 1,
          floors: [doc.floorLabel],
        });
      }
    }

    for (const w of windows) {
      const mark = (w.mark || `W-${Math.round(w.widthMm)}`).trim().toUpperCase();
      const h = Math.max(300, Math.round((w.lintelHeightMm || 2100) - (w.sillHeightMm || 900)));
      const key = `WINDOW:${mark}:${Math.round(w.widthMm)}:${h}:${Math.round(w.sillHeightMm)}`;
      const existing = openingMap.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.floors.includes(doc.floorLabel)) existing.floors.push(doc.floorLabel);
      } else {
        openingMap.set(key, {
          mark,
          kind: 'WINDOW',
          widthMm: Math.round(w.widthMm),
          heightMm: h,
          sillHeightMm: Math.round(w.sillHeightMm),
          count: 1,
          floors: [doc.floorLabel],
        });
      }
    }

    for (const col of columns) {
      const mark = (col.mark || 'C1').trim().toUpperCase();
      const key = `${mark}:${Math.round(col.widthMm)}x${Math.round(col.depthMm)}`;
      const existing = columnMap.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.floors.includes(doc.floorLabel)) existing.floors.push(doc.floorLabel);
      } else {
        columnMap.set(key, {
          mark,
          widthMm: Math.round(col.widthMm),
          depthMm: Math.round(col.depthMm),
          count: 1,
          floors: [doc.floorLabel],
        });
      }
    }
  }

  // Vertical coordination checks across multi-floor buildings
  if (sorted.length > 1) {
    const baseDoc = sorted[0];
    const baseLifts = baseDoc.objects.filter((o): o is LiftShaftDrawingObject => o.type === 'lift');
    const baseStairs = baseDoc.objects.filter((o): o is StaircaseDrawingObject => o.type === 'staircase');
    const baseCols = baseDoc.objects.filter((o): o is ColumnDrawingObject => o.type === 'column');

    for (let i = 1; i < sorted.length; i++) {
      const upper = sorted[i];
      if (upper.floorKind === 'TERRACE') continue;

      const upperLifts = upper.objects.filter((o): o is LiftShaftDrawingObject => o.type === 'lift');
      if (baseLifts.length > 0) {
        if (upperLifts.length === 0) {
          inconsistencies.push({
            id: `lift-missing-${upper.id}`,
            severity: 'WARNING',
            code: 'VERTICAL_LIFT_SHAFT_MISSING',
            message: `${upper.floorLabel} is missing a coordinated lift shaft defined on ${baseDoc.floorLabel}.`,
            details: 'Lift shafts must stack continuously between served floors and head/machine room.',
          });
        } else {
          const bCenter = {
            x: baseLifts[0].origin.x + baseLifts[0].widthMm / 2,
            y: baseLifts[0].origin.y + baseLifts[0].lengthMm / 2,
          };
          const uCenter = {
            x: upperLifts[0].origin.x + upperLifts[0].widthMm / 2,
            y: upperLifts[0].origin.y + upperLifts[0].lengthMm / 2,
          };
          const shift = distanceBetween(bCenter, uCenter);
          if (shift > 150) {
            inconsistencies.push({
              id: `lift-misaligned-${upper.id}`,
              severity: 'ERROR',
              code: 'VERTICAL_LIFT_SHAFT_MISALIGNED',
              message: `${upper.floorLabel} lift shaft center is offset by ${Math.round(shift)} mm from ${baseDoc.floorLabel}.`,
              details: 'Align vertical lift shaft coordinates across all floors (tolerance <= 150 mm).',
            });
          }
        }
      }

      const upperStairs = upper.objects.filter((o): o is StaircaseDrawingObject => o.type === 'staircase');
      if (baseStairs.length > 0 && upperStairs.length > 0 && upper.floorKind !== 'HEAD_ROOM') {
        const bCenter = {
          x: baseStairs[0].origin.x + baseStairs[0].widthMm / 2,
          y: baseStairs[0].origin.y + baseStairs[0].lengthMm / 2,
        };
        const uCenter = {
          x: upperStairs[0].origin.x + upperStairs[0].widthMm / 2,
          y: upperStairs[0].origin.y + upperStairs[0].lengthMm / 2,
        };
        const shift = distanceBetween(bCenter, uCenter);
        if (shift > 300) {
          inconsistencies.push({
            id: `stair-misaligned-${upper.id}`,
            severity: 'WARNING',
            code: 'VERTICAL_STAIRCASE_MISALIGNED',
            message: `${upper.floorLabel} staircase is offset by ${Math.round(shift)} mm relative to ${baseDoc.floorLabel}.`,
            details: 'Verify intentional transfer or align staircase core vertically.',
          });
        }
      }

      if (baseCols.length > 0 && upper.floorKind !== 'HEAD_ROOM') {
        const upperCols = upper.objects.filter((o): o is ColumnDrawingObject => o.type === 'column');
        for (const bc of baseCols) {
          const aligned = upperCols.some((uc) => distanceBetween(bc.position, uc.position) <= 150);
          if (!aligned && upperCols.length > 0) {
            inconsistencies.push({
              id: `col-misaligned-${upper.id}-${bc.id}`,
              severity: 'WARNING',
              code: 'COLUMN_GRID_CONTINUITY_CHECK',
              message: `Column ${bc.mark} on ${baseDoc.floorLabel} has no matching column within 150 mm on ${upper.floorLabel}.`,
              details: 'Confirm structural floating column / termination with qualified structural engineer.',
            });
          }
        }
      }
    }
  }

  const plotAreaMm2 = plot?.validation.areaMm2 ?? 0;
  const plotAreaSqFt = sqMmToSqFt(plotAreaMm2);
  const totalBuiltUpMm2 = totalRoomSumMm2 > 0 ? totalRoomSumMm2 : totalFootprintSumMm2;
  const totalBuiltUpSqFt = sqMmToSqFt(totalBuiltUpMm2);
  const siteCoveragePercent =
    plotAreaMm2 > 0 ? Math.round((groundEnvelopeMm2 / plotAreaMm2) * 1000) / 10 : 0;
  const achievedFsi = plotAreaMm2 > 0 ? Math.round((totalBuiltUpMm2 / plotAreaMm2) * 100) / 100 : 0;

  return {
    projectId,
    plotAreaSqFt,
    totalRoomSumSqFt: sqMmToSqFt(totalRoomSumMm2),
    totalBuiltUpSqFt,
    siteCoveragePercent,
    achievedFsi,
    floors: floorSummaries,
    openingSchedule: Array.from(openingMap.values()).sort((a, b) => a.mark.localeCompare(b.mark)),
    columnSchedule: Array.from(columnMap.values()).sort((a, b) => a.mark.localeCompare(b.mark)),
    inconsistencies,
    structuralEngineeringNotice: STRUCTURAL_SEPARATION_NOTICE,
  };
}
