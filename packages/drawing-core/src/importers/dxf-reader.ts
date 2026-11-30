import {
  parseDimensionPairToMm,
  roundMm,
  sqMmToSqFt,
} from '@orvexa/geometry-engine';
import type {
  CadLayerId,
  DrawingObject,
  ExtractedFloorProposal,
  ExtractedOpeningScheduleItem,
  ExtractedProjectProposal,
  ExtractedRoomProposal,
  ExtractionInconsistency,
  FloorKind,
  Point2D,
  RoomType,
} from '@orvexa/shared-types';

export interface ParsedDxfResult {
  unitScaleToMm: number;
  detectedInsUnitsCode: number;
  layerNames: string[];
  objects: DrawingObject[];
  proposal: ExtractedProjectProposal;
  inconsistencies: ExtractionInconsistency[];
}

function insUnitsScaleFactor(code: number): number {
  switch (code) {
    case 1:
      return 25.4; // Inches
    case 2:
      return 304.8; // Feet
    case 4:
      return 1; // Millimetres
    case 5:
      return 10; // Centimetres
    case 6:
      return 1000; // Metres
    default:
      return 1; // Default mm when unspecified
  }
}

export function inferRoomTypeFromLabel(label: string): RoomType {
  const s = label.toUpperCase();
  if (s.includes('MASTER') || s.includes('M.BED') || s.includes('MBED')) return 'MASTER_BEDROOM';
  if (s.includes('BED')) return 'BEDROOM';
  if (s.includes('LIV') || s.includes('HALL') || s.includes('DRAWING')) return 'LIVING';
  if (s.includes('DIN')) return 'DINING';
  if (s.includes('KIT') || s.includes('KICHEN')) return 'KITCHEN';
  if (s.includes('BATH') || s.includes('TOI') || s.includes('WC') || s.includes('WASH')) return 'BATHROOM';
  if (s.includes('POOJA') || s.includes('PUJA')) return 'POOJA';
  if (s.includes('UTIL') || s.includes('SERVICE')) return 'UTILITY';
  if (s.includes('PARK') || s.includes('PORTICO') || s.includes('CAR')) return 'PARKING';
  if (s.includes('BALC') || s.includes('SIT OUT') || s.includes('SITOUT')) return 'BALCONY';
  if (s.includes('TERR')) return 'TERRACE';
  if (s.includes('LIFT')) return 'LIFT';
  if (s.includes('STAIR')) return 'STAIRCASE';
  if (s.includes('STUDY') || s.includes('OFFICE') || s.includes('SHOP')) return 'STUDY';
  if (s.includes('COURT') || s.includes('OTS')) return 'COURTYARD';
  if (s.includes('LAUND')) return 'LAUNDRY';
  if (s.includes('STORE')) return 'STORE';
  return 'LIVING';
}

function mapDxfLayerToCadLayer(dxfLayer: string): CadLayerId {
  const u = dxfLayer.toUpperCase();
  if (u.includes('PLOT') || u.includes('BNDRY') || u.includes('SITE')) return 'plot-boundary';
  if (u.includes('SETBACK')) return 'setbacks';
  if (u.includes('WALL_EXT') || u.includes('EXT')) return 'external-walls';
  if (u.includes('WALL')) return 'internal-walls';
  if (u.includes('DOOR')) return 'doors';
  if (u.includes('WIN')) return 'windows';
  if (u.includes('DIM')) return 'dimensions';
  if (u.includes('STAIR')) return 'staircases';
  if (u.includes('LIFT')) return 'lifts';
  if (u.includes('COL') || u.includes('STRUCT')) return 'structural-columns';
  if (u.includes('FURN')) return 'furniture';
  if (u.includes('DRAIN')) return 'drainage';
  return 'room-labels';
}

/**
 * Deterministic ASCII DXF parser supporting HEADER ($INSUNITS), TABLES (LAYER),
 * and ENTITIES (LINE, LWPOLYLINE, CIRCLE, ARC, TEXT, MTEXT).
 */
