import PDFDocument from 'pdfkit';
import { boundingBox, sqMmToSqFt, sqMmToSqM } from '@orvexa/geometry-engine';
import {
  analyzeDrawingPackage,
  generateCrossSection,
  generateElevations,
} from '@orvexa/drawing-core';
import type {
  DrawingDocument,
  DrawingSheetRecord,
  PlotData,
  ProjectRecord,
  ValidationResultData,
} from '@orvexa/shared-types';

export async function generateArchitecturalPdfBuffer(params: {
  project: ProjectRecord;
  plot: PlotData | null;
  drawings: DrawingDocument[];
  validation: ValidationResultData | null;
  packageScope: string;
  sheetMeta?: DrawingSheetRecord | null;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const sheetSize = params.sheetMeta?.sheetSize ?? 'A3';
    const doc = new PDFDocument({ size: sheetSize, layout: 'landscape', margin: 36 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageW = doc.page.width;
    const pageH = doc.page.height;
    const analysis = analyzeDrawingPackage({
      projectId: params.project.id,
      drawings: params.drawings,
      plot: params.plot,
    });

    const drawTitleBlock = (sheetTitle: string, scaleLabel: string) => {
      const meta = params.sheetMeta;
      doc.rect(24, 24, pageW - 48, pageH - 48).lineWidth(1).stroke('#0f172a');
      doc.rect(24, pageH - 96, pageW - 48, 72).fillAndStroke('#f8fafc', '#0f172a');

      // Left cell: Company & Project
      doc
        .fillColor('#0f172a')
        .fontSize(11)
        .font('Helvetica-Bold')
        .text(meta?.companyName || 'ORVEXA ARCHITECT', 36, pageH - 86);
      doc
        .fontSize(8)
        .font('Helvetica')
        .fillColor('#334155')
        .text(
          `Client: ${meta?.clientName || params.project.name} · Site: ${params.project.location}, ${params.project.district}, ${params.project.state}`,
          36,
          pageH - 70,
          { width: 380 },
        );
      doc
        .fontSize(7.5)
        .fillColor('#475569')
        .text(
          `Project ID: ${meta?.projectCode || params.project.code} · Drawn By: ${meta?.drawnBy || 'Architect'} · Checked By: ${meta?.checkedBy || 'Pending'}`,
          36,
          pageH - 52,
          { width: 380 },
        );

      // Divider lines inside Title Block
      doc.moveTo(pageW - 360, pageH - 96).lineTo(pageW - 360, pageH - 24).lineWidth(0.8).stroke('#cbd5e1');

      // Right cell: Sheet Title, Drawing Number, Revision, Date, Scale
      doc
        .fontSize(10.5)
        .font('Helvetica-Bold')
        .fillColor('#0f172a')
        .text(sheetTitle, pageW - 348, pageH - 86, { width: 312, align: 'right' });
      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor('#1e293b')
        .text(
          `DWG NO: ${meta?.drawingNumber || '1 OF 1'}   |   REV: ${meta?.revisionCode || 'R0'}   |   DATE: ${meta?.issueDate || new Date().toISOString().slice(0, 10)}`,
          pageW - 348,
          pageH - 68,
          { width: 312, align: 'right' },
        );
      doc
        .fontSize(7.5)
        .font('Helvetica')
        .fillColor('#475569')
        .text(
          `Scale: ${meta?.scale || scaleLabel} · Canonical Units: mm · Built-Up: ${analysis.totalBuiltUpSqFt} sq.ft`,
          pageW - 348,
          pageH - 50,
          { width: 312, align: 'right' },
        );
    };

    const drawFloorOrSiteSheet = (
      title: string,
      drawing: DrawingDocument | null,
      showSetbacks: boolean,
    ) => {
      drawTitleBlock(title, drawing?.scale ?? '1:100');

      const boxPts = [
        ...(params.plot?.verticesMm ?? []),
        ...(drawing?.objects.flatMap((o) => {
          if (o.type === 'wall') return [o.start, o.end];
          if (o.type === 'room') return o.polygon;
          if (o.type === 'lift' || o.type === 'staircase') {
            return [o.origin, { x: o.origin.x + o.widthMm, y: o.origin.y + o.lengthMm }];
          }
          if (o.type === 'column') return [o.position];
          return [];
        }) ?? []),
      ];
      const b = boundingBox(boxPts);
      const spanW = Math.max(4000, b.widthMm);
      const spanH = Math.max(4000, b.heightMm);

      const vpX = 60;
      const vpY = 56;
      const vpW = pageW - 120;
      const vpH = pageH - 180;
      const scale = Math.min(vpW / spanW, vpH / spanH) * 0.85;
      const offsetX = vpX + (vpW - spanW * scale) / 2;
      const offsetY = vpY + (vpH - spanH * scale) / 2;

      const toPdf = (p: { x: number; y: number }) => ({
        x: offsetX + (p.x - b.minX) * scale,
        y: offsetY + (spanH - (p.y - b.minY)) * scale,
      });

      // Plot boundary
      if (params.plot && params.plot.verticesMm.length >= 3) {
        const pts = params.plot.verticesMm.map(toPdf);
        doc.save();
        doc.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) doc.lineTo(pts[i].x, pts[i].y);
        doc.closePath().lineWidth(1.2).dash(6, { space: 3 }).stroke('#0284c7');
        doc.restore();
      }

      // Buildable envelope
      if (showSetbacks && params.validation && params.validation.buildableEnvelopeMm.length >= 3) {
        const envPts = params.validation.buildableEnvelopeMm.map(toPdf);
        doc.save();
        doc.moveTo(envPts[0].x, envPts[0].y);
        for (let i = 1; i < envPts.length; i++) doc.lineTo(envPts[i].x, envPts[i].y);
        doc.closePath().lineWidth(1).dash(3, { space: 3 }).stroke('#d97706');
        doc.restore();
      }

      if (drawing) {
        for (const obj of drawing.objects) {
          if (obj.type === 'room' && obj.polygon.length >= 3) {
            const pts = obj.polygon.map(toPdf);
            doc.save();
            doc.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) doc.lineTo(pts[i].x, pts[i].y);
            doc.closePath().fillAndStroke('#f8fafc', '#cbd5e1');
            const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
            const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
            doc
              .fillColor('#0f172a')
              .fontSize(8)
              .font('Helvetica-Bold')
              .text(obj.name, cx - 45, cy - 8, { width: 90, align: 'center' });
            doc
              .fillColor('#64748b')
              .fontSize(7)
              .font('Helvetica')
              .text(`${(obj.widthMm / 1000).toFixed(2)}m x ${(obj.depthMm / 1000).toFixed(2)}m`, cx - 45, cy + 3, {
                width: 90,
                align: 'center',
              });
            doc.restore();
          }
        }

        for (const obj of drawing.objects) {
          if (obj.type === 'wall') {
            const p1 = toPdf(obj.start);
            const p2 = toPdf(obj.end);
            doc
              .moveTo(p1.x, p1.y)
              .lineTo(p2.x, p2.y)
              .lineWidth(Math.max(1.2, obj.thicknessMm * scale))
              .stroke(obj.isExternal ? '#0f172a' : '#475569');
          } else if (obj.type === 'window') {
            const c = toPdf(obj.position);
            const hw = (obj.widthMm * scale) / 2;
            doc.rect(c.x - hw, c.y - 2, hw * 2, 4).fillAndStroke('#bae6fd', '#0284c7');
            if (obj.mark) {
              doc.fillColor('#0369a1').fontSize(6.5).font('Helvetica-Bold').text(obj.mark, c.x - 10, c.y - 10);
            }
          } else if (obj.type === 'door') {
            const c = toPdf(obj.position);
            doc.circle(c.x, c.y, Math.max(4, obj.widthMm * scale * 0.4)).lineWidth(0.8).stroke('#0369a1');
            if (obj.mark) {
              doc.fillColor('#0369a1').fontSize(6.5).font('Helvetica-Bold').text(obj.mark, c.x + 5, c.y - 4);
            }
          } else if (obj.type === 'staircase') {
            const tl = toPdf({ x: obj.origin.x, y: obj.origin.y + obj.lengthMm });
            doc
              .rect(tl.x, tl.y, obj.widthMm * scale, obj.lengthMm * scale)
              .lineWidth(0.9)
              .stroke('#7c3aed');
          } else if (obj.type === 'lift') {
            const tl = toPdf({ x: obj.origin.x, y: obj.origin.y + obj.lengthMm });
            const wPx = obj.widthMm * scale;
            const hPx = obj.lengthMm * scale;
            doc.rect(tl.x, tl.y, wPx, hPx).lineWidth(1).stroke('#be185d');
            doc.moveTo(tl.x, tl.y).lineTo(tl.x + wPx, tl.y + hPx).lineWidth(0.6).stroke('#be185d');
            doc.moveTo(tl.x + wPx, tl.y).lineTo(tl.x, tl.y + hPx).lineWidth(0.6).stroke('#be185d');
            doc.fillColor('#9d174d').fontSize(6.5).font('Helvetica-Bold').text(obj.label || 'LIFT', tl.x + 3, tl.y + hPx / 2 - 4);
          } else if (obj.type === 'column') {
            const tl = toPdf({ x: obj.position.x - obj.widthMm / 2, y: obj.position.y + obj.depthMm / 2 });
            const wPx = Math.max(4, obj.widthMm * scale);
            const hPx = Math.max(4, obj.depthMm * scale);
            doc.rect(tl.x, tl.y, wPx, hPx).fillAndStroke('#f59e0b', '#78350f');
            doc.fillColor('#78350f').fontSize(6.5).font('Helvetica-Bold').text(obj.mark, tl.x + wPx + 2, tl.y);
          }
        }
      }
    };

    const includePlans =
      params.packageScope === 'COMPLETE_PACKAGE' ||
      params.packageScope === 'FLOOR_PLAN_ONLY' ||
      params.packageScope === 'SITE_PLAN';

    let pagesRendered = 0;

    if (includePlans) {
      if (params.drawings.length > 0) {
        params.drawings.forEach((drw) => {
          if (pagesRendered > 0) doc.addPage();
          drawFloorOrSiteSheet(`${drw.floorLabel} — Plan (v${drw.versionNumber})`, drw, true);
          pagesRendered += 1;
        });
      } else {
        drawFloorOrSiteSheet('Site & Plot Plan', null, true);
        pagesRendered += 1;
      }
    }

    if (
      params.packageScope === 'COMPLETE_PACKAGE' ||
      params.packageScope === 'WINDOW_DOOR_MARKING'
    ) {
      if (pagesRendered > 0) doc.addPage();
      drawTitleBlock('Window & Door Marking Schedule', 'N.T.S');
      pagesRendered += 1;

      let y = 52;
      doc.fontSize(12).font('Helvetica-Bold').fillColor('#0f172a').text('Door, Window & Ventilator Marking Schedule', 44, y);
      y += 22;

      if (analysis.openingSchedule.length === 0) {
        doc.fontSize(9.5).font('Helvetica').fillColor('#475569').text('No marked doors or windows defined on active floor drawings.', 44, y);
      } else {
        doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#334155')
          .text('MARK        TYPE            WIDTH (mm)     HEIGHT (mm)     SILL (mm)     QTY     FLOORS', 44, y);
        y += 16;
        doc.moveTo(44, y - 4).lineTo(pageW - 44, y - 4).lineWidth(0.6).stroke('#cbd5e1');
        for (const row of analysis.openingSchedule.slice(0, 24)) {
          doc.fontSize(8.5).font('Helvetica').fillColor('#0f172a').text(
            `${row.mark.padEnd(10)}  ${row.kind.padEnd(14)}  ${String(row.widthMm).padEnd(13)}  ${String(row.heightMm).padEnd(14)}  ${String(row.sillHeightMm).padEnd(12)}  ${String(row.count).padEnd(6)}  ${row.floors.join(', ')}`,
            44,
            y,
          );
          y += 16;
        }
      }
    }

    if (
      params.packageScope === 'COMPLETE_PACKAGE' ||
      params.packageScope === 'STRUCTURAL_COORDINATION'
    ) {
      if (pagesRendered > 0) doc.addPage();
      drawTitleBlock('Structural Coordination Layout Reference', '1:100');
      pagesRendered += 1;

      let y = 52;
      doc.fontSize(12).font('Helvetica-Bold').fillColor('#0f172a').text('Architectural Column & Vertical Core Coordination Schedule', 44, y);
      y += 20;
      doc.rect(44, y, pageW - 88, 36).fillAndStroke('#fef3c7', '#d97706');
      doc.fillColor('#78350f').fontSize(8.5).font('Helvetica-Bold').text(analysis.structuralEngineeringNotice, 52, y + 8, { width: pageW - 104 });
      y += 50;

      if (analysis.columnSchedule.length === 0) {
        doc.fontSize(9).font('Helvetica').fillColor('#475569').text('No column coordination markers placed yet.', 44, y);
      } else {
        for (const col of analysis.columnSchedule.slice(0, 22)) {
          doc.fontSize(9).font('Helvetica').fillColor('#0f172a')
            .text(`${col.mark} · ${col.widthMm} x ${col.depthMm} mm · Qty ${col.count} · Floors: ${col.floors.join(', ')}`, 44, y);
          y += 16;
        }
      }
    }

    if (
      (params.packageScope === 'COMPLETE_PACKAGE' || params.packageScope === 'ELEVATIONS_SECTIONS') &&
      params.drawings.length > 0
    ) {
      if (pagesRendered > 0) doc.addPage();
      drawTitleBlock('Architectural Elevations & Section', '1:100');
      pagesRendered += 1;

      const elevations = generateElevations(params.drawings);
      const section = generateCrossSection(params.drawings, 'X');

      let cursorY = 55;
      for (const elev of elevations.slice(0, 2)) {
        doc.fontSize(10).font('Helvetica-Bold').fillColor('#0f172a').text(`${elev.view} ELEVATION`, 48, cursorY);
        cursorY += 16;
        const maxDrawW = pageW - 120;
        const sc = Math.min(maxDrawW / elev.totalWidthMm, 130 / elev.totalHeightMm);
        const baseY = cursorY + elev.totalHeightMm * sc;
        doc.moveTo(48, baseY).lineTo(48 + elev.totalWidthMm * sc, baseY).lineWidth(1.5).stroke('#334155');
        for (const lvl of elev.levels) {
          const yTop = baseY - lvl.topElevationMm * sc;
          const h = (lvl.topElevationMm - lvl.baseElevationMm) * sc;
          doc.rect(48, yTop, elev.totalWidthMm * sc, h).lineWidth(1).stroke('#0f172a');
          for (const op of lvl.openings) {
            const ox = 48 + op.x * sc;
            const oy = baseY - (lvl.baseElevationMm + op.sillOffsetMm + op.heightMm) * sc;
            doc.rect(ox, oy, op.width * sc, op.heightMm * sc).fillAndStroke('#e0f2fe', '#0284c7');
          }
        }
        cursorY = baseY + 26;
      }

      doc.fontSize(10).font('Helvetica-Bold').fillColor('#0f172a').text(`${section.label} (Ground to Roof)`, 48, cursorY);
      cursorY += 16;
      doc
        .fontSize(8.5)
        .font('Helvetica')
        .fillColor('#334155')
        .text(
          section.floors
            .map((f) => `${f.label}: Floor +${f.floorTopMm}mm · Clear Height ${f.clearHeightMm}mm · Cut Walls: ${f.cutWalls.length}`)
            .join('   |   '),
          48,
          cursorY,
        );
    }

    if (params.packageScope === 'COMPLETE_PACKAGE' || params.packageScope === 'VALIDATION_REPORT') {
      if (pagesRendered > 0) doc.addPage();
      drawTitleBlock('Regulatory, Area & Inconsistency Validation Report', 'N/A');
      let y = 52;
      doc.fontSize(13).font('Helvetica-Bold').fillColor('#0f172a').text('Project Validation & Area Audit Summary', 48, y);
      y += 24;

      if (params.plot) {
        doc
          .fontSize(10)
          .font('Helvetica')
          .fillColor('#334155')
          .text(
            `Plot Area: ${params.plot.validation.areaSqFt} sq.ft (${sqMmToSqM(params.plot.validation.areaMm2)} sq.m) · Perimeter: ${(params.plot.validation.perimeterMm / 1000).toFixed(2)} m · North: ${params.plot.northAngleDeg}°`,
            48,
            y,
          );
        y += 18;
      }

      if (params.validation) {
        doc
          .fontSize(10)
          .font('Helvetica-Bold')
          .fillColor(params.validation.overallStatus === 'PASS' ? '#16a34a' : '#d97706')
          .text(`Overall Status: ${params.validation.overallStatus}`, 48, y);
        y += 18;
        doc
          .fontSize(9.5)
          .font('Helvetica')
          .fillColor('#334155')
          .text(
            `Site Coverage: ${params.validation.groundCoveragePercent}% · Achieved FSI: ${params.validation.achievedFsi} · Built-Up Area: ${sqMmToSqFt(params.validation.totalBuiltUpAreaMm2)} sq.ft`,
            48,
            y,
          );
        y += 18;
        doc.text(
          `Setbacks Evaluated (mm): Front ${params.validation.setbacksEvaluated.frontMm} · Rear ${params.validation.setbacksEvaluated.rearMm} · Left ${params.validation.setbacksEvaluated.leftMm} · Right ${params.validation.setbacksEvaluated.rightMm}`,
          48,
          y,
        );
        y += 22;

        doc.fontSize(10).font('Helvetica-Bold').fillColor('#0f172a').text('Findings, Inconsistencies & Notices:', 48, y);
        y += 16;
        if (params.validation.issues.length === 0) {
          doc.fontSize(9).font('Helvetica').fillColor('#16a34a').text('No geometric or configured regulatory violations detected.', 48, y);
          y += 16;
        } else {
          for (const issue of params.validation.issues.slice(0, 10)) {
            doc
              .fontSize(9)
              .font('Helvetica-Bold')
              .fillColor(issue.severity === 'ERROR' ? '#dc2626' : '#d97706')
              .text(`[${issue.severity}] ${issue.code}: ${issue.message}`, 48, y);
            y += 13;
            doc.fontSize(8.5).font('Helvetica').fillColor('#475569').text(issue.details, 60, y);
            y += 15;
          }
        }

        y += 8;
        doc
          .fontSize(8)
          .font('Helvetica-Oblique')
          .fillColor('#64748b')
          .text(params.validation.certificationDisclaimer, 48, y, { width: pageW - 96 });
      } else {
        doc.fontSize(10).font('Helvetica').fillColor('#475569').text('Validation has not been executed yet.', 48, y);
      }
    }

    doc.end();
  });
}
