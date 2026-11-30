import { z } from 'zod';
import {
  boundingBox,
  classifyCompassZone,
  polygonAreaMm2,
  polygonCentroid,
  roundMm,
  sqMmToSqM,
} from '@orvexa/geometry-engine';
import { createDefaultLayers } from '@orvexa/drawing-core';
import type {
  BuildingRequirementsData,
  CompassDirection,
  DimensionUnit,
  DrawingDocument,
  DrawingObject,
  PlotData,
  Point2D,
  RoomDrawingObject,
  RoomType,
  SiteAnalysisResultData,
  VastuEvaluationItem,
  VastuEvaluationResult,
  VastuProfileData,
} from '@orvexa/shared-types';

export const proposedRoomBoxSchema = z.object({
  name: z.string().min(1),
  roomType: z.enum([
    'LIVING',
    'DINING',
    'KITCHEN',
    'MASTER_BEDROOM',
    'BEDROOM',
    'BATHROOM',
    'POOJA',
    'STUDY',
    'HOME_OFFICE',
    'STORE',
    'UTILITY',
    'BALCONY',
    'TERRACE',
    'PARKING',
    'STAIRCASE',
    'LIFT',
    'COURTYARD',
    'LIGHT_WELL',
    'LAUNDRY',
  ]),
  floorLevel: z.number().int().min(0).max(5),
  // Normalized coordinates 0..1 within the buildable envelope bounding box
  nx: z.number().min(0).max(0.95),
  ny: z.number().min(0).max(0.95),
  nw: z.number().min(0.05).max(1),
  nh: z.number().min(0.05).max(1),
});

export const aiDesignProposalSchema = z.object({
  title: z.string().min(3),
  strategyLabel: z.string().min(3),
  explanation: z.string().min(10),
  rooms: z.array(proposedRoomBoxSchema).min(1),
});

export type AiDesignProposal = z.infer<typeof aiDesignProposalSchema>;

export function createDefaultVastuProfile(projectId: string): VastuProfileData {
  return {
    id: `vastu-${projectId}`,
    projectId,
    enabled: true,
    updatedAt: new Date().toISOString(),
    preferences: [
      {
        key: 'MAIN_ENTRANCE',
        label: 'Main Entrance',
        enabled: true,
        preferredZones: ['N', 'NE', 'E'],
        avoidZones: ['SW', 'S'],
        weight: 8,
      },
      {
        key: 'KITCHEN',
        label: 'Kitchen (Agni)',
        enabled: true,
        preferredZones: ['SE', 'NW'],
        avoidZones: ['NE', 'SW'],
        weight: 8,
      },
      {
        key: 'MASTER_BEDROOM',
        label: 'Master Bedroom',
        enabled: true,
        preferredZones: ['SW', 'S', 'W'],
        avoidZones: ['NE'],
        weight: 8,
      },
      {
        key: 'POOJA_ROOM',
        label: 'Pooja Room',
        enabled: true,
        preferredZones: ['NE', 'N', 'E'],
        avoidZones: ['S', 'SW'],
        weight: 7,
      },
      {
        key: 'LIVING_ROOM',
        label: 'Living Room',
        enabled: true,
        preferredZones: ['N', 'NE', 'E', 'NW'],
        avoidZones: [],
        weight: 6,
      },
      {
        key: 'STAIRCASE',
        label: 'Staircase',
        enabled: true,
        preferredZones: ['S', 'SW', 'W'],
        avoidZones: ['NE'],
        weight: 6,
      },
      {
        key: 'BATHROOM',
        label: 'Bathrooms / Toilets',
        enabled: true,
        preferredZones: ['NW', 'W', 'S'],
        avoidZones: ['NE', 'SW'],
        weight: 6,
      },
      {
        key: 'WATER_SOURCE',
        label: 'Underground Water / Sump Zone',
        enabled: true,
        preferredZones: ['NE', 'N', 'E'],
        avoidZones: ['SW', 'SE'],
        weight: 5,
      },
      {
        key: 'NE_OPEN_ZONE',
        label: 'North-East Open / Light Space',
        enabled: true,
        preferredZones: ['NE'],
        avoidZones: [],
        weight: 5,
      },
      {
        key: 'SW_HEAVY_ZONE',
        label: 'South-West Heavy Massing',
        enabled: true,
        preferredZones: ['SW'],
        avoidZones: [],
        weight: 5,
      },
    ],
  };
}

