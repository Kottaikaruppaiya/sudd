import {
  parseArchitecturalDimensionToMm,
  parseDimensionPairToMm,
  sqMmToSqFt,
} from '@orvexa/geometry-engine';
import { inferRoomTypeFromLabel } from '@orvexa/drawing-core';
import type {
  CompassDirection,
  ExtractedFloorProposal,
  ExtractedOpeningScheduleItem,
  ExtractedProjectProposal,
  ExtractedRoomProposal,
  ExtractionInconsistency,
  FloorKind,
} from '@orvexa/shared-types';

const KNOWN_ROOM_PREFIXES = [
  'MASTER BEDROOM',
  'M.BEDROOM',
  'M.BED',
  'BEDROOM',
  'LIVING',
  'LIV/DIN',
  'DINING',
  'KITCHEN',
  'TOILET',
  'A.TOILET',
  'C.TOILET',
  'BATHROOM',
  'A.BATH',
  'C.BATH',
  'POOJA',
  'UTILITY',
  'SERVICE',
  'PARKING',
  'PORTICO',
  'CAR PARKING',
  'SHOP',
  'BALCONY',
  'TERRACE',
  'COURTYARD',
  'FOYER',
  'SITOUT',
  'SIT OUT',
  'HALL',
  'OFFICE',
  'STORE',
  'WASH',
  'GAZEBO',
  'MACHINE ROOM',
  'HEAD ROOM',
  'LOBBY',
];

function detectFloorKind(label: string): FloorKind {
  const u = label.toUpperCase();
  if (u.includes('STILT')) return 'STILT';
  if (u.includes('MACHINE')) return 'MACHINE_ROOM';
  if (u.includes('HEAD')) return 'HEAD_ROOM';
  if (u.includes('TERRACE')) return 'TERRACE';
  if (u.includes('GROUND')) return 'GROUND';
  if (u.includes('TYPICAL')) return 'TYPICAL';
  return 'UPPER';
}

