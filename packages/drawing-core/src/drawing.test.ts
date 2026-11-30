import test from 'node:test';
import assert from 'node:assert/strict';
import type { DrawingDocument, WallDrawingObject } from '@orvexa/shared-types';
import {
  CommandHistory,
  computeModelSchedulesAndQuantities,
  createDefaultLayers,
  generateCrossSection,
  generateElevations,
  joinCollinearWalls,
  serializeDrawingsToDxf,
  serializeDrawingsToIfc,
  serializeSchedulesToCsv,
  snapPoint,
  splitWallAtPoint,
  validateDrawingPackageForExport,
} from './index.ts';

const baseDoc: DrawingDocument = {
  id: 'd1',
  projectId: 'p1',
  designAlternativeId: null,
  floorLevel: 0,
  floorLabel: 'Ground Floor',
  floorHeightMm: 3000,
  versionNumber: 1,
  units: 'mm',
  displayUnit: 'ft',
  scale: '1:100',
  coordinateSystem: 'CARTESIAN_MM_ORIGIN_BOTTOM_LEFT',
  layers: createDefaultLayers(),
  objects: [
    {
      id: 'w1',
      type: 'wall',
      layer: 'external-walls',
      unit: 'mm',
      start: { x: 1500, y: 3000 },
      end: { x: 10500, y: 3000 },
      thicknessMm: 230,
      isExternal: true,
    },
    {
      id: 'win1',
      type: 'window',
      layer: 'windows',
      unit: 'mm',
      hostWallId: 'w1',
      position: { x: 6000, y: 3000 },
      angleDeg: 0,
      widthMm: 1500,
      sillHeightMm: 900,
      lintelHeightMm: 2100,
    },
  ],
  updatedAt: '2026-01-01T00:00:00Z',
};

test('undo/redo command history restores exact snapshots', () => {
  const hist = new CommandHistory(baseDoc);
  const modified = { ...baseDoc, objects: baseDoc.objects.slice(0, 1) };
  hist.push(modified);
  assert.equal(hist.current.objects.length, 1);
  assert.equal(hist.canUndo, true);
  hist.undo();
  assert.equal(hist.current.objects.length, 2);
  hist.redo();
  assert.equal(hist.current.objects.length, 1);
});

test('wall split and collinear join preserve geometry', () => {
  const wall = baseDoc.objects[0] as WallDrawingObject;
  const split = splitWallAtPoint(wall, { x: 5000, y: 3000 }, 'w1a', 'w1b');
  assert.ok(split);
  assert.equal(split[0].end.x, 5000);
  const joined = joinCollinearWalls(split[0], split[1], 'w1-rejoined');
  assert.ok(joined);
  assert.equal(joined.start.x, 1500);
  assert.equal(joined.end.x, 10500);
});

test('snapping prioritizes endpoint over grid snap', () => {
  const res = snapPoint(
    { x: 1560, y: 3040 },
    baseDoc.objects,
    { gridSnap: true, gridSizeMm: 100, endpointSnap: true, midpointSnap: true, orthoLock: false },
  );
  assert.equal(res.snapType, 'ENDPOINT');
  assert.deepEqual(res.point, { x: 1500, y: 3000 });
});

test('elevations, sections, and DXF serialization derive directly from model geometry', () => {
  const elevations = generateElevations([baseDoc]);
  assert.equal(elevations.length, 4);
  assert.equal(elevations[0].levels[0].openings.length, 1);

  const section = generateCrossSection([baseDoc], 'X');
  assert.equal(section.floors.length, 1);
  assert.equal(section.floors[0].floorTopMm, 450);

  const val = validateDrawingPackageForExport([baseDoc], [
    { x: 0, y: 0 },
    { x: 12000, y: 0 },
    { x: 12000, y: 15000 },
    { x: 0, y: 15000 },
  ]);
  assert.equal(val.valid, true);

  const dxf = serializeDrawingsToDxf(
    [baseDoc],
    [
      { x: 0, y: 0 },
      { x: 12000, y: 0 },
      { x: 12000, y: 15000 },
      { x: 0, y: 15000 },
    ],
    [],
  );
  assert.ok(dxf.includes('AC1015'));
  assert.ok(dxf.includes('$INSUNITS\n70\n4'));
  assert.ok(dxf.includes('A_WALL_EXT'));
  assert.ok(dxf.endsWith('EOF\n'));
});