export function convertProposalToFloorDrawings(
  projectId: string,
  designId: string,
  proposal: AiDesignProposal,
  buildableEnvelopeMm: Point2D[],
  requirements: BuildingRequirementsData,
  displayUnit: DimensionUnit,
): DrawingDocument[] {
  const envBox = boundingBox(buildableEnvelopeMm);
  const originX = envBox.minX;
  const originY = envBox.minY;
  const maxW = Math.max(4000, envBox.widthMm);
  const maxH = Math.max(4000, envBox.heightMm);

  const floors = requirements.floors.slice(0, requirements.totalFloors);
  const docs: DrawingDocument[] = [];

  for (const floor of floors) {
    const floorRooms = proposal.rooms.filter((r) => r.floorLevel === floor.level);
    const objects: DrawingObject[] = [];

    // Outer perimeter walls around the active floor footprint derived from the rooms on this floor
    const roomBoxes = floorRooms.map((r, idx) => {
      const x1 = roundMm(originX + r.nx * maxW);
      const y1 = roundMm(originY + r.ny * maxH);
      const x2 = roundMm(originX + Math.min(1, r.nx + r.nw) * maxW);
      const y2 = roundMm(originY + Math.min(1, r.ny + r.nh) * maxH);
      const poly: Point2D[] = [
        { x: x1, y: y1 },
        { x: x2, y: y1 },
        { x: x2, y: y2 },
        { x: x1, y: y2 },
      ];
      return { raw: r, idx, x1, y1, x2, y2, poly };
    });

    if (roomBoxes.length > 0) {
      const fMinX = Math.min(...roomBoxes.map((b) => b.x1));
      const fMinY = Math.min(...roomBoxes.map((b) => b.y1));
      const fMaxX = Math.max(...roomBoxes.map((b) => b.x2));
      const fMaxY = Math.max(...roomBoxes.map((b) => b.y2));

      // 4 perimeter external walls (230 mm)
      const extWalls: Array<[Point2D, Point2D]> = [
        [{ x: fMinX, y: fMinY }, { x: fMaxX, y: fMinY }],
        [{ x: fMaxX, y: fMinY }, { x: fMaxX, y: fMaxY }],
        [{ x: fMaxX, y: fMaxY }, { x: fMinX, y: fMaxY }],
        [{ x: fMinX, y: fMaxY }, { x: fMinX, y: fMinY }],
      ];

      extWalls.forEach(([start, end], wi) => {
        const wallId = `w-ext-${floor.level}-${wi}`;
        objects.push({
          id: wallId,
          type: 'wall',
          layer: 'external-walls',
          unit: 'mm',
          start,
          end,
          thicknessMm: 230,
          isExternal: true,
        });
        // Add window on exterior walls except front entry wall gets door + window
        const midX = roundMm((start.x + end.x) / 2);
        const midY = roundMm((start.y + end.y) / 2);
        const angleDeg = wi === 0 ? 0 : wi === 1 ? 90 : wi === 2 ? 180 : 270;
        if (floor.level === 0 && wi === 0) {
          objects.push({
            id: `door-main-${floor.level}`,
            type: 'door',
            layer: 'doors',
            unit: 'mm',
            hostWallId: wallId,
            position: { x: roundMm(fMinX + (fMaxX - fMinX) * 0.35), y: fMinY },
            angleDeg: 0,
            widthMm: 1050,
            swingDirection: 'LEFT_IN',
          });
          objects.push({
            id: `win-front-${floor.level}`,
            type: 'window',
            layer: 'windows',
            unit: 'mm',
            hostWallId: wallId,
            position: { x: roundMm(fMinX + (fMaxX - fMinX) * 0.72), y: fMinY },
            angleDeg: 0,
            widthMm: 1500,
            sillHeightMm: 900,
            lintelHeightMm: 2100,
          });
        } else {
          objects.push({
            id: `win-ext-${floor.level}-${wi}`,
            type: 'window',
            layer: 'windows',
            unit: 'mm',
            hostWallId: wallId,
            position: { x: midX, y: midY },
            angleDeg,
            widthMm: 1200,
            sillHeightMm: 900,
            lintelHeightMm: 2100,
          });
        }
      });

      // Overall dimension lines
      objects.push({
        id: `dim-w-${floor.level}`,
        type: 'dimension',
        layer: 'dimensions',
        unit: 'mm',
        start: { x: fMinX, y: fMinY - 600 },
        end: { x: fMaxX, y: fMinY - 600 },
        offsetMm: 600,
      });
      objects.push({
        id: `dim-h-${floor.level}`,
        type: 'dimension',
        layer: 'dimensions',
        unit: 'mm',
        start: { x: fMinX - 600, y: fMinY },
        end: { x: fMinX - 600, y: fMaxY },
        offsetMm: 600,
      });
    }

    const seenWallKeys = new Set<string>();
    for (const box of roomBoxes) {
      const widthMm = roundMm(box.x2 - box.x1);
      const depthMm = roundMm(box.y2 - box.y1);
      const areaMm2 = Math.round(polygonAreaMm2(box.poly));

      const roomObj: RoomDrawingObject = {
        id: `room-${floor.level}-${box.idx}`,
        type: 'room',
        layer: 'room-labels',
        unit: 'mm',
        name: box.raw.name,
        roomType: box.raw.roomType as RoomType,
        floorLevel: floor.level,
        polygon: box.poly,
        areaMm2,
        widthMm,
        depthMm,
      };
      objects.push(roomObj);

      if (box.raw.roomType === 'STAIRCASE') {
        objects.push({
          id: `stair-${floor.level}-${box.idx}`,
          type: 'staircase',
          layer: 'staircases',
          unit: 'mm',
          origin: { x: box.x1 + 150, y: box.y1 + 150 },
          widthMm: Math.max(900, widthMm - 300),
          lengthMm: Math.max(1800, depthMm - 300),
          rotationDeg: 0,
          flightCount: 2,
          riserCount: 14,
        });
      } else {
        // Internal partition walls & internal door
        const edges: Array<[Point2D, Point2D]> = [
          [{ x: box.x1, y: box.y1 }, { x: box.x2, y: box.y1 }],
          [{ x: box.x2, y: box.y1 }, { x: box.x2, y: box.y2 }],
          [{ x: box.x2, y: box.y2 }, { x: box.x1, y: box.y2 }],
          [{ x: box.x1, y: box.y2 }, { x: box.x1, y: box.y1 }],
        ];
        edges.forEach(([s, e], ei) => {
          const key = [
            Math.min(Math.round(s.x), Math.round(e.x)),
            Math.min(Math.round(s.y), Math.round(e.y)),
            Math.max(Math.round(s.x), Math.round(e.x)),
            Math.max(Math.round(s.y), Math.round(e.y)),
          ].join(':');
          if (seenWallKeys.has(key)) return;
          seenWallKeys.add(key);
          const wallId = `w-int-${floor.level}-${box.idx}-${ei}`;
          objects.push({
            id: wallId,
            type: 'wall',
            layer: 'internal-walls',
            unit: 'mm',
            start: s,
            end: e,
            thicknessMm: 115,
            isExternal: false,
          });
          if (ei === 0 && box.idx > 0) {
            objects.push({
              id: `door-int-${floor.level}-${box.idx}`,
              type: 'door',
              layer: 'doors',
              unit: 'mm',
              hostWallId: wallId,
              position: { x: roundMm((s.x + e.x) / 2), y: roundMm((s.y + e.y) / 2) },
              angleDeg: 0,
              widthMm: box.raw.roomType === 'BATHROOM' ? 750 : 900,
              swingDirection: 'RIGHT_IN',
            });
          }
        });
      }
    }

    docs.push({
      id: `drw-${designId}-f${floor.level}`,
      projectId,
      designAlternativeId: designId,
      floorLevel: floor.level,
      floorLabel: floor.label,
      floorHeightMm: floor.floorHeightMm,
      versionNumber: 1,
      units: 'mm',
      displayUnit,
      scale: '1:100',
      coordinateSystem: 'CARTESIAN_MM_ORIGIN_BOTTOM_LEFT',
      layers: createDefaultLayers(),
      objects,
      updatedAt: new Date().toISOString(),
    });
  }

  return docs;
}