function cleanLine(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function parseFirstNumber(text: string): number | null {
  const m = text.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

export async function extractPdfArchitecturalData(
  buffer: Buffer,
  fileName: string,
): Promise<{
  proposal: ExtractedProjectProposal;
  inconsistencies: ExtractionInconsistency[];
  pageCount: number;
  rawTextCount: number;
}> {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(buffer);
  const pdfDoc = await pdfjsLib.getDocument({ data, verbosity: 0 }).promise;

  const pageLines: Array<{ pageNumber: number; lines: string[]; fullText: string }> = [];
  let rawTextCount = 0;

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const tc = await page.getTextContent();
    const tokens = tc.items
      .map((item) => ('str' in item ? item.str : ''))
      .map((s) => s.trim())
      .filter(Boolean);
    rawTextCount += tokens.length;
    pageLines.push({
      pageNumber: p,
      lines: tokens,
      fullText: tokens.join(' '),
    });
  }

  const allTokens = pageLines.flatMap((p) => p.lines);
  const fullCorpus = pageLines.map((p) => p.fullText).join('\n');

  // --- Metadata extraction ---
  const findAfterLabel = (regex: RegExp): string => {
    for (let i = 0; i < allTokens.length; i++) {
      const tok = allTokens[i];
      if (regex.test(tok)) {
        const inline = tok.replace(regex, '').replace(/^[:\-\s]+/, '').trim();
        if (inline.length > 1) return inline;
        const next = allTokens[i + 1];
        if (next && !regex.test(next)) return cleanLine(next);
      }
    }
    return '';
  };

  let clientName = findAfterLabel(/^Client\s*(?:Name)?\s*:?/i);
  if (!clientName) {
    const fileMatch = fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
    clientName = fileMatch.slice(0, 80);
  }
  const drawnBy = findAfterLabel(/^Drawn\s*(?:By)?\s*:?/i);
  const companyName = findAfterLabel(/^Company\s*(?:Name)?\s*:?/i);
  const companyAddress = findAfterLabel(/^Address\s*:?/i);
  const issueDateMatch = fullCorpus.match(
    /\b(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9}\s+\d{4})\b/i,
  );
  const issueDate = issueDateMatch ? issueDateMatch[1] : new Date().toISOString().slice(0, 10);

  const revMatch = fullCorpus.match(/\bREV(?:\.?\s*NO)?\s*[:.\-]?\s*(R?\d+)|(\bR\d+\b)/i);
  const revisionCode = revMatch
    ? (revMatch[1] ? (revMatch[1].startsWith('R') ? revMatch[1] : `R${revMatch[1]}`) : revMatch[2]).toUpperCase()
    : 'R0';

  const projCodeMatch = fullCorpus.match(/\b(GKC[\s\-_]*\d{3,5})\b/i);
  const projectCode = projCodeMatch ? projCodeMatch[1].toUpperCase().replace(/\s+/g, '-') : '';

  const dwgNoMatch = fullCorpus.match(/\b(\d+\s+OF\s+\d+)\b/i);
  const drawingNumber = dwgNoMatch ? dwgNoMatch[1].toUpperCase() : '1 OF 1';

  // North & road detection
  let northDirection: CompassDirection | null = null;
  const roadMatch = fullCorpus.match(/ROAD\s*SIDE\s*\(?(NORTH|SOUTH|EAST|WEST)\)?/i);
  if (roadMatch) {
    const dirMap: Record<string, CompassDirection> = {
      NORTH: 'N',
      SOUTH: 'S',
      EAST: 'E',
      WEST: 'W',
    };
    northDirection = dirMap[roadMatch[1].toUpperCase()] ?? null;
  }
  const roadSideDescription = roadMatch ? roadMatch[0] : '';

  // Stated site area / total built-up area
  let statedSiteAreaSqFt: number | null = null;
  const siteAreaMatch = fullCorpus.match(
    /(?:Site\s*Area|Plot\s*Area|Total\s*Area)\s*[-:]?\s*(\d{3,5}(?:\.\d+)?)\s*(?:Sq\.?\s*ft|SQFT)/i,
  );
  if (siteAreaMatch) statedSiteAreaSqFt = Number(siteAreaMatch[1]);

  let statedTotalBuiltUpSqFt: number | null = null;
  const totalBuaMatch = fullCorpus.match(
    /(?:Total\s*)?(?:Built[\s-]*up|Build[\s-]*up|Buildup)\s*Area\s*[-:]?\s*(\d{3,5}(?:\.\d+)?)\s*(?:Sq\.?\s*ft|SQFT)/i,
  );
  if (totalBuaMatch) statedTotalBuiltUpSqFt = Number(totalBuaMatch[1]);

  // Floors detection per page or headings
  const floors: ExtractedFloorProposal[] = [];
  const seenFloorLabels = new Set<string>();
  for (const pg of pageLines) {
    const matches = pg.fullText.match(
      /\b(STILT|GROUND|FIRST|SECOND|THIRD|1ST|2ND|3RD|TERRACE|HEAD\s*ROOM)\s*(?:FLOOR)?\s*(?:PLAN)?/gi,
    );
    const pageFloorAreaMatch = pg.fullText.match(
      /(?:Stilt|Ground|First|Second|Third|Built[\s-]*up|Head\s*Room)\s*Area\s*[-:]?\s*(\d{2,5}(?:\.\d+)?)\s*(?:Sq\.?\s*ft|SQFT)/i,
    );
    const floorBua = pageFloorAreaMatch ? Number(pageFloorAreaMatch[1]) : null;
    const hasLiftOnPage = /\bLIFT\b/i.test(pg.fullText);

    if (matches && matches.length > 0) {
      for (const m of matches) {
        const clean = cleanLine(m.toUpperCase());
        if (clean.length < 5 || seenFloorLabels.has(clean)) continue;
        // Skip generic words like "FLOOR PLAN" alone
        if (/^(FLOOR|PLAN|FLOOR PLAN)$/.test(clean)) continue;
        seenFloorLabels.add(clean);
        floors.push({
          level: floors.length,
          label: clean.replace(/\b\w/g, (c) => c.toUpperCase()),
          floorKind: detectFloorKind(clean),
          floorHeightMm: detectFloorKind(clean) === 'HEAD_ROOM' ? 2400 : 3000,
          statedBuiltUpSqFt: floors.length === pg.pageNumber - 1 ? floorBua : null,
          hasLift: hasLiftOnPage,
          hasStaircase: true,
        });
      }
    }
  }

  if (floors.length === 0) {
    floors.push({
      level: 0,
      label: 'Ground Floor',
      floorKind: 'GROUND',
      floorHeightMm: 3000,
      statedBuiltUpSqFt: statedTotalBuiltUpSqFt,
      hasLift: /\bLIFT\b/i.test(fullCorpus),
      hasStaircase: true,
    });
  }

  // Room + dimension pair scanning across tokens per page
  const rooms: ExtractedRoomProposal[] = [];
  const rawDimensionTokens: string[] = [];
  const openingSchedule: ExtractedOpeningScheduleItem[] = [];
  const seenMarks = new Set<string>();
  const columnMarks = new Set<string>();
  let liftWidthMm: number | null = null;
  let liftLengthMm: number | null = null;

  const dimPairRegex = /([0-9]+(?:\.[0-9]+)?'\s*(?:-?\s*[0-9]+(?:\.[0-9]+)?\s*"?)?\s*[xX×]\s*[0-9]+(?:\.[0-9]+)?'\s*(?:-?\s*[0-9]+(?:\.[0-9]+)?\s*"?)?)/;

  for (const pg of pageLines) {
    const floorIdx = Math.min(floors.length - 1, Math.max(0, pg.pageNumber - 1));
    const activeFloor = floors[floorIdx];

    for (let i = 0; i < pg.lines.length; i++) {
      const tok = pg.lines[i];
      const upper = tok.toUpperCase();

      // Column marks C1..C99
      const colMatch = tok.match(/\b(C\d{1,2})\b/);
      if (colMatch) columnMarks.add(colMatch[1].toUpperCase());

      // Door/Window schedule definitions e.g. W1-4'X4', D1-3'X7', W=4'11"X9"
      const schMatch = tok.match(/\b([WDVMF][A-Z0-9]{0,3})\s*[-=:]\s*([0-9.'"\s]+[xX×][0-9.'"\s]+)/i);
      if (schMatch) {
        const pair = parseDimensionPairToMm(schMatch[2]);
        if (pair) {
          const mark = schMatch[1].toUpperCase();
          if (!seenMarks.has(mark)) {
            seenMarks.add(mark);
            openingSchedule.push({
              id: `pdf-op-${openingSchedule.length + 1}`,
              mark,
              kind:
                mark.startsWith('D') || mark.startsWith('M')
                  ? 'DOOR'
                  : mark.startsWith('V')
                    ? 'VENTILATOR'
                    : 'WINDOW',
              rawSizeText: schMatch[2].trim(),
              widthMm: pair.widthMm,
              heightMm: pair.depthMm,
              sillHeightMm: mark.startsWith('V') ? 1500 : mark.startsWith('W') ? 900 : 0,
              count: 1,
            });
          }
          continue;
        }
      }

      // Standalone door/window/ventilator marking tokens on marking sheets (e.g., MD, D1, W1, KW, V, GLASS DOOR, FRENCH WINDOW 1)
      if (/^(MD|D[1-9]?|W[1-9]?|KW|FW[1-9]?|V[1-9]?|GLASS DOOR|FRENCH WINDOW(?:\s*\d+)?)$/i.test(tok)) {
        const mark = upper.replace(/\s+/g, ' ');
        if (!seenMarks.has(mark)) {
          seenMarks.add(mark);
          const isDoor = mark.startsWith('MD') || mark.startsWith('D') || mark.includes('DOOR');
          const isVent = mark.startsWith('V');
          openingSchedule.push({
            id: `pdf-op-${openingSchedule.length + 1}`,
            mark,
            kind: isDoor ? 'DOOR' : isVent ? 'VENTILATOR' : 'WINDOW',
            rawSizeText: 'VERIFY SIZE',
            widthMm: mark.startsWith('MD') ? 1067 : isDoor ? 914 : isVent ? 610 : mark.includes('FRENCH') ? 1524 : 1219,
            heightMm: isDoor || mark.includes('FRENCH') ? 2134 : isVent ? 610 : 1219,
            sillHeightMm: isDoor ? 0 : isVent ? 1500 : 900,
            count: 1,
          });
        }
        continue;
      }

      // Dimension pairs: check inline or paired with previous label token
      const pm = tok.match(dimPairRegex);
      if (pm) {
        const rawPair = pm[1].trim();
        rawDimensionTokens.push(rawPair);
        const parsed = parseDimensionPairToMm(rawPair);
        if (!parsed) continue;

        let candidateLabel = cleanLine(tok.replace(pm[0], ''));
        if (!candidateLabel || candidateLabel.length < 2) {
          candidateLabel = cleanLine(pg.lines[i - 1] ?? '');
        }
        const labelUpper = candidateLabel.toUpperCase();

        if (labelUpper.includes('LIFT')) {
          liftWidthMm = parsed.widthMm;
          liftLengthMm = parsed.depthMm;
          continue;
        }

        // Heuristic: avoid treating opening schedules or tiny tags as rooms unless matched
        const looksLikeRoom =
          KNOWN_ROOM_PREFIXES.some((p) => labelUpper.includes(p)) ||
          (parsed.widthMm >= 1100 && parsed.depthMm >= 1100);

        if (looksLikeRoom && candidateLabel.length >= 2 && candidateLabel.length <= 50) {
          rooms.push({
            id: `pdf-room-${rooms.length + 1}`,
            name: candidateLabel,
            roomType: inferRoomTypeFromLabel(candidateLabel),
            floorLevel: activeFloor.level,
            floorLabel: activeFloor.label,
            rawDimensionText: rawPair,
            widthMm: parsed.widthMm,
            depthMm: parsed.depthMm,
            statedAreaSqFt: null,
            computedAreaSqFt: sqMmToSqFt(parsed.widthMm * parsed.depthMm),
          });
        }
      }

      // Collect standalone architectural lengths (plot boundary segments)
      if (/^\d+(?:\.\d+)?'\s*(?:-?\s*\d+(?:\.\d+)?"?)?$/.test(tok)) {
        rawDimensionTokens.push(tok);
      }
    }
  }

  // Try extracting overall plot dimensions if paired in text e.g. "50' x 40'" or "44' x 44'"
  let plotWidthMm: number | null = null;
  let plotDepthMm: number | null = null;
  const plotDimMatch = fullCorpus.match(
    /(?:Plot\s*Size|Site\s*Size|Dimension)\s*[:\-]?\s*([0-9.'"\-]+\s*[xX×]\s*[0-9.'"\-]+)/i,
  );
  if (plotDimMatch) {
    const parsedPlot = parseDimensionPairToMm(plotDimMatch[1]);
    if (parsedPlot) {
      plotWidthMm = parsedPlot.widthMm;
      plotDepthMm = parsedPlot.depthMm;
    }
  } else if (statedSiteAreaSqFt && rawDimensionTokens.length >= 2) {
    // Check if any two standalone tokens multiply closely to statedSiteAreaSqFt
    const lensMm = rawDimensionTokens
      .map((t) => parseArchitecturalDimensionToMm(t))
      .filter((v): v is number => v !== null && v >= 3000 && v <= 60000);
    for (let i = 0; i < Math.min(lensMm.length, 20); i++) {
      for (let j = i + 1; j < Math.min(lensMm.length, 20); j++) {
        const sqFt = sqMmToSqFt(lensMm[i] * lensMm[j]);
        if (Math.abs(sqFt - statedSiteAreaSqFt) <= statedSiteAreaSqFt * 0.03) {
          plotWidthMm = lensMm[i];
          plotDepthMm = lensMm[j];
          break;
        }
      }
      if (plotWidthMm) break;
    }
  }

  // --- Inconsistency Detection on Extracted Import Data ---
  const inconsistencies: ExtractionInconsistency[] = [];
  if (rawTextCount < 5) {
    inconsistencies.push({
      id: 'pdf-low-text-layer',
      severity: 'WARNING',
      code: 'VECTOR_OR_SCANNED_PDF_TEXT_SPARSE',
      message: `PDF contains only ${rawTextCount} extractable text tokens (text may be vector SHX strokes or raster scan).`,
      details: 'Use Gemini Multimodal AI Extraction (if configured) or complete measurements manually in the Designer Verification Workbench.',
    });
  }

  const totalExtractedRoomSqFt =
    Math.round(rooms.reduce((s, r) => s + r.computedAreaSqFt, 0) * 100) / 100;
  if (statedTotalBuiltUpSqFt && totalExtractedRoomSqFt > 0) {
    const delta = Math.round((statedTotalBuiltUpSqFt - totalExtractedRoomSqFt) * 100) / 100;
    if (Math.abs(delta) > 25) {
      inconsistencies.push({
        id: 'import-bua-delta',
        severity: 'WARNING',
        code: 'IMPORTED_AREA_DISCREPANCY',
        message: `Stated total built-up area (${statedTotalBuiltUpSqFt} sq.ft) differs from sum of extracted room dimensions (${totalExtractedRoomSqFt} sq.ft) by ${delta > 0 ? '+' : ''}${delta} sq.ft.`,
        details: 'Walls, corridors, staircases, balconies, or uncaptured pages may explain the difference. Verify during review.',
      });
    }
  }

  if (statedSiteAreaSqFt && plotWidthMm && plotDepthMm) {
    const computedSiteSqFt = sqMmToSqFt(plotWidthMm * plotDepthMm);
    const diff = Math.round((statedSiteAreaSqFt - computedSiteSqFt) * 100) / 100;
    if (Math.abs(diff) > 15) {
      inconsistencies.push({
        id: 'import-site-area-delta',
        severity: 'WARNING',
        code: 'IRREGULAR_OR_MISMATCHED_SITE_AREA',
        message: `Stated site area (${statedSiteAreaSqFt} sq.ft) differs from rectangular W×D (${computedSiteSqFt} sq.ft) — plot may be trapezoidal/irregular.`,
        details: 'Confirm exact plot boundary vertices after verification.',
      });
    }
  }

  // Detect any numeric area strings directly in notes/annotations for reference
  const floorAreaNotes: string[] = [];
  for (const pg of pageLines) {
    const areaTokens = pg.fullText.match(/\b\d{2,5}\s*(?:sq\.?\s*ft|SQFT)/gi);
    if (areaTokens) {
      floorAreaNotes.push(`Page ${pg.pageNumber}: ${Array.from(new Set(areaTokens)).slice(0, 6).join(', ')}`);
    }
  }

  const firstAreaFound = parseFirstNumber(floorAreaNotes[0] ?? '') ?? null;

  return {
    pageCount: pdfDoc.numPages,
    rawTextCount,
    inconsistencies,
    proposal: {
      metadata: {
        clientName: clientName || 'Historical Client Project',
        siteLocation: '',
        projectCode,
        companyName: companyName || 'Golden Keys / Client Archive',
        companyAddress,
        drawingTitle: `${floors[0]?.label ?? 'Floor Plan'} (${pdfDoc.numPages} sheet${pdfDoc.numPages > 1 ? 's' : ''})`,
        drawingNumber,
        revisionCode,
        issueDate,
        drawnBy,
        scale: 'N.T.S',
        northDirection,
        roadSideDescription,
        statedSiteAreaSqFt: statedSiteAreaSqFt ?? firstAreaFound,
        statedTotalBuiltUpSqFt,
        plotWidthMm,
        plotDepthMm,
        rawDimensionTokens: Array.from(new Set(rawDimensionTokens)).slice(0, 50),
        rawAnnotations: allTokens.slice(0, 60),
      },
      floors,
      rooms,
      openingSchedule,
      liftWidthMm,
      liftLengthMm,
      columnMarks: Array.from(columnMarks),
      notes: [
        `Extracted deterministically from ${pdfDoc.numPages}-page PDF (${rawTextCount} text tokens).`,
        ...floorAreaNotes,
      ],
    },
  };
}
