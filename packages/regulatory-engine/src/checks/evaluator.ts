import {
  computeBuildableEnvelope,
  isPolygonContainedIn,
  measureFootprintClearances,
  polygonAreaMm2,
  sqMmToSqM,
} from '@orvexa/geometry-engine';
import type {
  BuildingType,
  PlotBoundarySide,
  Point2D,
  RegulatoryRuleCategory,
  RegulatoryRuleRecord,
  RegulatoryRuleVersionRecord,
  SetbackValuesMm,
  ValidationIssue,
  ValidationResultData,
} from '@orvexa/shared-types';

export const MISSING_VERIFIED_RULE_MESSAGE =
  'Regulatory rule not configured or not verified for this project.';

export const CERTIFICATION_DISCLAIMER =
  'Deterministic software check only. Does not constitute government approval, CMDA/DTCP sanction, or licensed structural/architectural certification.';

export interface RegulatoryEvaluationInput {
  projectId: string;
  designAlternativeId?: string | null;
  drawingVersionId?: string | null;
  state: string;
  localAuthority: string;
  buildingType: BuildingType;
  plotVerticesMm: Point2D[];
  boundarySides: PlotBoundarySide[];
  buildingFootprintMm: Point2D[];
  totalBuiltUpAreaMm2: number;
  floorCount: number;
  buildingHeightMm: number;
  rules: RegulatoryRuleRecord[];
}

function selectActiveVerifiedRule(
  rules: RegulatoryRuleRecord[],
  state: string,
  localAuthority: string,
  buildingType: BuildingType,
  category: RegulatoryRuleCategory,
  plotAreaSqM: number,
  roadWidthMm: number | null,
): { rule: RegulatoryRuleRecord; version: RegulatoryRuleVersionRecord } | null {
  const candidates = rules.filter((r) => {
    if (r.state.toLowerCase() !== state.toLowerCase()) return false;
    if (
      localAuthority &&
      r.localAuthority &&
      !r.localAuthority.toLowerCase().includes(localAuthority.toLowerCase()) &&
      !localAuthority.toLowerCase().includes(r.localAuthority.toLowerCase())
    ) {
      return false;
    }
    if (r.buildingCategory !== 'ALL' && r.buildingCategory !== buildingType) return false;
    if (r.category !== category) return false;
    return true;
  });

  for (const rule of candidates) {
    const ver = rule.versions.find((v) => v.id === rule.activeVersionId);
    if (!ver || ver.verificationStatus !== 'VERIFIED') continue;
    const cond = ver.applicabilityConditions;
    if (cond.minPlotAreaSqM !== undefined && plotAreaSqM < cond.minPlotAreaSqM) continue;
    if (cond.maxPlotAreaSqM !== undefined && plotAreaSqM > cond.maxPlotAreaSqM) continue;
    if (
      roadWidthMm !== null &&
      cond.minRoadWidthMm !== undefined &&
      roadWidthMm < cond.minRoadWidthMm
    ) {
      continue;
    }
    if (
      roadWidthMm !== null &&
      cond.maxRoadWidthMm !== undefined &&
      roadWidthMm > cond.maxRoadWidthMm
    ) {
      continue;
    }
    return { rule, version: ver };
  }
  return null;
}