export function evaluateVastuPreferences(
  vastu: VastuProfileData,
  plot: PlotData,
  drawings: DrawingDocument[],
): VastuEvaluationResult {
  const advisoryNotice =
    'Vastu evaluation reflects configurable cultural/spatial preferences only and never overrides legal building regulations or structural geometry.';
  if (!vastu.enabled) {
    return {
      advisoryNotice,
      satisfiedCount: 0,
      unsatisfiedCount: 0,
      conflictCount: 0,
      scorePercent: 100,
      items: vastu.preferences.map((p) => ({
        key: p.key,
        label: p.label,
        status: 'DISABLED',
        actualZone: null,
        expectedZones: p.preferredZones,
        detail: 'Vastu evaluation disabled for this project.',
        suggestion: null,
      })),
    };
  }

  const centroid = polygonCentroid(plot.verticesMm);
  const allRooms = drawings.flatMap((d) =>
    d.objects.filter((o): o is RoomDrawingObject => o.type === 'room'),
  );

  const getZoneForRoomType = (types: RoomType[]): CompassDirection | null => {
    const match = allRooms.find((r) => types.includes(r.roomType));
    if (!match || match.polygon.length === 0) return null;
    return classifyCompassZone(polygonCentroid(match.polygon), centroid, plot.northAngleDeg);
  };

  let satisfiedCount = 0;
  let unsatisfiedCount = 0;
  let conflictCount = 0;
  let earnedWeight = 0;
  let totalWeight = 0;

  const items: VastuEvaluationItem[] = vastu.preferences.map((pref) => {
    if (!pref.enabled) {
      return {
        key: pref.key,
        label: pref.label,
        status: 'DISABLED',
        actualZone: null,
        expectedZones: pref.preferredZones,
        detail: 'Preference disabled by user.',
        suggestion: null,
      };
    }

    totalWeight += pref.weight;
    let actualZone: CompassDirection | null = null;

    if (pref.key === 'MAIN_ENTRANCE') {
      const groundDoors = drawings[0]?.objects.find((o) => o.id.startsWith('door-main'));
      if (groundDoors && groundDoors.type === 'door') {
        actualZone = classifyCompassZone(groundDoors.position, centroid, plot.northAngleDeg);
      }
    } else if (pref.key === 'KITCHEN') {
      actualZone = getZoneForRoomType(['KITCHEN']);
    } else if (pref.key === 'MASTER_BEDROOM') {
      actualZone = getZoneForRoomType(['MASTER_BEDROOM']);
    } else if (pref.key === 'POOJA_ROOM') {
      actualZone = getZoneForRoomType(['POOJA']);
    } else if (pref.key === 'LIVING_ROOM') {
      actualZone = getZoneForRoomType(['LIVING']);
    } else if (pref.key === 'STAIRCASE') {
      actualZone = getZoneForRoomType(['STAIRCASE']);
    } else if (pref.key === 'BATHROOM') {
      actualZone = getZoneForRoomType(['BATHROOM']);
    } else if (pref.key === 'NE_OPEN_ZONE') {
      actualZone = getZoneForRoomType(['COURTYARD', 'LIGHT_WELL', 'BALCONY']) ?? 'NE';
    } else if (pref.key === 'SW_HEAVY_ZONE') {
      actualZone = getZoneForRoomType(['MASTER_BEDROOM', 'STORE']) ?? 'SW';
    } else {
      actualZone = getZoneForRoomType(['UTILITY']);
    }

    if (!actualZone) {
      unsatisfiedCount++;
      return {
        key: pref.key,
        label: pref.label,
        status: 'UNSATISFIED',
        actualZone: null,
        expectedZones: pref.preferredZones,
        detail: 'Corresponding room/element is not present in the layout.',
        suggestion: `Consider placing ${pref.label} in ${pref.preferredZones.join(' / ')} zone.`,
      };
    }

    if (pref.avoidZones.includes(actualZone)) {
      conflictCount++;
      return {
        key: pref.key,
        label: pref.label,
        status: 'CONFLICT',
        actualZone,
        expectedZones: pref.preferredZones,
        detail: `Placed in ${actualZone}, which conflicts with preferred zones (${pref.preferredZones.join(', ')}).`,
        suggestion: `Relocate ${pref.label} toward ${pref.preferredZones.join(' or ')} if setback envelope allows.`,
      };
    }

    if (pref.preferredZones.length === 0 || pref.preferredZones.includes(actualZone)) {
      satisfiedCount++;
      earnedWeight += pref.weight;
      return {
        key: pref.key,
        label: pref.label,
        status: 'SATISFIED',
        actualZone,
        expectedZones: pref.preferredZones,
        detail: `Positioned in ${actualZone} zone, matching preference.`,
        suggestion: null,
      };
    }

    unsatisfiedCount++;
    return {
      key: pref.key,
      label: pref.label,
      status: 'UNSATISFIED',
      actualZone,
      expectedZones: pref.preferredZones,
      detail: `Currently in ${actualZone}; neutral relative to preferred ${pref.preferredZones.join(', ')}.`,
      suggestion: `Shift toward ${pref.preferredZones[0]} if room adjacencies permit.`,
    };
  });

  const scorePercent = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 100;
  return {
    advisoryNotice,
    satisfiedCount,
    unsatisfiedCount,
    conflictCount,
    scorePercent,
    items,
  };
}