export function parseAsciiDxf(dxfContent: string): ParsedDxfResult {
  const rawLines = dxfContent.replace(/\r\n/g, '\n').split('\n');
  const pairs: Array<{ code: number; value: string }> = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = Number(rawLines[i].trim());
    const value = rawLines[i + 1].trim();
    if (Number.isFinite(code)) {
      pairs.push({ code, value });
    }
  }

  let section = '';
  let detectedInsUnitsCode = 4;
  const layerSet = new Set<string>();
  const objects: DrawingObject[] = [];
  const textItems: Array<{ x: number; y: number; text: string; layer: string }> = [];

  // Current entity buffer
  let inEntities = false;
  let curType = '';
  let curLayer = '0';
  let x1 = 0;
  let y1 = 0;
  let x2 = 0;
  let y2 = 0;
  let rad = 0;
  let startDeg = 0;
  let endDeg = 90;
  let textVal = '';
  let textHeight = 200;
  let polyPts: Point2D[] = [];
  let pendingX: number | null = null;
  let polyClosed = false;
  let lastHeaderVar = '';
  let idxCounter = 0;

  const scale = () => insUnitsScaleFactor(detectedInsUnitsCode);

  const flushEntity = () => {
    if (!curType) return;
    const s = scale();
    const mappedLayer = mapDxfLayerToCadLayer(curLayer);
    idxCounter += 1;
    const id = `dxf-${curType.toLowerCase()}-${idxCounter}`;

    if (curType === 'LINE') {
      const start = { x: roundMm(x1 * s), y: roundMm(y1 * s) };
      const end = { x: roundMm(x2 * s), y: roundMm(y2 * s) };
      if (mappedLayer === 'external-walls' || mappedLayer === 'internal-walls') {
        objects.push({
          id,
          type: 'wall',
          layer: mappedLayer,
          unit: 'mm',
          start,
          end,
          thicknessMm: mappedLayer === 'external-walls' ? 230 : 150,
          isExternal: mappedLayer === 'external-walls',
        });
      } else {
        objects.push({
          id,
          type: 'line',
          layer: mappedLayer,
          unit: 'mm',
          start,
          end,
        });
      }
    } else if (curType === 'LWPOLYLINE' && polyPts.length >= 2) {
      const scaledPts = polyPts.map((p) => ({ x: roundMm(p.x * s), y: roundMm(p.y * s) }));
      objects.push({
        id,
        type: polyClosed ? 'polygon' : 'polyline',
        layer: mappedLayer,
        unit: 'mm',
        points: scaledPts,
        ...(polyClosed ? { closed: true } : {}),
      } as DrawingObject);
    } else if (curType === 'CIRCLE') {
      objects.push({
        id,
        type: 'circle',
        layer: mappedLayer,
        unit: 'mm',
        center: { x: roundMm(x1 * s), y: roundMm(y1 * s) },
        radiusMm: Math.max(50, roundMm(rad * s)),
      });
    } else if (curType === 'ARC') {
      objects.push({
        id,
        type: 'arc',
        layer: mappedLayer,
        unit: 'mm',
        center: { x: roundMm(x1 * s), y: roundMm(y1 * s) },
        radiusMm: Math.max(50, roundMm(rad * s)),
        startAngleDeg: startDeg,
        endAngleDeg: endDeg,
      });
    } else if ((curType === 'TEXT' || curType === 'MTEXT') && textVal.trim()) {
      const cleanTxt = textVal.replace(/\\P/g, ' ').replace(/\{[^}]*;|}/g, '').trim();
      const px = roundMm(x1 * s);
      const py = roundMm(y1 * s);
      textItems.push({ x: px, y: py, text: cleanTxt, layer: curLayer });
      objects.push({
        id,
        type: 'text',
        layer: 'room-labels',
        unit: 'mm',
        position: { x: px, y: py },
        text: cleanTxt,
        fontSizeMm: Math.max(150, roundMm(textHeight * s)),
        rotationDeg: 0,
      });
    }

    curType = '';
    curLayer = '0';
    x1 = 0;
    y1 = 0;
    x2 = 0;
    y2 = 0;
    rad = 0;
    startDeg = 0;
    endDeg = 90;
    textVal = '';
    textHeight = 200;
    polyPts = [];
    pendingX = null;
    polyClosed = false;
  };

  for (const { code, value } of pairs) {
    if (code === 0 && value === 'SECTION') {
      section = '';
      continue;
    }
    if (code === 2 && !inEntities && (value === 'HEADER' || value === 'TABLES' || value === 'ENTITIES')) {
      section = value;
      inEntities = value === 'ENTITIES';
      continue;
    }
    if (code === 0 && value === 'ENDSEC') {
      flushEntity();
      inEntities = false;
      section = '';
      continue;
    }

    if (section === 'HEADER') {
      if (code === 9) {
        lastHeaderVar = value;
      } else if (lastHeaderVar === '$INSUNITS' && code === 70) {
        detectedInsUnitsCode = Number(value) || 4;
      }
      continue;
    }

    if (section === 'TABLES' && code === 2) {
      layerSet.add(value);
      continue;
    }

    if (inEntities) {
      if (code === 0) {
        flushEntity();
        curType = value;
        continue;
      }
      if (code === 8) {
        curLayer = value;
        layerSet.add(value);
      } else if (code === 10) {
        const vx = Number(value) || 0;
        if (curType === 'LWPOLYLINE') {
          pendingX = vx;
        } else {
          x1 = vx;
        }
      } else if (code === 20) {
        const vy = Number(value) || 0;
        if (curType === 'LWPOLYLINE' && pendingX !== null) {
          polyPts.push({ x: pendingX, y: vy });
          pendingX = null;
        } else {
          y1 = vy;
        }
      } else if (code === 11) {
        x2 = Number(value) || 0;
      } else if (code === 21) {
        y2 = Number(value) || 0;
      } else if (code === 40) {
        const v40 = Number(value) || 0;
        rad = v40;
        textHeight = v40;
      } else if (code === 50) {
        startDeg = Number(value) || 0;
      } else if (code === 51) {
        endDeg = Number(value) || 90;
      } else if (code === 70 && curType === 'LWPOLYLINE') {
        polyClosed = (Number(value) & 1) === 1;
      } else if (code === 1 || code === 3) {
        textVal += value;
      }
    }
  }

  // Extract structured room/dimension/opening metadata from TEXT tokens
  const rooms: ExtractedRoomProposal[] = [];
  const openingSchedule: ExtractedOpeningScheduleItem[] = [];
  const floorLabels: ExtractedFloorProposal[] = [];
  const rawDimTokens: string[] = [];
  let clientName = '';
  let drawnBy = '';
  let liftDims: { widthMm: number; lengthMm: number } | null = null;

  for (let i = 0; i < textItems.length; i++) {
    const t = textItems[i].text;
    const upper = t.toUpperCase();

    if (upper.startsWith('CLIENT')) {
      clientName = t.replace(/client\s*(name)?\s*[:\-]?/i, '').trim() || textItems[i + 1]?.text || '';
    }
    if (upper.startsWith('DRAWN')) {
      drawnBy = t.replace(/drawn\s*(by)?\s*[:\-]?/i, '').trim() || textItems[i + 1]?.text || '';
    }

    // Floor labels
    if (/(STILT|GROUND|FIRST|SECOND|THIRD|TERRACE|HEAD\s*ROOM)\s*FLOOR/i.test(t)) {
      const floorKind: FloorKind = upper.includes('STILT')
        ? 'STILT'
        : upper.includes('HEAD')
          ? 'HEAD_ROOM'
          : upper.includes('TERRACE')
            ? 'TERRACE'
            : upper.includes('GROUND')
              ? 'GROUND'
              : 'UPPER';
      const level = floorLabels.length;
      floorLabels.push({
        level,
        label: t,
        floorKind,
        floorHeightMm: 3000,
        statedBuiltUpSqFt: null,
        hasLift: upper.includes('LIFT'),
        hasStaircase: true,
      });
    }

    // Opening schedule marks like W1-4'X4' or D1=3'X7'
    const openMatch = t.match(/\b([WDVMF][A-Z0-9]{0,3})\s*[-=:]\s*([0-9.'"\s]+[xX×][0-9.'"\s]+)/i);
    if (openMatch) {
      const pair = parseDimensionPairToMm(openMatch[2]);
      if (pair) {
        const mark = openMatch[1].toUpperCase();
        openingSchedule.push({
          id: `op-${openingSchedule.length + 1}`,
          mark,
          kind: mark.startsWith('D') || mark.startsWith('M') ? 'DOOR' : mark.startsWith('V') ? 'VENTILATOR' : 'WINDOW',
          rawSizeText: openMatch[2].trim(),
          widthMm: pair.widthMm,
          heightMm: pair.depthMm,
          sillHeightMm: mark.startsWith('V') ? 1500 : mark.startsWith('W') ? 900 : 0,
          count: 1,
        });
        continue;
      }
    }

    // Dimension pair paired with room label on same line or nearby token
    const pairMatch =
      t.match(
        /([0-9]+(?:\.[0-9]+)?'\s*(?:-?\s*[0-9]+(?:\.[0-9]+)?\s*"?)?\s*[xX×]\s*[0-9]+(?:\.[0-9]+)?'\s*(?:-?\s*[0-9]+(?:\.[0-9]+)?\s*"?)?)/,
      ) ??
      t.match(/([0-9]+(?:\.[0-9]+)?\s*(?:m|cm|mm)\s*[xX×]\s*[0-9]+(?:\.[0-9]+)?\s*(?:m|cm|mm))/i);
    if (pairMatch) {
      rawDimTokens.push(pairMatch[1].trim());
      const parsed = parseDimensionPairToMm(pairMatch[1]);
      if (parsed) {
        const namePart = t.replace(pairMatch[0], '').replace(/[():-]/g, ' ').trim();
        if (namePart.toUpperCase().includes('LIFT')) {
          liftDims = { widthMm: parsed.widthMm, lengthMm: parsed.depthMm };
        } else {
          const roomName = namePart || textItems[i - 1]?.text || `Space ${rooms.length + 1}`;
          rooms.push({
            id: `imp-room-${rooms.length + 1}`,
            name: roomName.slice(0, 60),
            roomType: inferRoomTypeFromLabel(roomName),
            floorLevel: 0,
            floorLabel: floorLabels[0]?.label ?? 'Ground Floor',
            rawDimensionText: pairMatch[1].trim(),
            widthMm: parsed.widthMm,
            depthMm: parsed.depthMm,
            statedAreaSqFt: null,
            computedAreaSqFt: sqMmToSqFt(parsed.widthMm * parsed.depthMm),
          });
        }
      }
    }
  }

  const inconsistencies: ExtractionInconsistency[] = [];
  if (detectedInsUnitsCode === 0) {
    inconsistencies.push({
      id: 'dxf-insunits-unspecified',
      severity: 'WARNING',
      code: 'DXF_UNITS_UNSPECIFIED',
      message: 'DXF $INSUNITS header is unitless (0); defaulted to millimetres.',
      details: 'Confirm drawing units during designer verification before converting.',
    });
  }

  return {
    unitScaleToMm: scale(),
    detectedInsUnitsCode,
    layerNames: Array.from(layerSet),
    objects,
    inconsistencies,
    proposal: {
      metadata: {
        clientName,
        siteLocation: '',
        projectCode: '',
        companyName: '',
        companyAddress: '',
        drawingTitle: 'Imported DXF Drawing',
        drawingNumber: '1 OF 1',
        revisionCode: 'R0',
        issueDate: new Date().toISOString().slice(0, 10),
        drawnBy,
        scale: '1:100',
        northDirection: null,
        roadSideDescription: '',
        statedSiteAreaSqFt: null,
        statedTotalBuiltUpSqFt: null,
        plotWidthMm: null,
        plotDepthMm: null,
        rawDimensionTokens: rawDimTokens.slice(0, 40),
        rawAnnotations: textItems.map((x) => x.text).slice(0, 40),
      },
      floors:
        floorLabels.length > 0
          ? floorLabels
          : [
              {
                level: 0,
                label: 'Ground Floor',
                floorKind: 'GROUND',
                floorHeightMm: 3000,
                statedBuiltUpSqFt: null,
                hasLift: Boolean(liftDims),
                hasStaircase: true,
              },
            ],
      rooms,
      openingSchedule,
      liftWidthMm: liftDims?.widthMm ?? null,
      liftLengthMm: liftDims?.lengthMm ?? null,
      columnMarks: [],
      notes: [`Parsed ${objects.length} CAD entities across ${layerSet.size} DXF layers.`],
    },
  };
}