export function evaluateProjectRegulations(
  input: RegulatoryEvaluationInput,
): ValidationResultData {
  const now = new Date().toISOString();
  const plotAreaMm2 = Math.round(polygonAreaMm2(input.plotVerticesMm));
  const plotAreaSqM = sqMmToSqM(plotAreaMm2);

  const roadSides = input.boundarySides.filter((s) => s.isRoadFacing);
  const maxRoadWidthMm = roadSides.reduce<number | null>((acc, s) => {
    if (!s.road?.widthMm) return acc;
    return acc === null ? s.road.widthMm : Math.max(acc, s.road.widthMm);
  }, null);

  const frontMatch = selectActiveVerifiedRule(
    input.rules,
    input.state,
    input.localAuthority,
    input.buildingType,
    'FRONT_SETBACK',
    plotAreaSqM,
    maxRoadWidthMm,
  );
  const rearMatch = selectActiveVerifiedRule(
    input.rules,
    input.state,
    input.localAuthority,
    input.buildingType,
    'REAR_SETBACK',
    plotAreaSqM,
    maxRoadWidthMm,
  );
  const sideMatch = selectActiveVerifiedRule(
    input.rules,
    input.state,
    input.localAuthority,
    input.buildingType,
    'SIDE_SETBACK',
    plotAreaSqM,
    maxRoadWidthMm,
  );
  const coverageMatch = selectActiveVerifiedRule(
    input.rules,
    input.state,
    input.localAuthority,
    input.buildingType,
    'GROUND_COVERAGE',
    plotAreaSqM,
    maxRoadWidthMm,
  );
  const fsiMatch = selectActiveVerifiedRule(
    input.rules,
    input.state,
    input.localAuthority,
    input.buildingType,
    'FSI_FAR',
    plotAreaSqM,
    maxRoadWidthMm,
  );
  const heightMatch = selectActiveVerifiedRule(
    input.rules,
    input.state,
    input.localAuthority,
    input.buildingType,
    'BUILDING_HEIGHT',
    plotAreaSqM,
    maxRoadWidthMm,
  );
  const floorsMatch = selectActiveVerifiedRule(
    input.rules,
    input.state,
    input.localAuthority,
    input.buildingType,
    'PERMITTED_FLOORS',
    plotAreaSqM,
    maxRoadWidthMm,
  );

  const matched = [
    frontMatch,
    rearMatch,
    sideMatch,
    coverageMatch,
    fsiMatch,
    heightMatch,
    floorsMatch,
  ].filter((m): m is NonNullable<typeof m> => m !== null);

  const hasVerifiedSetbacks = Boolean(frontMatch && rearMatch && sideMatch);
  const appliedRuleSnapshots: SetbackValuesMm['appliedRuleSnapshots'] = matched.map((m) => ({
    ruleId: m.rule.id,
    code: m.rule.code,
    versionNumber: m.version.versionNumber,
    category: m.rule.category,
    valueMmOrRatio: m.version.numericValue,
    sourceDocument: m.version.sourceDocument,
    verificationStatus: m.version.verificationStatus,
  }));

  const setbacksEvaluated: SetbackValuesMm = {
    frontMm: frontMatch?.version.numericValue ?? 0,
    rearMm: rearMatch?.version.numericValue ?? 0,
    leftMm: sideMatch?.version.numericValue ?? 0,
    rightMm: sideMatch?.version.numericValue ?? 0,
    source: hasVerifiedSetbacks ? 'VERIFIED_RULES' : 'UNVERIFIED_MISSING_FALLBACK',
    appliedRuleSnapshots,
  };

  // Assign edge setbacks deterministically: road-facing sides get frontMm; opposite edge gets rearMm; others get sideMm
  const edgeCount = input.plotVerticesMm.length;
  const edgeSetbacksMm: number[] = [];
  for (let i = 0; i < edgeCount; i++) {
    const side = input.boundarySides.find((s) => s.edgeIndex === i);
    if (side?.isRoadFacing || i === 0) {
      edgeSetbacksMm.push(setbacksEvaluated.frontMm);
    } else if (edgeCount === 4 && i === 2) {
      edgeSetbacksMm.push(setbacksEvaluated.rearMm);
    } else if (edgeCount === 4 && i === 1) {
      edgeSetbacksMm.push(setbacksEvaluated.rightMm);
    } else if (edgeCount === 4 && i === 3) {
      edgeSetbacksMm.push(setbacksEvaluated.leftMm);
    } else {
      edgeSetbacksMm.push(setbacksEvaluated.leftMm);
    }
  }

  const envelopeRes = computeBuildableEnvelope(input.plotVerticesMm, edgeSetbacksMm);
  const footprintAreaMm2 = Math.round(polygonAreaMm2(input.buildingFootprintMm));
  const groundCoveragePercent =
    plotAreaMm2 > 0 ? Math.round((footprintAreaMm2 / plotAreaMm2) * 10000) / 100 : 0;
  const achievedFsi =
    plotAreaMm2 > 0 ? Math.round((input.totalBuiltUpAreaMm2 / plotAreaMm2) * 1000) / 1000 : 0;

  const issues: ValidationIssue[] = [];

  if (!hasVerifiedSetbacks) {
    issues.push({
      id: 'reg-unverified-setbacks',
      code: 'REG_UNVERIFIED',
      severity: 'WARNING',
      category: 'REGULATORY_CONFIG',
      status: 'UNVERIFIED_RULE',
      message: MISSING_VERIFIED_RULE_MESSAGE,
      details: `No verified Front/Rear/Side setback rules found for ${input.state}${input.localAuthority ? ` (${input.localAuthority})` : ''}. Configure and verify rules in Regulatory Rules before treating layout setbacks as compliant.`,
    });
  }

  if (roadSides.length === 0) {
    issues.push({
      id: 'site-no-road-facing',
      code: 'MISSING_ROAD_ACCESS',
      severity: 'WARNING',
      category: 'REGULATORY_CONFIG',
      status: 'MISSING_INFO',
      message: 'No road-facing boundary has been classified on this plot.',
      details: 'Classify at least one plot edge as Public Road or Private Road in Road & Neighbor Analysis.',
    });
  }

  if (input.buildingFootprintMm.length >= 3) {
    if (envelopeRes.isEnvelopeEmpty) {
      issues.push({
        id: 'env-empty',
        code: 'BUILDABLE_ENVELOPE_EMPTY',
        severity: 'ERROR',
        category: 'SETBACK',
        status: 'FAIL',
        message: 'Required setbacks leave zero buildable area on this plot.',
        details: 'The plot dimensions cannot accommodate the configured setbacks.',
      });
    } else if (
      hasVerifiedSetbacks &&
      !isPolygonContainedIn(input.buildingFootprintMm, envelopeRes.buildableEnvelopeMm)
    ) {
      const clearances = measureFootprintClearances(
        input.plotVerticesMm,
        input.boundarySides,
        edgeSetbacksMm,
        input.buildingFootprintMm,
      );
      for (const c of clearances) {
        if (!c.compliant) {
          issues.push({
            id: `setback-fail-edge-${c.edgeIndex}`,
            code: 'SETBACK_VIOLATION',
            severity: 'ERROR',
            category: 'SETBACK',
            status: 'FAIL',
            message: `${c.label}: Setback shortfall of ${c.shortfallMm} mm.`,
            details: `Required ${c.requiredSetbackMm} mm; actual minimum clearance is ${c.actualMinClearanceMm} mm.`,
          });
        }
      }
      if (issues.filter((x) => x.code === 'SETBACK_VIOLATION').length === 0) {
        issues.push({
          id: 'footprint-outside-envelope',
          code: 'FOOTPRINT_OUTSIDE_ENVELOPE',
          severity: 'ERROR',
          category: 'SETBACK',
          status: 'FAIL',
          message: 'Building footprint extends outside the buildable envelope.',
          details: 'Adjust walls or footprint vertices to sit within the setback boundary.',
        });
      }
    }
  }

  if (coverageMatch && groundCoveragePercent > coverageMatch.version.numericValue) {
    issues.push({
      id: 'coverage-exceeded',
      code: 'GROUND_COVERAGE_EXCEEDED',
      severity: 'ERROR',
      category: 'COVERAGE_FSI',
      status: 'FAIL',
      message: `Ground coverage ${groundCoveragePercent}% exceeds limit ${coverageMatch.version.numericValue}%.`,
      details: `Rule ${coverageMatch.rule.code} v${coverageMatch.version.versionNumber} (${coverageMatch.version.sourceDocument}).`,
    });
  }

  if (fsiMatch && achievedFsi > fsiMatch.version.numericValue) {
    issues.push({
      id: 'fsi-exceeded',
      code: 'FSI_EXCEEDED',
      severity: 'ERROR',
      category: 'COVERAGE_FSI',
      status: 'FAIL',
      message: `Achieved FSI ${achievedFsi} exceeds permitted FSI ${fsiMatch.version.numericValue}.`,
      details: `Rule ${fsiMatch.rule.code} v${fsiMatch.version.versionNumber} (${fsiMatch.version.sourceDocument}).`,
    });
  }

  if (heightMatch && input.buildingHeightMm > heightMatch.version.numericValue) {
    issues.push({
      id: 'height-exceeded',
      code: 'HEIGHT_EXCEEDED',
      severity: 'ERROR',
      category: 'HEIGHT_FLOORS',
      status: 'FAIL',
      message: `Building height ${input.buildingHeightMm} mm exceeds max ${heightMatch.version.numericValue} mm.`,
      details: `Rule ${heightMatch.rule.code} v${heightMatch.version.versionNumber}.`,
    });
  }

  if (floorsMatch && input.floorCount > floorsMatch.version.numericValue) {
    issues.push({
      id: 'floors-exceeded',
      code: 'FLOORS_EXCEEDED',
      severity: 'ERROR',
      category: 'HEIGHT_FLOORS',
      status: 'FAIL',
      message: `Floor count ${input.floorCount} exceeds permitted ${floorsMatch.version.numericValue} floors.`,
      details: `Rule ${floorsMatch.rule.code} v${floorsMatch.version.versionNumber}.`,
    });
  }

  const hasError = issues.some((i) => i.severity === 'ERROR');
  const overallStatus: ValidationResultData['overallStatus'] = hasError
    ? 'FAIL'
    : !hasVerifiedSetbacks
      ? 'UNVERIFIED_RULES'
      : input.plotVerticesMm.length < 3
        ? 'INCOMPLETE_DATA'
        : 'PASS';

  return {
    id: `val-${Date.now()}`,
    projectId: input.projectId,
    designAlternativeId: input.designAlternativeId ?? null,
    drawingVersionId: input.drawingVersionId ?? null,
    overallStatus,
    certificationDisclaimer: CERTIFICATION_DISCLAIMER,
    hasVerifiedRules: hasVerifiedSetbacks,
    missingRulesNotice: hasVerifiedSetbacks ? null : MISSING_VERIFIED_RULE_MESSAGE,
    plotAreaMm2,
    buildableEnvelopeMm: envelopeRes.buildableEnvelopeMm,
    buildingFootprintMm: input.buildingFootprintMm,
    groundCoveragePercent,
    totalBuiltUpAreaMm2: Math.round(input.totalBuiltUpAreaMm2),
    achievedFsi,
    setbacksEvaluated,
    issues,
    ruleSnapshotsUsed: appliedRuleSnapshots,
    evaluatedAt: now,
  };
}