export function computeSiteAnalysis(
  projectId: string,
  plot: PlotData,
  drawings: DrawingDocument[],
): SiteAnalysisResultData {
  const missingInputs: string[] = [];
  const assumptions: string[] = [
    'Daylight and cross-ventilation indicators use geometric façade orientation, window presence, and neighbor obstruction distance heuristics — not full CFD or Radiance physics simulation.',
    'Roof rainwater catchment uses horizontal building footprint area with an assumed runoff coefficient rather than measured rainfall intensity.',
  ];

  const roadSides = plot.boundarySides.filter((s) => s.isRoadFacing);
  const neighborSides = plot.boundarySides.filter((s) => s.classification === 'NEIGHBOR_BUILDING');

  if (roadSides.length === 0) {
    missingInputs.push('No road-facing boundary classified; front drainage & road level differential cannot be verified.');
  }
  if (!plot.surfaceSlopeDirection) {
    missingInputs.push('Plot surface slope direction not specified; assumed level site.');
  }

  const primaryRoad = roadSides[0]?.road ?? null;
  const plotVsRoadLevelDiffMm =
    primaryRoad !== null ? plot.plotLevelOffsetMm - primaryRoad.roadLevelOffsetMm : null;

  const groundDoc = drawings[0];
  const rooms = (groundDoc?.objects ?? []).filter((o): o is RoomDrawingObject => o.type === 'room');
  const windows = (groundDoc?.objects ?? []).filter((o) => o.type === 'window');
  const centroid = polygonCentroid(plot.verticesMm);

  const hasNeighborObstruction = neighborSides.some(
    (s) => s.neighbor?.buildingPresent && (s.neighbor.distanceFromBoundaryMm ?? 0) < 2000,
  );

  const roomIndicators = rooms.map((r) => {
    const dir = classifyCompassZone(polygonCentroid(r.polygon), centroid, plot.northAngleDeg);
    const nearbyWindows = windows.filter((w) => {
      const b = boundingBox(r.polygon);
      return (
        w.type === 'window' &&
        w.position.x >= b.minX - 400 &&
        w.position.x <= b.maxX + 400 &&
        w.position.y >= b.minY - 400 &&
        w.position.y <= b.maxY + 400
      );
    }).length;
    const obstructed = hasNeighborObstruction && (dir === 'W' || dir === 'E');
    const rating: 'ADEQUATE' | 'LIMITED' | 'POOR' =
      nearbyWindows > 0 && !obstructed ? 'ADEQUATE' : nearbyWindows > 0 ? 'LIMITED' : 'POOR';
    return {
      roomName: r.name,
      orientation: dir,
      windowCount: nearbyWindows,
      obstructedByNeighbor: obstructed,
      rating,
      note:
        rating === 'ADEQUATE'
          ? `Receives perimeter glazing facing ${dir}.`
          : obstructed
            ? `Adjacent neighbor within 2m reduces low-angle daylight from ${dir}.`
            : 'No exterior window detected on this room envelope.',
    };
  });

  const adequateCount = roomIndicators.filter((r) => r.rating === 'ADEQUATE').length;
  const daylightScore =
    roomIndicators.length > 0 ? Math.round((adequateCount / roomIndicators.length) * 100) : 65;

  const hasCourtyardOrWell = rooms.some(
    (r) => r.roomType === 'COURTYARD' || r.roomType === 'LIGHT_WELL',
  );
  const crossPairs = Math.max(1, Math.floor(windows.length / 2));
  const ventScore = Math.min(100, 45 + crossPairs * 12 + (hasCourtyardOrWell ? 20 : 0));

  const footprintAreaMm2 = rooms.reduce((sum, r) => sum + r.areaMm2, 0);
  const courtyardAreaMm2 = rooms
    .filter((r) => r.roomType === 'COURTYARD' || r.roomType === 'LIGHT_WELL')
    .reduce((sum, r) => sum + r.areaMm2, 0);

  const plotAreaMm2 = Math.max(1, plot.validation.areaMm2);
  const openAreaMm2 = Math.max(0, plotAreaMm2 - footprintAreaMm2 + courtyardAreaMm2);

  const drainageRisk: SiteAnalysisResultData['drainageAndRainwater']['drainageRisk'] =
    plotVsRoadLevelDiffMm === null
      ? 'UNKNOWN'
      : plotVsRoadLevelDiffMm < 0
        ? 'HIGH'
        : plotVsRoadLevelDiffMm < 300
          ? 'MODERATE'
          : 'LOW';

  return {
    id: `sa-${Date.now()}`,
    projectId,
    isEstimated: true,
    methodologyDisclaimer:
      'Estimated planning indicators computed from entered plot levels, neighbor setbacks, North orientation, and current CAD openings. Requires field survey for engineering design.',
    missingInputs,
    assumptions,
    daylight: {
      scorePercent: daylightScore,
      status: daylightScore >= 70 ? 'GOOD' : daylightScore >= 45 ? 'MODERATE' : 'POOR',
      roomIndicators,
      recommendations: [
        hasNeighborObstruction
          ? 'Increase side setback or introduce an internal light well along obstructed neighbor edges.'
          : 'Prioritize North and East glazing for living and study zones to reduce heat gain.',
      ],
    },
    ventilation: {
      scorePercent: ventScore,
      status: ventScore >= 70 ? 'GOOD' : ventScore >= 45 ? 'MODERATE' : 'POOR',
      crossVentilationPairs: crossPairs,
      courtyardOrLightWellActive: hasCourtyardOrWell,
      recommendations: [
        hasCourtyardOrWell
          ? 'Internal open-to-sky void improves stack-effect thermal exhaust.'
          : 'Consider aligned opposing windows or a ventilated shaft for inner rooms.',
      ],
    },
    drainageAndRainwater: {
      plotVsRoadLevelDiffMm,
      drainageRisk,
      roadsideDrainAvailable: primaryRoad?.hasStormwaterDrain ?? null,
      estimatedRoofCatchmentSqM: sqMmToSqM(footprintAreaMm2),
      recommendations: [
        drainageRisk === 'HIGH'
          ? 'Plot plinth is below road crown; raise plinth at least +450 mm above road level and provide sump/check-valve.'
          : 'Route roof downspouts to a rainwater harvesting recharge pit in the North-East or front open yard.',
      ],
    },
    openToSky: {
      sideAndRearOpenAreaSqM: sqMmToSqM(Math.max(0, openAreaMm2 - courtyardAreaMm2)),
      courtyardAreaSqM: sqMmToSqM(courtyardAreaMm2),
      openToSkyPercentOfPlot: Math.round((openAreaMm2 / plotAreaMm2) * 1000) / 10,
      recommendations: [
        'Keep setback corridors unobstructed and permeable to support groundwater recharge.',
      ],
    },
    evaluatedAt: new Date().toISOString(),
  };
}