test('elevations exclude internal doors and perpendicular side wall openings from front facade', () => {
  const docWithInternalAndSide: DrawingDocument = {
    ...baseDoc,
    objects: [
      // Front external horizontal wall at y=1500
      {
        id: 'w-front',
        type: 'wall',
        layer: 'external-walls',
        unit: 'mm',
        start: { x: 1000, y: 1500 },
        end: { x: 8000, y: 1500 },
        thicknessMm: 230,
        isExternal: true,
      },
      // Left external vertical wall at x=1000
      {
        id: 'w-left',
        type: 'wall',
        layer: 'external-walls',
        unit: 'mm',
        start: { x: 1000, y: 1500 },
        end: { x: 1000, y: 10000 },
        thicknessMm: 230,
        isExternal: true,
      },
      // Internal partition wall close to front facade at y=1800
      {
        id: 'w-int',
        type: 'wall',
        layer: 'internal-walls',
        unit: 'mm',
        start: { x: 2000, y: 1800 },
        end: { x: 6000, y: 1800 },
        thicknessMm: 115,
        isExternal: false,
      },
      // Front exterior door
      {
        id: 'door-ext',
        type: 'door',
        layer: 'doors',
        unit: 'mm',
        hostWallId: 'w-front',
        position: { x: 3500, y: 1500 },
        angleDeg: 0,
        widthMm: 1050,
        swingDirection: 'LEFT_IN',
      },
      // Internal door near front facade (must NOT appear on exterior elevation)
      {
        id: 'door-int',
        type: 'door',
        layer: 'doors',
        unit: 'mm',
        hostWallId: 'w-int',
        position: { x: 4000, y: 1800 },
        angleDeg: 0,
        widthMm: 900,
        swingDirection: 'RIGHT_IN',
      },
      // Left side wall window near front corner (must NOT appear on FRONT elevation)
      {
        id: 'win-left',
        type: 'window',
        layer: 'windows',
        unit: 'mm',
        hostWallId: 'w-left',
        position: { x: 1000, y: 2000 },
        angleDeg: 90,
        widthMm: 1200,
        sillHeightMm: 900,
        lintelHeightMm: 2100,
      },
    ],
  };

  const elevations = generateElevations([docWithInternalAndSide]);
  const front = elevations.find((e) => e.view === 'FRONT')!;
  const left = elevations.find((e) => e.view === 'LEFT')!;
  assert.equal(front.levels[0].openings.length, 1);
  assert.equal(front.levels[0].openings[0].kind, 'DOOR');
  assert.equal(left.levels[0].openings.length, 1);
  assert.equal(left.levels[0].openings[0].kind, 'WINDOW');
});

test('schedules, area statements, quantities, CSV, and IFC derive strictly from model geometry', () => {
  const docWithRooms: DrawingDocument = {
    ...baseDoc,
    objects: [
      ...baseDoc.objects,
      {
        id: 'room1',
        type: 'room',
        layer: 'room-labels',
        unit: 'mm',
        name: 'Living Room',
        roomType: 'LIVING',
        floorLevel: 0,
        polygon: [
          { x: 1500, y: 3000 },
          { x: 6500, y: 3000 },
          { x: 6500, y: 7000 },
          { x: 1500, y: 7000 },
        ],
        areaMm2: 20_000_000,
        widthMm: 5000,
        depthMm: 4000,
      },
      {
        id: 'door1',
        type: 'door',
        layer: 'doors',
        unit: 'mm',
        hostWallId: 'w1',
        position: { x: 3000, y: 3000 },
        angleDeg: 0,
        widthMm: 1050,
        swingDirection: 'LEFT_IN',
      },
      {
        id: 'st1',
        type: 'staircase',
        layer: 'staircases',
        unit: 'mm',
        origin: { x: 7000, y: 3500 },
        widthMm: 2100,
        lengthMm: 3600,
        rotationDeg: 0,
        flightCount: 2,
        riserCount: 18,
      },
    ],
  };

  const sched = computeModelSchedulesAndQuantities([docWithRooms], null);
  assert.equal(sched.floorBreakdown.length, 1);
  assert.equal(sched.roomSchedule.length, 1);
  assert.equal(sched.roomSchedule[0].areaSqM, 20);
  assert.equal(sched.doorSchedule[0].count, 1);
  assert.equal(sched.windowSchedule[0].count, 1);
  assert.equal(sched.quantities.totalDoorsCount, 1);
  assert.equal(sched.quantities.totalWindowsCount, 1);
  assert.equal(sched.quantities.staircaseCount, 1);
  assert.ok(sched.quantities.estimatedTotalCost > sched.quantities.subtotalCivilCost);

  const csv = serializeSchedulesToCsv(sched, 'ORV-TN-TEST');
  assert.ok(csv.includes('ORV-TN-TEST'));
  assert.ok(csv.includes('Living Room'));
  assert.ok(csv.includes('PRELIMINARY QUANTITIES'));

  const ifc = serializeDrawingsToIfc({
    projectName: 'Test Villa',
    projectCode: 'ORV-TN-TEST',
    location: 'Chennai',
    drawings: [docWithRooms],
    plot: null,
  });
  assert.ok(ifc.startsWith('ISO-10303-21;'));
  assert.ok(ifc.includes("FILE_SCHEMA(('IFC2X3'))"));
  assert.ok(ifc.includes('IFCWALLSTANDARDCASE'));
  assert.ok(ifc.includes('IFCDOOR'));
  assert.ok(ifc.includes('IFCWINDOW'));
  assert.ok(ifc.includes('IFCSPACE'));
  assert.ok(ifc.includes('IFCSTAIR'));
  assert.ok(ifc.trim().endsWith('END-ISO-10303-21;'));
});
