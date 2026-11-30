import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRectangularPlotVertices,
  buildTrapezoidalPlotVertices,
  classifyCompassZone,
  computeBuildableEnvelope,
  fromMm,
  isPolygonContainedIn,
  isPolygonSelfIntersecting,
  measureFootprintClearances,
  parseArchitecturalDimensionToMm,
  parseDimensionPairToMm,
  polygonAreaMm2,
  sqMmToSqFt,
  toMm,
  validateDrawingGeometry,
  validatePlotGeometry,
} from './index.ts';

test('unit conversions between ft, in, m, cm and canonical mm are exact', () => {
  assert.equal(toMm(1, 'ft'), 304.8);
  assert.equal(toMm(40, 'ft'), 12192);
  assert.equal(toMm(1, 'in'), 25.4);
  assert.equal(toMm(12, 'm'), 12000);
  assert.equal(toMm(23, 'cm'), 230);
  assert.equal(fromMm(12192, 'ft'), 40);
});

test('30x40 ft rectangular plot calculates exact 1200 sq.ft area', () => {
  const widthMm = toMm(30, 'ft');
  const depthMm = toMm(40, 'ft');
  const poly = buildRectangularPlotVertices(widthMm, depthMm);
  const areaMm2 = polygonAreaMm2(poly);
  const sqFt = sqMmToSqFt(areaMm2);
  assert.equal(Math.round(sqFt), 1200);
});

test('self-intersecting bowtie polygon is detected as invalid', () => {
  const bowtie = [
    { x: 0, y: 0 },
    { x: 10000, y: 10000 },
    { x: 10000, y: 0 },
    { x: 0, y: 10000 },
  ];
  assert.equal(isPolygonSelfIntersecting(bowtie), true);
  const validation = validatePlotGeometry(bowtie, []);
  assert.equal(validation.isValid, false);
  assert.equal(validation.isSelfIntersecting, true);
});

test('deterministic setback offset builds exact buildable envelope on 12m x 18m plot', () => {
  const plot = buildRectangularPlotVertices(12000, 18000);
  // Front (edge 0, y=0): 3000mm, Right (edge 1): 1500mm, Rear (edge 2): 2000mm, Left (edge 3): 1500mm
  const env = computeBuildableEnvelope(plot, [3000, 1500, 2000, 1500]);
  assert.equal(env.isEnvelopeEmpty, false);
  // Expected width = 12000 - 1500 - 1500 = 9000; expected depth = 18000 - 3000 - 2000 = 13000 -> area 117,000,000 mm2
  assert.equal(Math.round(env.envelopeAreaMm2), 9000 * 13000);
});

test('footprint containment & clearance check detects setback violations', () => {
  const plot = buildRectangularPlotVertices(12000, 18000);
  const setbacks = [3000, 1500, 2000, 1500];
  const env = computeBuildableEnvelope(plot, setbacks);

  // Violating footprint extending into front setback (y=1500 instead of 3000)
  const violatingFootprint = [
    { x: 1500, y: 1500 },
    { x: 10500, y: 1500 },
    { x: 10500, y: 16000 },
    { x: 1500, y: 16000 },
  ];
  assert.equal(isPolygonContainedIn(violatingFootprint, env.buildableEnvelopeMm), false);

  const clearances = measureFootprintClearances(plot, [], setbacks, violatingFootprint);
  assert.equal(clearances[0].compliant, false);
  assert.equal(clearances[0].shortfallMm, 1500);
});

test('trapezoidal plot and compass zone classification behave deterministically', () => {
  const trap = buildTrapezoidalPlotVertices(12000, 10000, 15000, 15000);
  assert.equal(trap.vertices.length, 4);
  assert.equal(classifyCompassZone({ x: 5000, y: 10000 }, { x: 5000, y: 5000 }, 0), 'N');
  assert.equal(classifyCompassZone({ x: 10000, y: 10000 }, { x: 5000, y: 5000 }, 0), 'NE');
  assert.equal(classifyCompassZone({ x: 10000, y: 0 }, { x: 5000, y: 5000 }, 0), 'SE');
});

test('drawing geometry validator catches overlapping rooms and disconnected walls', () => {
  const res = validateDrawingGeometry(
    [
      {
        id: 'w1',
        type: 'wall',
        layer: 'external-walls',
        unit: 'mm',
        start: { x: 0, y: 0 },
        end: { x: 4000, y: 0 },
        thicknessMm: 230,
        isExternal: true,
      },
      {
        id: 'w2',
        type: 'wall',
        layer: 'internal-walls',
        unit: 'mm',
        start: { x: 9000, y: 9000 },
        end: { x: 11000, y: 9000 },
        thicknessMm: 115,
        isExternal: false,
      },
    ],
    [
      {
        id: 'r1',
        type: 'room',
        layer: 'room-labels',
        unit: 'mm',
        name: 'Living',
        roomType: 'LIVING',
        floorLevel: 0,
        polygon: buildRectangularPlotVertices(4000, 4000),
        areaMm2: 16_000_000,
        widthMm: 4000,
        depthMm: 4000,
      },
      {
        id: 'r2',
        type: 'room',
        layer: 'room-labels',
        unit: 'mm',
        name: 'Dining',
        roomType: 'DINING',
        floorLevel: 0,
        polygon: [
          { x: 2000, y: 2000 },
          { x: 6000, y: 2000 },
          { x: 6000, y: 6000 },
          { x: 2000, y: 6000 },
        ],
        areaMm2: 16_000_000,
        widthMm: 4000,
        depthMm: 4000,
      },
    ],
    buildRectangularPlotVertices(12000, 12000),
  );
  assert.equal(res.isValid, false);
  assert.equal(res.disconnectedWallIds.length, 2);
  assert.equal(res.overlappingRoomPairs.length, 1);
});

test('architectural dimension parsers decode ft/in, metric, and mixed notation without silent guessing', () => {
  const ftIn = parseArchitecturalDimensionToMm(`16'3"`);
  assert.ok(ftIn !== null);
  assert.equal(Math.round(ftIn), Math.round(16 * 304.8 + 3 * 25.4));

  const dashed = parseArchitecturalDimensionToMm(`52'-9.0"`);
  assert.ok(dashed !== null);
  assert.equal(Math.round(dashed), Math.round(52 * 304.8 + 9 * 25.4));

  const metric = parseArchitecturalDimensionToMm('6.10m');
  assert.equal(metric, 6100);

  const pair = parseDimensionPairToMm(`11' X 18'6.5"`);
  assert.ok(pair !== null);
  assert.equal(Math.round(pair.widthMm), Math.round(11 * 304.8));
  assert.equal(Math.round(pair.depthMm), Math.round(18 * 304.8 + 6.5 * 25.4));

  assert.equal(parseDimensionPairToMm('INVALID TEXT'), null);
});