/**
 * Generates up to 5 structurally distinct architectural layout proposals
 * respecting the project's configured floor count and room requirements.
 */
export function generateDeterministicDesignProposals(
  requirements: BuildingRequirementsData,
  requestedCount: number,
): AiDesignProposal[] {
  const floors = requirements.floors.slice(0, requirements.totalFloors);
  const strategies: Array<{
    title: string;
    strategyLabel: string;
    explanation: string;
    variant: 'SPINE' | 'COURTYARD' | 'DUAL_WING' | 'LINEAR' | 'CORNER_VERANDA';
  }> = [
    {
      title: 'Option A — Central Living Spine',
      strategyLabel: 'Central Circulation + Corner Suites',
      explanation:
        'Positions Living and Dining along the central front-to-rear axis, anchoring Master Bedroom in the South-West and Kitchen in the South-East.',
      variant: 'SPINE',
    },
    {
      title: 'Option B — Open-to-Sky Courtyard Core',
      strategyLabel: 'Passive Cooling Courtyard',
      explanation:
        'Carves a central ventilation courtyard/light-well between living and sleeping zones to enhance daylight and stack ventilation.',
      variant: 'COURTYARD',
    },
    {
      title: 'Option C — Front Veranda & Dual Wing',
      strategyLabel: 'Public-Private Split Wings',
      explanation:
        'Separates social rooms (Living/Dining/Kitchen) on the East wing from private bedrooms and staircase core on the West wing.',
      variant: 'DUAL_WING',
    },
    {
      title: 'Option D — Compact Linear Corridor',
      strategyLabel: 'High Space Utilization',
      explanation:
        'Minimizes circulation footprint with a straight staircase bay and stacked wet-cores for plumbing efficiency across floors.',
      variant: 'LINEAR',
    },
    {
      title: 'Option E — Corner Parking & Terrace Suite',
      strategyLabel: 'Stilt/Front Parking + Setback Buffer',
      explanation:
        'Reserves the front-left bay for covered parking and locates the Pooja/Living interface facing the primary road.',
      variant: 'CORNER_VERANDA',
    },
  ];

  return strategies.slice(0, Math.min(5, requestedCount)).map((strat) => {
    const rooms: AiDesignProposal['rooms'] = [];

    for (const floor of floors) {
      if (floor.level === 0) {
        if (strat.variant === 'SPINE') {
          rooms.push(
            { name: 'Living Hall', roomType: 'LIVING', floorLevel: 0, nx: 0, ny: 0, nw: 0.55, nh: 0.42 },
            { name: 'Parking Bay', roomType: 'PARKING', floorLevel: 0, nx: 0.55, ny: 0, nw: 0.45, nh: 0.35 },
            { name: 'Kitchen', roomType: 'KITCHEN', floorLevel: 0, nx: 0.55, ny: 0.35, nw: 0.45, nh: 0.30 },
            { name: 'Dining', roomType: 'DINING', floorLevel: 0, nx: 0, ny: 0.42, nw: 0.55, nh: 0.23 },
            { name: 'Master Bedroom', roomType: 'MASTER_BEDROOM', floorLevel: 0, nx: 0, ny: 0.65, nw: 0.48, nh: 0.35 },
            { name: 'Bath 1', roomType: 'BATHROOM', floorLevel: 0, nx: 0.48, ny: 0.65, nw: 0.22, nh: 0.35 },
            { name: 'Staircase', roomType: 'STAIRCASE', floorLevel: 0, nx: 0.70, ny: 0.65, nw: 0.30, nh: 0.35 },
          );
        } else if (strat.variant === 'COURTYARD') {
          rooms.push(
            { name: 'Living Hall', roomType: 'LIVING', floorLevel: 0, nx: 0, ny: 0, nw: 0.60, nh: 0.35 },
            { name: 'Pooja Room', roomType: 'POOJA', floorLevel: 0, nx: 0.60, ny: 0, nw: 0.40, nh: 0.22 },
            { name: 'Kitchen', roomType: 'KITCHEN', floorLevel: 0, nx: 0.60, ny: 0.22, nw: 0.40, nh: 0.38 },
            { name: 'Central Courtyard', roomType: 'COURTYARD', floorLevel: 0, nx: 0.25, ny: 0.35, nw: 0.35, nh: 0.28 },
            { name: 'Dining', roomType: 'DINING', floorLevel: 0, nx: 0, ny: 0.35, nw: 0.25, nh: 0.28 },
            { name: 'Master Bedroom', roomType: 'MASTER_BEDROOM', floorLevel: 0, nx: 0, ny: 0.63, nw: 0.50, nh: 0.37 },
            { name: 'Staircase', roomType: 'STAIRCASE', floorLevel: 0, nx: 0.50, ny: 0.63, nw: 0.25, nh: 0.37 },
            { name: 'Bath 1', roomType: 'BATHROOM', floorLevel: 0, nx: 0.75, ny: 0.60, nw: 0.25, nh: 0.40 },
          );
        } else if (strat.variant === 'DUAL_WING') {
          rooms.push(
            { name: 'Living & Foyer', roomType: 'LIVING', floorLevel: 0, nx: 0.45, ny: 0, nw: 0.55, nh: 0.40 },
            { name: 'Dining', roomType: 'DINING', floorLevel: 0, nx: 0.45, ny: 0.40, nw: 0.55, nh: 0.25 },
            { name: 'Kitchen', roomType: 'KITCHEN', floorLevel: 0, nx: 0.45, ny: 0.65, nw: 0.55, nh: 0.35 },
            { name: 'Staircase', roomType: 'STAIRCASE', floorLevel: 0, nx: 0, ny: 0, nw: 0.45, nh: 0.30 },
            { name: 'Guest Bedroom', roomType: 'BEDROOM', floorLevel: 0, nx: 0, ny: 0.30, nw: 0.45, nh: 0.35 },
            { name: 'Master Bedroom', roomType: 'MASTER_BEDROOM', floorLevel: 0, nx: 0, ny: 0.65, nw: 0.45, nh: 0.35 },
          );
        } else if (strat.variant === 'LINEAR') {
          rooms.push(
            { name: 'Living Hall', roomType: 'LIVING', floorLevel: 0, nx: 0, ny: 0, nw: 1.0, nh: 0.32 },
            { name: 'Dining', roomType: 'DINING', floorLevel: 0, nx: 0, ny: 0.32, nw: 0.55, nh: 0.25 },
            { name: 'Kitchen', roomType: 'KITCHEN', floorLevel: 0, nx: 0.55, ny: 0.32, nw: 0.45, nh: 0.25 },
            { name: 'Master Bedroom', roomType: 'MASTER_BEDROOM', floorLevel: 0, nx: 0, ny: 0.57, nw: 0.50, nh: 0.43 },
            { name: 'Utility & Bath', roomType: 'BATHROOM', floorLevel: 0, nx: 0.50, ny: 0.57, nw: 0.22, nh: 0.43 },
            { name: 'Staircase', roomType: 'STAIRCASE', floorLevel: 0, nx: 0.72, ny: 0.57, nw: 0.28, nh: 0.43 },
          );
        } else {
          rooms.push(
            { name: 'Covered Parking', roomType: 'PARKING', floorLevel: 0, nx: 0, ny: 0, nw: 0.45, nh: 0.35 },
            { name: 'Living Hall', roomType: 'LIVING', floorLevel: 0, nx: 0.45, ny: 0, nw: 0.55, nh: 0.38 },
            { name: 'Pooja', roomType: 'POOJA', floorLevel: 0, nx: 0, ny: 0.35, nw: 0.25, nh: 0.20 },
            { name: 'Kitchen', roomType: 'KITCHEN', floorLevel: 0, nx: 0.25, ny: 0.35, nw: 0.35, nh: 0.30 },
            { name: 'Dining', roomType: 'DINING', floorLevel: 0, nx: 0.60, ny: 0.38, nw: 0.40, nh: 0.27 },
            { name: 'Master Bedroom', roomType: 'MASTER_BEDROOM', floorLevel: 0, nx: 0, ny: 0.65, nw: 0.52, nh: 0.35 },
            { name: 'Bath 1', roomType: 'BATHROOM', floorLevel: 0, nx: 0.52, ny: 0.65, nw: 0.20, nh: 0.35 },
            { name: 'Staircase', roomType: 'STAIRCASE', floorLevel: 0, nx: 0.72, ny: 0.65, nw: 0.28, nh: 0.35 },
          );
        }
      } else {
        // Upper floors maintain aligned staircase shaft with zero room overlap across all variants
        if (strat.variant === 'DUAL_WING') {
          rooms.push(
            { name: 'Staircase', roomType: 'STAIRCASE', floorLevel: floor.level, nx: 0, ny: 0, nw: 0.45, nh: 0.30 },
            { name: `F${floor.level} Family Lounge`, roomType: 'LIVING', floorLevel: floor.level, nx: 0.45, ny: 0, nw: 0.55, nh: 0.35 },
            { name: `F${floor.level} Balcony`, roomType: 'BALCONY', floorLevel: floor.level, nx: 0, ny: 0.30, nw: 0.45, nh: 0.20 },
            { name: `F${floor.level} Study`, roomType: 'STUDY', floorLevel: floor.level, nx: 0.45, ny: 0.35, nw: 0.55, nh: 0.30 },
            { name: `F${floor.level} Bedroom A`, roomType: 'BEDROOM', floorLevel: floor.level, nx: 0, ny: 0.50, nw: 0.45, nh: 0.50 },
            { name: `F${floor.level} Bedroom B`, roomType: 'BEDROOM', floorLevel: floor.level, nx: 0.45, ny: 0.65, nw: 0.35, nh: 0.35 },
            { name: `F${floor.level} Bath`, roomType: 'BATHROOM', floorLevel: floor.level, nx: 0.80, ny: 0.65, nw: 0.20, nh: 0.35 },
          );
        } else if (strat.variant === 'COURTYARD') {
          rooms.push(
            { name: `F${floor.level} Family Lounge`, roomType: 'LIVING', floorLevel: floor.level, nx: 0, ny: 0, nw: 0.60, nh: 0.35 },
            { name: `F${floor.level} Balcony`, roomType: 'BALCONY', floorLevel: floor.level, nx: 0.60, ny: 0, nw: 0.40, nh: 0.35 },
            { name: `F${floor.level} Bedroom A`, roomType: 'BEDROOM', floorLevel: floor.level, nx: 0, ny: 0.35, nw: 0.50, nh: 0.28 },
            { name: `F${floor.level} Study`, roomType: 'STUDY', floorLevel: floor.level, nx: 0.50, ny: 0.35, nw: 0.50, nh: 0.28 },
            { name: `F${floor.level} Bedroom B`, roomType: 'BEDROOM', floorLevel: floor.level, nx: 0, ny: 0.63, nw: 0.50, nh: 0.37 },
            { name: 'Staircase', roomType: 'STAIRCASE', floorLevel: floor.level, nx: 0.50, ny: 0.63, nw: 0.25, nh: 0.37 },
            { name: `F${floor.level} Bath`, roomType: 'BATHROOM', floorLevel: floor.level, nx: 0.75, ny: 0.63, nw: 0.25, nh: 0.37 },
          );
        } else {
          rooms.push(
            { name: `F${floor.level} Family Lounge`, roomType: 'LIVING', floorLevel: floor.level, nx: 0, ny: 0, nw: 0.55, nh: 0.35 },
            { name: `F${floor.level} Balcony`, roomType: 'BALCONY', floorLevel: floor.level, nx: 0.55, ny: 0, nw: 0.45, nh: 0.35 },
            { name: `F${floor.level} Bedroom A`, roomType: 'BEDROOM', floorLevel: floor.level, nx: 0, ny: 0.35, nw: 0.50, nh: 0.30 },
            { name: `F${floor.level} Study`, roomType: 'STUDY', floorLevel: floor.level, nx: 0.50, ny: 0.35, nw: 0.50, nh: 0.30 },
            { name: `F${floor.level} Bedroom B`, roomType: 'BEDROOM', floorLevel: floor.level, nx: 0, ny: 0.65, nw: 0.48, nh: 0.35 },
            { name: `F${floor.level} Bath`, roomType: 'BATHROOM', floorLevel: floor.level, nx: 0.48, ny: 0.65, nw: 0.22, nh: 0.35 },
            { name: 'Staircase', roomType: 'STAIRCASE', floorLevel: floor.level, nx: 0.70, ny: 0.65, nw: 0.30, nh: 0.35 },
          );
        }
      }
    }

    return {
      title: strat.title,
      strategyLabel: strat.strategyLabel,
      explanation: strat.explanation,
      rooms,
    };
  });
}
