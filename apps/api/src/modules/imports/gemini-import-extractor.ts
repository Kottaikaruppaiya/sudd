import { GoogleGenAI, Type } from '@google/genai';
import { sqMmToSqFt } from '@orvexa/geometry-engine';
import { inferRoomTypeFromLabel } from '@orvexa/drawing-core';
import type { ExtractedProjectProposal, FloorKind } from '@orvexa/shared-types';
import { env } from '../../config/env.ts';
import { AppError } from '../../common/middleware/error.middleware.ts';

export async function extractImportWithGeminiMultimodal(params: {
  fileBuffer: Buffer;
  mimeType: string;
  fileName: string;
}): Promise<{ proposal: ExtractedProjectProposal; modelUsed: string }> {
  if (!env.geminiApiKey) {
    throw new AppError(
      400,
      'AI_NOT_CONFIGURED',
      'GEMINI_API_KEY is not configured in server environment. Use deterministic PDF/DXF extraction or manual designer verification.',
    );
  }

  const ai = new GoogleGenAI({
    apiKey: env.geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  const base64Data = params.fileBuffer.toString('base64');
  const modelName = env.aiModel || 'gemini-4-hydrogen';

  const prompt = `You are a senior architectural CAD digitizer inspecting an architectural drawing (${params.fileName}).
Extract ONLY measurements, room names, floor labels, title-block fields, lift/stair dimensions, and door/window schedule entries explicitly visible on the drawing.
Never invent or fabricate missing numbers; omit unknown dimensions or set null.
Convert extracted imperial feet/inches accurately to millimetres (1 ft = 304.8 mm, 1 in = 25.4 mm).`;

  const response = await ai.models.generateContent({
    model: modelName,
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: base64Data,
            },
          },
          { text: prompt },
        ],
      },
    ],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          clientName: { type: Type.STRING },
          siteLocation: { type: Type.STRING },
          projectCode: { type: Type.STRING },
          companyName: { type: Type.STRING },
          drawingTitle: { type: Type.STRING },
          drawingNumber: { type: Type.STRING },
          revisionCode: { type: Type.STRING },
          issueDate: { type: Type.STRING },
          drawnBy: { type: Type.STRING },
          statedSiteAreaSqFt: { type: Type.NUMBER, nullable: true },
          statedTotalBuiltUpSqFt: { type: Type.NUMBER, nullable: true },
          plotWidthMm: { type: Type.NUMBER, nullable: true },
          plotDepthMm: { type: Type.NUMBER, nullable: true },
          floors: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                level: { type: Type.INTEGER },
                label: { type: Type.STRING },
                floorKind: { type: Type.STRING },
                statedBuiltUpSqFt: { type: Type.NUMBER, nullable: true },
                hasLift: { type: Type.BOOLEAN },
              },
              required: ['level', 'label'],
            },
          },
          rooms: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                floorLevel: { type: Type.INTEGER },
                floorLabel: { type: Type.STRING },
                rawDimensionText: { type: Type.STRING },
                widthMm: { type: Type.NUMBER },
                depthMm: { type: Type.NUMBER },
              },
              required: ['name', 'widthMm', 'depthMm'],
            },
          },
          openings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                mark: { type: Type.STRING },
                kind: { type: Type.STRING },
                rawSizeText: { type: Type.STRING },
                widthMm: { type: Type.NUMBER },
                heightMm: { type: Type.NUMBER },
              },
              required: ['mark', 'widthMm', 'heightMm'],
            },
          },
          liftWidthMm: { type: Type.NUMBER, nullable: true },
          liftLengthMm: { type: Type.NUMBER, nullable: true },
        },
        required: ['clientName', 'floors', 'rooms'],
      },
    },
  });

  const rawText = response.text?.trim() || '{}';
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonText = fenced?.[1]?.trim() || rawText;
  const parsed = JSON.parse(jsonText) as {
    clientName?: string;
    siteLocation?: string;
    projectCode?: string;
    companyName?: string;
    drawingTitle?: string;
    drawingNumber?: string;
    revisionCode?: string;
    issueDate?: string;
    drawnBy?: string;
    statedSiteAreaSqFt?: number | null;
    statedTotalBuiltUpSqFt?: number | null;
    plotWidthMm?: number | null;
    plotDepthMm?: number | null;
    floors?: Array<{
      level: number;
      label: string;
      floorKind?: string;
      statedBuiltUpSqFt?: number | null;
      hasLift?: boolean;
    }>;
    rooms?: Array<{
      name: string;
      floorLevel?: number;
      floorLabel?: string;
      rawDimensionText?: string;
      widthMm: number;
      depthMm: number;
    }>;
    openings?: Array<{
      mark: string;
      kind?: string;
      rawSizeText?: string;
      widthMm: number;
      heightMm: number;
    }>;
    liftWidthMm?: number | null;
    liftLengthMm?: number | null;
  };

  const floors =
    parsed.floors && parsed.floors.length > 0
      ? parsed.floors.map((f, idx) => ({
          level: Number.isInteger(f.level) ? f.level : idx,
          label: f.label || `Floor ${idx}`,
          floorKind: (['STILT', 'GROUND', 'TYPICAL', 'UPPER', 'TERRACE', 'HEAD_ROOM', 'MACHINE_ROOM'].includes(
            (f.floorKind || '').toUpperCase(),
          )
            ? (f.floorKind || '').toUpperCase()
            : idx === 0
              ? 'GROUND'
              : 'UPPER') as FloorKind,
          floorHeightMm: 3000,
          statedBuiltUpSqFt: f.statedBuiltUpSqFt ?? null,
          hasLift: Boolean(f.hasLift || parsed.liftWidthMm),
          hasStaircase: true,
        }))
      : [
          {
            level: 0,
            label: 'Ground Floor',
            floorKind: 'GROUND' as FloorKind,
            floorHeightMm: 3000,
            statedBuiltUpSqFt: null,
            hasLift: Boolean(parsed.liftWidthMm),
            hasStaircase: true,
          },
        ];

  return {
    modelUsed: modelName,
    proposal: {
      metadata: {
        clientName: parsed.clientName || '',
        siteLocation: parsed.siteLocation || '',
        projectCode: parsed.projectCode || '',
        companyName: parsed.companyName || '',
        companyAddress: '',
        drawingTitle: parsed.drawingTitle || params.fileName,
        drawingNumber: parsed.drawingNumber || '1 OF 1',
        revisionCode: parsed.revisionCode || 'R0',
        issueDate: parsed.issueDate || new Date().toISOString().slice(0, 10),
        drawnBy: parsed.drawnBy || '',
        scale: 'N.T.S',
        northDirection: null,
        roadSideDescription: '',
        statedSiteAreaSqFt: parsed.statedSiteAreaSqFt ?? null,
        statedTotalBuiltUpSqFt: parsed.statedTotalBuiltUpSqFt ?? null,
        plotWidthMm: parsed.plotWidthMm ?? null,
        plotDepthMm: parsed.plotDepthMm ?? null,
        rawDimensionTokens: [],
        rawAnnotations: [],
      },
      floors,
      rooms: (parsed.rooms ?? []).map((r, i) => ({
        id: `ai-room-${i + 1}`,
        name: r.name,
        roomType: inferRoomTypeFromLabel(r.name),
        floorLevel: r.floorLevel ?? 0,
        floorLabel: r.floorLabel || floors[r.floorLevel ?? 0]?.label || 'Ground Floor',
        rawDimensionText: r.rawDimensionText || '',
        widthMm: Math.max(600, Math.round(r.widthMm)),
        depthMm: Math.max(600, Math.round(r.depthMm)),
        statedAreaSqFt: null,
        computedAreaSqFt: sqMmToSqFt(Math.max(600, r.widthMm) * Math.max(600, r.depthMm)),
      })),
      openingSchedule: (parsed.openings ?? []).map((op, i) => ({
        id: `ai-op-${i + 1}`,
        mark: op.mark.toUpperCase(),
        kind:
          op.kind === 'DOOR' || op.mark.toUpperCase().startsWith('D')
            ? 'DOOR'
            : op.kind === 'VENTILATOR' || op.mark.toUpperCase().startsWith('V')
              ? 'VENTILATOR'
              : 'WINDOW',
        rawSizeText: op.rawSizeText || '',
        widthMm: Math.max(300, Math.round(op.widthMm)),
        heightMm: Math.max(300, Math.round(op.heightMm)),
        sillHeightMm: op.mark.toUpperCase().startsWith('W') ? 900 : 0,
        count: 1,
      })),
      liftWidthMm: parsed.liftWidthMm ?? null,
      liftLengthMm: parsed.liftLengthMm ?? null,
      columnMarks: [],
      notes: [`Structured extraction performed via ${modelName}; requires designer verification.`],
    },
  };
}
