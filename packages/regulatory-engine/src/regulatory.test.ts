import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRectangularPlotVertices } from '@orvexa/geometry-engine';
import type { PlotBoundarySide, RegulatoryRuleRecord } from '@orvexa/shared-types';
import {
  MISSING_VERIFIED_RULE_MESSAGE,
  buildUnverifiedTamilNaduRuleTemplates,
  evaluateProjectRegulations,
} from './index.ts';

const plotSides: PlotBoundarySide[] = [
  {
    id: 's0',
    edgeIndex: 0,
    label: 'Front (South Road)',
    classification: 'PUBLIC_ROAD',
    enteredLengthMm: 12000,
    computedLengthMm: 12000,
    isRoadFacing: true,
    road: {
      widthMm: 9000,
      displayWidth: 9,
      displayUnit: 'm',
      direction: 'S',
      roadLevelOffsetMm: 0,
      hasStormwaterDrain: true,
      accessNotes: '',
    },
  },
  {
    id: 's1',
    edgeIndex: 1,
    label: 'Right',
    classification: 'NEIGHBOR_BUILDING',
    enteredLengthMm: 18000,
    computedLengthMm: 18000,
    isRoadFacing: false,
  },
  {
    id: 's2',
    edgeIndex: 2,
    label: 'Rear',
    classification: 'VACANT_LAND',
    enteredLengthMm: 12000,
    computedLengthMm: 12000,
    isRoadFacing: false,
  },
  {
    id: 's3',
    edgeIndex: 3,
    label: 'Left',
    classification: 'NEIGHBOR_BUILDING',
    enteredLengthMm: 18000,
    computedLengthMm: 18000,
    isRoadFacing: false,
  },
];

test('unverified rules emit mandatory missing-rule notice and never claim compliance', () => {
  const unverified = buildUnverifiedTamilNaduRuleTemplates(new Date().toISOString());
  const res = evaluateProjectRegulations({
    projectId: 'p1',
    state: 'Tamil Nadu',
    localAuthority: 'CMDA',
    buildingType: 'DETACHED_RESIDENTIAL',
    plotVerticesMm: buildRectangularPlotVertices(12000, 18000),
    boundarySides: plotSides,
    buildingFootprintMm: [
      { x: 2000, y: 3000 },
      { x: 10000, y: 3000 },
      { x: 10000, y: 15000 },
      { x: 2000, y: 15000 },
    ],
    totalBuiltUpAreaMm2: 192_000_000,
    floorCount: 2,
    buildingHeightMm: 6500,
    rules: unverified,
  });
  assert.equal(res.hasVerifiedRules, false);
  assert.equal(res.overallStatus, 'UNVERIFIED_RULES');
  assert.equal(res.missingRulesNotice, MISSING_VERIFIED_RULE_MESSAGE);
});

test('starter templates cover CMDA, DTCP Municipal Corporation, and DTCP Panchayat as UNVERIFIED with value 0', () => {
  const templates = buildUnverifiedTamilNaduRuleTemplates(new Date().toISOString());
  const authorities = new Set(templates.map((t) => t.localAuthority));
  assert.ok(authorities.has('CMDA (Chennai Metropolitan Development Authority)'));
  assert.ok(authorities.has('DTCP — Municipal Corporation'));
  assert.ok(authorities.has('DTCP — Town / Village Panchayat'));
  for (const rule of templates) {
    assert.equal(rule.versions[0]?.verificationStatus, 'UNVERIFIED');
    assert.equal(rule.versions[0]?.numericValue, 0);
  }
});

test('verified rules deterministically pass compliant footprint and fail violating footprint', () => {
  const makeVerifiedRule = (
    id: string,
    code: string,
    category: RegulatoryRuleRecord['category'],
    numericValue: number,
  ): RegulatoryRuleRecord => ({
    id,
    code,
    title: code,
    state: 'Tamil Nadu',
    district: 'Chennai',
    localAuthority: 'CMDA',
    jurisdiction: 'Chennai Metropolitan Area',
    category,
    buildingCategory: 'ALL',
    plotCategory: 'Residential',
    activeVersionId: `${id}-v1`,
    versions: [
      {
        id: `${id}-v1`,
        ruleId: id,
        versionNumber: 1,
        effectiveDate: '2024-01-01',
        sourceDocument: 'Verified Test Fixture',
        applicabilityConditions: {},
        formulaType: category === 'FSI_FAR' ? 'RATIO' : 'FIXED_MM',
        numericValue,
        unit: category === 'FSI_FAR' ? 'ratio' : 'mm',
        verificationStatus: 'VERIFIED',
        reviewerName: 'Super Admin',
        reviewedAt: '2024-01-02T00:00:00Z',
        notes: '',
        createdAt: '2024-01-01T00:00:00Z',
      },
    ],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
  });

  const verifiedRules = [
    makeVerifiedRule('r1', 'FSB', 'FRONT_SETBACK', 3000),
    makeVerifiedRule('r2', 'RSB', 'REAR_SETBACK', 2000),
    makeVerifiedRule('r3', 'SSB', 'SIDE_SETBACK', 1500),
    makeVerifiedRule('r4', 'FSI', 'FSI_FAR', 2.0),
  ];

  const passRes = evaluateProjectRegulations({
    projectId: 'p1',
    state: 'Tamil Nadu',
    localAuthority: 'CMDA',
    buildingType: 'DETACHED_RESIDENTIAL',
    plotVerticesMm: buildRectangularPlotVertices(12000, 18000),
    boundarySides: plotSides,
    buildingFootprintMm: [
      { x: 1500, y: 3000 },
      { x: 10500, y: 3000 },
      { x: 10500, y: 16000 },
      { x: 1500, y: 16000 },
    ],
    totalBuiltUpAreaMm2: 234_000_000,
    floorCount: 2,
    buildingHeightMm: 6500,
    rules: verifiedRules,
  });

  assert.equal(passRes.overallStatus, 'PASS');
  assert.equal(passRes.ruleSnapshotsUsed.length, 4);

  const failRes = evaluateProjectRegulations({
    projectId: 'p1',
    state: 'Tamil Nadu',
    localAuthority: 'CMDA',
    buildingType: 'DETACHED_RESIDENTIAL',
    plotVerticesMm: buildRectangularPlotVertices(12000, 18000),
    boundarySides: plotSides,
    buildingFootprintMm: [
      { x: 500, y: 1000 },
      { x: 10500, y: 1000 },
      { x: 10500, y: 16000 },
      { x: 500, y: 16000 },
    ],
    totalBuiltUpAreaMm2: 234_000_000,
    floorCount: 2,
    buildingHeightMm: 6500,
    rules: verifiedRules,
  });

  assert.equal(failRes.overallStatus, 'FAIL');
  assert.ok(failRes.issues.some((i) => i.code === 'SETBACK_VIOLATION'));
});
