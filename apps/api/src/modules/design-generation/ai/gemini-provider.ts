import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { AiDesignProposal } from '@orvexa/design-contracts';
import { env } from '../../../config/env.ts';
import { db } from '../../../infrastructure/database/local-store.ts';
import { AppError } from '../../../common/middleware/error.middleware.ts';
import type { AiDesignProvider, AiGenerationInput } from './ai-provider.interface.ts';
import {
  CANONICAL_ROOM_TYPES,
  parseAndNormalizeAiProposals,
} from './proposal-normalizer.ts';

function extractProviderErrorInfo(err: unknown): {
  statusCode: number;
  code: string;
  message: string;
  retryable: boolean;
} {
  const rawMessage = err instanceof Error ? err.message : 'Failed to communicate with Gemini API.';
  let statusCode = 502;
  let upstreamStatus = '';
  let cleanMessage = rawMessage;

  try {
    const parsed = JSON.parse(rawMessage) as {
      error?: { code?: number; message?: string; status?: string };
    };
    if (parsed?.error) {
      if (typeof parsed.error.code === 'number') statusCode = parsed.error.code;
      if (typeof parsed.error.status === 'string') upstreamStatus = parsed.error.status;
      if (typeof parsed.error.message === 'string') cleanMessage = parsed.error.message;
    }
  } catch {
    const statusObj = err as { status?: number; code?: number };
    if (typeof statusObj?.status === 'number') statusCode = statusObj.status;
  }

  const retryable =
    statusCode === 429 ||
    statusCode === 503 ||
    statusCode === 504 ||
    upstreamStatus === 'UNAVAILABLE' ||
    upstreamStatus === 'RESOURCE_EXHAUSTED' ||
    /high demand|temporarily unavailable|rate limit|timeout|ECONNRESET/i.test(cleanMessage);

  const code =
    statusCode === 503 || upstreamStatus === 'UNAVAILABLE'
      ? 'AI_SERVICE_UNAVAILABLE'
      : statusCode === 429 || upstreamStatus === 'RESOURCE_EXHAUSTED'
        ? 'AI_RATE_LIMITED'
        : 'AI_PROVIDER_ERROR';

  return {
    statusCode: statusCode >= 400 && statusCode < 600 ? statusCode : 502,
    code,
    message: cleanMessage,
    retryable,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GeminiAiDesignProvider implements AiDesignProvider {
  readonly providerName = 'gemini';

  async generateLayoutProposals(input: AiGenerationInput): Promise<{
    proposals: AiDesignProposal[];
    metadata: { provider: string; model: string; latencyMs: number };
  }> {
    if (!env.geminiApiKey || env.geminiApiKey === 'MY_GEMINI_API_KEY') {
      throw new AppError(
        400,
        'AI_API_KEY_NOT_CONFIGURED',
        'GEMINI_API_KEY is not configured in environment secrets. Configure GEMINI_API_KEY or switch generation mode to Deterministic Layout Packing.',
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

    const startMs = Date.now();
    const model = db.read().systemConfig.aiModel || env.aiModel || 'gemini-4-hydrogen';
    const maxFloorIdx = Math.max(0, input.requirements.totalFloors - 1);
    const supportsThinkingLevel = model.startsWith('gemini-4') || model.startsWith('gemini-3');

    const floorList = input.requirements.floors
      .slice(0, input.requirements.totalFloors)
      .map((f) => `Level ${f.level}: ${f.label} (${f.floorHeightMm}mm height)`)
      .join('; ');

    const roomList = input.requirements.rooms
      .map(
        (r) =>
          `${r.name} (${r.type}, floor ${r.floorLevel}, qty ${r.quantity}, pref ${r.preferredWidthMm}x${r.preferredDepthMm}mm, orientation ${r.preferredOrientation})`,
      )
      .join('\n');

    const prompt = [
      `Design up to ${input.requestedCount} meaningfully distinct residential floor plan layout proposals.`,
      `Buildable Envelope Bounding Box: ${Math.round(input.envelopeWidthMm)} mm wide x ${Math.round(input.envelopeHeightMm)} mm deep.`,
      `North Angle: ${input.plot.northAngleDeg} deg. Building Type: ${input.requirements.buildingType}.`,
      `Floors: ${floorList}`,
      `Required Rooms:\n${roomList}`,
      `Vastu Enabled: ${input.vastu.enabled}.`,
      input.promptInstructions ? `Additional Architect Notes: ${input.promptInstructions}` : '',
      `CRITICAL RULES: Output normalized coordinates strictly in [0, 1] (nx in 0..0.95, ny in 0..0.95, nw in 0.05..1, nh in 0.05..1, nx+nw <= 1, ny+nh <= 1) so rooms tile cleanly inside the buildable envelope without overlapping on the same floorLevel (0..${maxFloorIdx}). Use ONLY the allowed roomType enum values. Include STAIRCASE aligned at the same (nx, ny) across floors if totalFloors > 1.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const maxAttempts = 2;
    let lastErr: unknown = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction:
              'You are an architectural space-planning assistant. Return strictly valid JSON arrays of distinct floor plan zoning proposals using normalized 0..1 coordinates inside the buildable envelope and exact roomType enum codes. Do not invent regulatory approvals.',
            responseMimeType: 'application/json',
            ...(supportsThinkingLevel
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  strategyLabel: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  rooms: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        roomType: {
                          type: Type.STRING,
                          enum: [...CANONICAL_ROOM_TYPES],
                        },
                        floorLevel: { type: Type.INTEGER },
                        nx: { type: Type.NUMBER },
                        ny: { type: Type.NUMBER },
                        nw: { type: Type.NUMBER },
                        nh: { type: Type.NUMBER },
                      },
                      required: ['name', 'roomType', 'floorLevel', 'nx', 'ny', 'nw', 'nh'],
                    },
                  },
                },
                required: ['title', 'strategyLabel', 'explanation', 'rooms'],
              },
            },
          },
        });

        const rawText = (response.text ?? '').trim();
        if (!rawText) {
          throw new AppError(502, 'AI_EMPTY_RESPONSE', 'Gemini returned an empty design payload.');
        }

        const proposals = parseAndNormalizeAiProposals(rawText, {
          requestedCount: input.requestedCount,
          totalFloors: input.requirements.totalFloors,
        });

        return {
          proposals,
          metadata: {
            provider: this.providerName,
            model,
            latencyMs: Date.now() - startMs,
          },
        };
      } catch (err) {
        lastErr = err;
        const elapsedMs = Date.now() - startMs;
        if (err instanceof AppError) {
          if (err.code === 'AI_EMPTY_RESPONSE' && attempt < maxAttempts && elapsedMs < 12000) {
            await sleep(600);
            continue;
          }
          throw err;
        }
        const info = extractProviderErrorInfo(err);
        if (info.retryable && attempt < maxAttempts && elapsedMs < 12000) {
          await sleep(800);
          continue;
        }
        throw new AppError(info.statusCode, info.code, info.message);
      }
    }

    const finalInfo = extractProviderErrorInfo(lastErr);
    throw new AppError(finalInfo.statusCode, finalInfo.code, finalInfo.message);
  }
}
