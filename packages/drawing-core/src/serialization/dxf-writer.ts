import type { DrawingDocument, DrawingSheetRecord, Point2D } from '@orvexa/shared-types';
import { createDefaultLayers } from '../layers/default-layers.ts';

export interface ExportValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  objectCount: number;
}

export function validateDrawingPackageForExport(
  drawings: DrawingDocument[],
  plotVerticesMm: Point2D[],
): ExportValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  let objectCount = 0;

  if (drawings.length === 0) {
    errors.push('At least one floor drawing is required for export.');
  }
  if (plotVerticesMm.length < 3) {
    warnings.push('Plot polygon is incomplete; plot boundary layer will be omitted.');
  }
  for (const doc of drawings) {
    if (doc.units !== 'mm') {
      errors.push(`Drawing ${doc.id} uses unsupported unit "${doc.units}"; canonical "mm" required.`);
    }
    objectCount += doc.objects.length;
    if (doc.objects.length === 0) {
      warnings.push(`${doc.floorLabel} has zero drawing objects.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    objectCount,
  };
}

function dxfGroup(code: number, value: string | number): string {
  return `${code}\n${value}\n`;
}

function aciColorFromHex(hex: string): number {
  const map: Record<string, number> = {
    '#0ea5e9': 4,
    '#f59e0b': 2,
    '#f8fafc': 7,
    '#cbd5e1': 9,
    '#38bdf8': 5,
    '#22d3ee': 4,
    '#a3e635': 3,
    '#e2e8f0': 7,
    '#c084fc': 6,
    '#f472b6': 6,
    '#fbbf24': 2,
    '#94a3b8': 8,
    '#2dd4bf': 4,
    '#fb7185': 1,
    '#4ade80': 3,
  };
  return map[hex.toLowerCase()] ?? 7;
}

/**
 * Generates an AutoCAD R2000 (AC1015) ASCII DXF string in millimetres ($INSUNITS=4).
 */
export function serializeDrawingsToDxf(
  drawings: DrawingDocument[],
  plotVerticesMm: Point2D[],
  buildableEnvelopeMm: Point2D[],
  sheetMeta?: DrawingSheetRecord | null,
): string {
  const out: string[] = [];
  const defaultLayers = createDefaultLayers();
  const activeDoc = drawings[0];
  const layers = activeDoc?.layers?.length ? activeDoc.layers : defaultLayers;

  const layerDxfName = (layerId: string): string =>
    layers.find((l) => l.id === layerId)?.dxfName ?? '0';

  // HEADER SECTION
  out.push(dxfGroup(0, 'SECTION'));
  out.push(dxfGroup(2, 'HEADER'));
  out.push(dxfGroup(9, '$ACADVER'), dxfGroup(1, 'AC1015'));
  out.push(dxfGroup(9, '$INSUNITS'), dxfGroup(70, 4)); // 4 = Millimetres
  out.push(dxfGroup(9, '$MEASUREMENT'), dxfGroup(70, 1)); // Metric
  out.push(dxfGroup(0, 'ENDSEC'));

  // TABLES SECTION (Layers)
  out.push(dxfGroup(0, 'SECTION'));
  out.push(dxfGroup(2, 'TABLES'));
  out.push(dxfGroup(0, 'TABLE'));
  out.push(dxfGroup(2, 'LAYER'));
  out.push(dxfGroup(70, layers.length));

  for (const layer of layers) {
    out.push(dxfGroup(0, 'LAYER'));
    out.push(dxfGroup(2, layer.dxfName));
    out.push(dxfGroup(70, layer.locked ? 4 : 0));
    out.push(dxfGroup(62, layer.visible ? aciColorFromHex(layer.color) : -aciColorFromHex(layer.color)));
    out.push(dxfGroup(6, 'CONTINUOUS'));
  }

  out.push(dxfGroup(0, 'ENDTAB'));
  out.push(dxfGroup(0, 'ENDSEC'));

  // ENTITIES SECTION
  out.push(dxfGroup(0, 'SECTION'));
  out.push(dxfGroup(2, 'ENTITIES'));

  const writeLwPolyline = (pts: Point2D[], layerName: string, closed: boolean, offsetX = 0, offsetY = 0) => {
    if (pts.length < 2) return;
    out.push(dxfGroup(0, 'LWPOLYLINE'));
    out.push(dxfGroup(8, layerName));
    out.push(dxfGroup(90, pts.length));
    out.push(dxfGroup(70, closed ? 1 : 0));
    for (const p of pts) {
      out.push(dxfGroup(10, (p.x + offsetX).toFixed(2)));
      out.push(dxfGroup(20, (p.y + offsetY).toFixed(2)));
    }
  };

  const writeLine = (a: Point2D, b: Point2D, layerName: string, offsetX = 0, offsetY = 0) => {
    out.push(dxfGroup(0, 'LINE'));
    out.push(dxfGroup(8, layerName));
    out.push(dxfGroup(10, (a.x + offsetX).toFixed(2)));
    out.push(dxfGroup(20, (a.y + offsetY).toFixed(2)));
    out.push(dxfGroup(30, '0.0'));
    out.push(dxfGroup(11, (b.x + offsetX).toFixed(2)));
    out.push(dxfGroup(21, (b.y + offsetY).toFixed(2)));
    out.push(dxfGroup(31, '0.0'));
  };

  const writeText = (pos: Point2D, text: string, heightMm: number, layerName: string, offsetX = 0, offsetY = 0) => {
    out.push(dxfGroup(0, 'TEXT'));
    out.push(dxfGroup(8, layerName));
    out.push(dxfGroup(10, (pos.x + offsetX).toFixed(2)));
    out.push(dxfGroup(20, (pos.y + offsetY).toFixed(2)));
    out.push(dxfGroup(30, '0.0'));
    out.push(dxfGroup(40, Math.max(120, heightMm).toFixed(2)));
    out.push(dxfGroup(1, text.replace(/[\r\n]/g, ' ')));
  };

  if (sheetMeta) {
    writeText(
      { x: 0, y: -3200 },
      `${sheetMeta.companyName || 'ORVEXA ARCHITECT'} | PROJECT: ${sheetMeta.projectCode || ''} | CLIENT: ${sheetMeta.clientName} | DWG NO: ${sheetMeta.drawingNumber} | REV: ${sheetMeta.revisionCode} | DATE: ${sheetMeta.issueDate} | DRAWN BY: ${sheetMeta.drawnBy}`,
      320,
      layerDxfName('room-labels'),
    );
  }

  // Layout multiple floors side by side along +X so every floor is inspectable in CAD viewers
  const floorSpacingX = 25000;

  drawings.forEach((doc, floorIdx) => {
    const ox = floorIdx * floorSpacingX;
    const oy = 0;

    if (plotVerticesMm.length >= 3) {
      writeLwPolyline(plotVerticesMm, layerDxfName('plot-boundary'), true, ox, oy);
    }
    if (buildableEnvelopeMm.length >= 3) {
      writeLwPolyline(buildableEnvelopeMm, layerDxfName('setbacks'), true, ox, oy);
    }

    writeText(
      { x: 0, y: -1500 },
      `${doc.floorLabel.toUpperCase()} (REV ${doc.versionNumber})`,
      350,
      layerDxfName('room-labels'),
      ox,
      oy,
    );

    for (const obj of doc.objects) {
      const lName = layerDxfName(obj.layer);
      if (obj.type === 'wall') {
        const dx = obj.end.x - obj.start.x;
        const dy = obj.end.y - obj.start.y;
        const len = Math.hypot(dx, dy);
        if (len > 1) {
          const nx = (-dy / len) * (obj.thicknessMm / 2);
          const ny = (dx / len) * (obj.thicknessMm / 2);
          writeLwPolyline(
            [
              { x: obj.start.x + nx, y: obj.start.y + ny },
              { x: obj.end.x + nx, y: obj.end.y + ny },
              { x: obj.end.x - nx, y: obj.end.y - ny },
              { x: obj.start.x - nx, y: obj.start.y - ny },
            ],
            lName,
            true,
            ox,
            oy,
          );
        }
      } else if (obj.type === 'line') {
        writeLine(obj.start, obj.end, lName, ox, oy);
      } else if (obj.type === 'rect') {
        writeLwPolyline(
          [
            { x: obj.x, y: obj.y },
            { x: obj.x + obj.widthMm, y: obj.y },
            { x: obj.x + obj.widthMm, y: obj.y + obj.heightMm },
            { x: obj.x, y: obj.y + obj.heightMm },
          ],
          lName,
          true,
          ox,
          oy,
        );
      } else if (obj.type === 'polygon' || obj.type === 'polyline') {
        writeLwPolyline(obj.points, lName, obj.type === 'polygon' ? obj.closed : false, ox, oy);
      } else if (obj.type === 'circle') {
        out.push(dxfGroup(0, 'CIRCLE'));
        out.push(dxfGroup(8, lName));
        out.push(dxfGroup(10, (obj.center.x + ox).toFixed(2)));
        out.push(dxfGroup(20, (obj.center.y + oy).toFixed(2)));
        out.push(dxfGroup(40, obj.radiusMm.toFixed(2)));
      } else if (obj.type === 'arc') {
        out.push(dxfGroup(0, 'ARC'));
        out.push(dxfGroup(8, lName));
        out.push(dxfGroup(10, (obj.center.x + ox).toFixed(2)));
        out.push(dxfGroup(20, (obj.center.y + oy).toFixed(2)));
        out.push(dxfGroup(40, obj.radiusMm.toFixed(2)));
        out.push(dxfGroup(50, obj.startAngleDeg.toFixed(2)));
        out.push(dxfGroup(51, obj.endAngleDeg.toFixed(2)));
      } else if (obj.type === 'door') {
        const rad = (obj.angleDeg * Math.PI) / 180;
        const leafEnd = {
          x: obj.position.x + Math.cos(rad + Math.PI / 2) * obj.widthMm,
          y: obj.position.y + Math.sin(rad + Math.PI / 2) * obj.widthMm,
        };
        writeLine(obj.position, leafEnd, lName, ox, oy);
        out.push(dxfGroup(0, 'ARC'));
        out.push(dxfGroup(8, lName));
        out.push(dxfGroup(10, (obj.position.x + ox).toFixed(2)));
        out.push(dxfGroup(20, (obj.position.y + oy).toFixed(2)));
        out.push(dxfGroup(40, obj.widthMm.toFixed(2)));
        out.push(dxfGroup(50, obj.angleDeg.toFixed(2)));
        out.push(dxfGroup(51, (obj.angleDeg + 90).toFixed(2)));
        if (obj.mark) {
          writeText(obj.position, obj.mark, 150, lName, ox, oy);
        }
      } else if (obj.type === 'window') {
        const rad = (obj.angleDeg * Math.PI) / 180;
        const half = obj.widthMm / 2;
        const p1 = { x: obj.position.x - Math.cos(rad) * half, y: obj.position.y - Math.sin(rad) * half };
        const p2 = { x: obj.position.x + Math.cos(rad) * half, y: obj.position.y + Math.sin(rad) * half };
        writeLine(p1, p2, lName, ox, oy);
        if (obj.mark) {
          writeText({ x: obj.position.x, y: obj.position.y + 120 }, obj.mark, 150, lName, ox, oy);
        }
      } else if (obj.type === 'room') {
        writeLwPolyline(obj.polygon, lName, true, ox, oy);
        if (obj.polygon.length > 0) {
          const cx = obj.polygon.reduce((a, b) => a + b.x, 0) / obj.polygon.length;
          const cy = obj.polygon.reduce((a, b) => a + b.y, 0) / obj.polygon.length;
          writeText(
            { x: cx - 500, y: cy },
            `${obj.name} (${(obj.widthMm / 1000).toFixed(2)}m x ${(obj.depthMm / 1000).toFixed(2)}m)`,
            200,
            layerDxfName('room-labels'),
            ox,
            oy,
          );
        }
      } else if (obj.type === 'staircase') {
        writeLwPolyline(
          [
            obj.origin,
            { x: obj.origin.x + obj.widthMm, y: obj.origin.y },
            { x: obj.origin.x + obj.widthMm, y: obj.origin.y + obj.lengthMm },
            { x: obj.origin.x, y: obj.origin.y + obj.lengthMm },
          ],
          lName,
          true,
          ox,
          oy,
        );
        const stepDepth = obj.lengthMm / Math.max(4, obj.riserCount);
        for (let s = 1; s < obj.riserCount; s++) {
          writeLine(
            { x: obj.origin.x, y: obj.origin.y + s * stepDepth },
            { x: obj.origin.x + obj.widthMm, y: obj.origin.y + s * stepDepth },
            lName,
            ox,
            oy,
          );
        }
      } else if (obj.type === 'lift') {
        const p1 = obj.origin;
        const p2 = { x: obj.origin.x + obj.widthMm, y: obj.origin.y };
        const p3 = { x: obj.origin.x + obj.widthMm, y: obj.origin.y + obj.lengthMm };
        const p4 = { x: obj.origin.x, y: obj.origin.y + obj.lengthMm };
        writeLwPolyline([p1, p2, p3, p4], lName, true, ox, oy);
        writeLine(p1, p3, lName, ox, oy);
        writeLine(p2, p4, lName, ox, oy);
        writeText(
          { x: obj.origin.x + obj.widthMm / 4, y: obj.origin.y + obj.lengthMm / 2 },
          obj.label || obj.mark || 'LIFT',
          160,
          lName,
          ox,
          oy,
        );
      } else if (obj.type === 'column') {
        const hw = obj.widthMm / 2;
        const hd = obj.depthMm / 2;
        writeLwPolyline(
          [
            { x: obj.position.x - hw, y: obj.position.y - hd },
            { x: obj.position.x + hw, y: obj.position.y - hd },
            { x: obj.position.x + hw, y: obj.position.y + hd },
            { x: obj.position.x - hw, y: obj.position.y + hd },
          ],
          lName,
          true,
          ox,
          oy,
        );
        writeText({ x: obj.position.x + hw + 60, y: obj.position.y }, obj.mark, 140, lName, ox, oy);
      } else if (obj.type === 'dimension') {
        writeLine(obj.start, obj.end, lName, ox, oy);
        const lenMm = Math.round(Math.hypot(obj.end.x - obj.start.x, obj.end.y - obj.start.y));
        writeText(
          { x: (obj.start.x + obj.end.x) / 2, y: (obj.start.y + obj.end.y) / 2 + 120 },
          obj.labelOverride ?? `${lenMm} mm`,
          160,
          lName,
          ox,
          oy,
        );
      } else if (obj.type === 'text') {
        writeText(obj.position, obj.text, obj.fontSizeMm, lName, ox, oy);
      }
    }
  });

  out.push(dxfGroup(0, 'ENDSEC'));
  out.push(dxfGroup(0, 'EOF'));
  return out.join('');
}
