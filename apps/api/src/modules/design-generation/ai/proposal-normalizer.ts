import { aiDesignProposalSchema, type AiDesignProposal } from '@orvexa/design-contracts';
import { inferRoomTypeFromLabel } from '@orvexa/drawing-core';
import type { RoomType } from '@orvexa/shared-types';
import { z } from 'zod';
import { AppError } from '../../../common/middleware/error.middleware.ts';

export const CANONICAL_ROOM_TYPES: readonly RoomType[] = [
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
] as const;

export const proposalsArraySchema = z.array(aiDesignProposalSchema).min(1).max(5);

const CANONICAL_ROOM_TYPE_SET = new Set<string>(CANONICAL_ROOM_TYPES);

const ROOM_TYPE_ALIASES: Record<string, RoomType> = {
  LIVING_ROOM: 'LIVING',
  LIVING_HALL: 'LIVING',
  DRAWING_ROOM: 'LIVING',
  HALL: 'LIVING',
  LOUNGE: 'LIVING',
  FAMILY_LOUNGE: 'LIVING',
  FAMILY_ROOM: 'LIVING',
  FOYER: 'LIVING',
  ENTRANCE_FOYER: 'LIVING',
  VERANDA: 'LIVING',
  VERANDAH: 'LIVING',
  PORCH: 'LIVING',
  CORRIDOR: 'LIVING',
  PASSAGE: 'LIVING',
  DINING_ROOM: 'DINING',
  DINING_AREA: 'DINING',
  DINING_HALL: 'DINING',
  KITCHEN_AREA: 'KITCHEN',
  MODULAR_KITCHEN: 'KITCHEN',
  PANTRY: 'KITCHEN',
  MASTER_BED: 'MASTER_BEDROOM',
  M_BEDROOM: 'MASTER_BEDROOM',
  MBED: 'MASTER_BEDROOM',
  PRIMARY_BEDROOM: 'MASTER_BEDROOM',
  GUEST_BEDROOM: 'BEDROOM',
  GUEST_ROOM: 'BEDROOM',
  KIDS_BEDROOM: 'BEDROOM',
  CHILDREN_BEDROOM: 'BEDROOM',
  BED_ROOM: 'BEDROOM',
  BED: 'BEDROOM',
  TOILET: 'BATHROOM',
  WC: 'BATHROOM',
  W_C: 'BATHROOM',
  WASHROOM: 'BATHROOM',
  RESTROOM: 'BATHROOM',
  POWDER_ROOM: 'BATHROOM',
  ATTACHED_BATH: 'BATHROOM',
  COMMON_BATH: 'BATHROOM',
  BATH: 'BATHROOM',
  SHOWER: 'BATHROOM',
  DRESSING: 'BATHROOM',
  DRESSING_ROOM: 'BATHROOM',
  PUJA: 'POOJA',
  PUJA_ROOM: 'POOJA',
  POOJA_ROOM: 'POOJA',
  PRAYER_ROOM: 'POOJA',
  MANDIR: 'POOJA',
  STUDY_ROOM: 'STUDY',
  LIBRARY: 'STUDY',
  OFFICE: 'HOME_OFFICE',
  WORKSPACE: 'HOME_OFFICE',
  WORK_FROM_HOME: 'HOME_OFFICE',
  STORAGE: 'STORE',
  STORE_ROOM: 'STORE',
  PANTRY_STORE: 'STORE',
  CLOSET: 'STORE',
  WASH_AREA: 'UTILITY',
  SERVICE_AREA: 'UTILITY',
  UTILITY_AREA: 'UTILITY',
  SERVICE_YARD: 'UTILITY',
  SITOUT: 'BALCONY',
  SIT_OUT: 'BALCONY',
  DECK: 'BALCONY',
  LOGGIA: 'BALCONY',
  OPEN_TERRACE: 'TERRACE',
  ROOF_TERRACE: 'TERRACE',
  ROOFTOP: 'TERRACE',
  CAR_PARKING: 'PARKING',
  STILT_PARKING: 'PARKING',
  GARAGE: 'PARKING',
  PORTICO: 'PARKING',
  CARPORT: 'PARKING',
  DRIVEWAY: 'PARKING',
  STAIRS: 'STAIRCASE',
  STAIR: 'STAIRCASE',
  STAIRWELL: 'STAIRCASE',
  STAIR_CASE: 'STAIRCASE',
  ELEVATOR: 'LIFT',
  LIFT_SHAFT: 'LIFT',
  OTS: 'COURTYARD',
  OPEN_TO_SKY: 'COURTYARD',
  CENTRAL_COURTYARD: 'COURTYARD',
  ATRIUM: 'COURTYARD',
  SHAFT: 'LIGHT_WELL',
  LIGHTWELL: 'LIGHT_WELL',
  VENTILATION_SHAFT: 'LIGHT_WELL',
  AIR_WELL: 'LIGHT_WELL',
  DUCT: 'LIGHT_WELL',
  LAUNDRY_ROOM: 'LAUNDRY',
  WASHING_AREA: 'LAUNDRY',
};

export function canonicalizeRoomType(rawType: unknown, roomName: string): RoomType {
  if (typeof rawType === 'string') {
    const token = rawType
      .trim()
      .toUpperCase()
      .replace(/[\s/-]+/g, '_')
      .replace(/[^A-Z0-9_]/g, '');
    if (CANONICAL_ROOM_TYPE_SET.has(token)) {
      return token as RoomType;
    }
    if (ROOM_TYPE_ALIASES[token]) {
      return ROOM_TYPE_ALIASES[token];
    }
    return inferRoomTypeFromLabel(`${token.replace(/_/g, ' ')} ${roomName}`);
  }
  return inferRoomTypeFromLabel(roomName);
}

export function extractJsonString(rawText: string): string {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    return trimmed;
  }
  const firstArray = trimmed.indexOf('[');
  const firstObj = trimmed.indexOf('{');
  const start =
    firstArray === -1 ? firstObj : firstObj === -1 ? firstArray : Math.min(firstArray, firstObj);
  if (start === -1) return trimmed;
  const openChar = trimmed[start];
  const closeChar = openChar === '[' ? ']' : '}';
  const end = trimmed.lastIndexOf(closeChar);
  return end > start ? trimmed.slice(start, end + 1) : trimmed.slice(start);
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function extractCandidateArray(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    for (const key of ['proposals', 'alternatives', 'designs', 'layouts', 'items', 'data']) {
      if (Array.isArray(obj[key])) {
        return obj[key] as unknown[];
      }
    }
    if (Array.isArray(obj.rooms)) {
      return [obj];
    }
  }
  return [];
}

export function parseAndNormalizeAiProposals(
  rawText: string,
  options: { requestedCount: number; totalFloors: number },
): AiDesignProposal[] {
  const cleaned = extractJsonString(rawText);
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch (err) {
    throw new AppError(
      502,
      'AI_SCHEMA_VALIDATION_FAILED',
      'AI output could not be parsed as valid JSON.',
      { parseError: err instanceof Error ? err.message : 'Invalid JSON' },
    );
  }

  const maxFloors = Math.min(5, Math.max(0, options.totalFloors - 1));
  const targetLimit = Math.min(5, Math.max(1, options.requestedCount || 3));
  const rawCandidates = extractCandidateArray(parsedJson);

  const normalizedCandidates = rawCandidates
    .slice(0, targetLimit)
    .map((candidate, idx) => {
      if (!candidate || typeof candidate !== 'object') return null;
      const obj = candidate as Record<string, unknown>;
      const rawRooms = Array.isArray(obj.rooms) ? obj.rooms : [];

      const normalizedRooms = rawRooms
        .map((r, rIdx) => {
          if (!r || typeof r !== 'object') return null;
          const roomObj = r as Record<string, unknown>;

          const rawName =
            typeof roomObj.name === 'string' && roomObj.name.trim().length > 0
              ? roomObj.name.trim()
              : typeof roomObj.roomType === 'string' && roomObj.roomType.trim().length > 0
                ? roomObj.roomType.trim()
                : `Room ${rIdx + 1}`;

          const nxRaw = toFiniteNumber(roomObj.nx ?? roomObj.x);
          const nyRaw = toFiniteNumber(roomObj.ny ?? roomObj.y);
          const nwRaw = toFiniteNumber(roomObj.nw ?? roomObj.w ?? roomObj.width);
          const nhRaw = toFiniteNumber(roomObj.nh ?? roomObj.h ?? roomObj.height);

          if (nxRaw === null || nyRaw === null || nwRaw === null || nhRaw === null) {
            return null;
          }

          // Reject clearly nonsensical negative values instead of fabricating geometry
          if (nxRaw < -0.2 || nyRaw < -0.2 || nwRaw <= 0 || nhRaw <= 0) {
            return null;
          }

          // Convert 0..100 percentage coordinates if the model emitted percentages instead of 0..1
          const maxCoord = Math.max(nxRaw, nyRaw, nwRaw, nhRaw);
          const minCoord = Math.min(nxRaw, nyRaw, nwRaw, nhRaw);
          const scale = maxCoord > 1.05 && maxCoord <= 100 && minCoord >= 0 ? 0.01 : 1;

          const nx = round4(clamp(nxRaw * scale, 0, 0.95));
          const ny = round4(clamp(nyRaw * scale, 0, 0.95));
          const nw = round4(clamp(nwRaw * scale, 0.05, Math.max(0.05, 1 - nx)));
          const nh = round4(clamp(nhRaw * scale, 0.05, Math.max(0.05, 1 - ny)));

          const floorRaw = toFiniteNumber(roomObj.floorLevel ?? roomObj.floor ?? 0) ?? 0;
          const floorLevel = clamp(Math.round(floorRaw), 0, maxFloors);

          return {
            name: rawName,
            roomType: canonicalizeRoomType(roomObj.roomType ?? roomObj.type, rawName),
            floorLevel,
            nx,
            ny,
            nw,
            nh,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      if (normalizedRooms.length === 0) return null;

      const rawTitle = typeof obj.title === 'string' ? obj.title.trim() : '';
      const rawStrategy = typeof obj.strategyLabel === 'string' ? obj.strategyLabel.trim() : '';
      const rawExplanation = typeof obj.explanation === 'string' ? obj.explanation.trim() : '';

      const title = rawTitle.length >= 3 ? rawTitle : `Proposal ${String.fromCharCode(65 + idx)}`;
      const strategyLabel =
        rawStrategy.length >= 3 ? rawStrategy : rawTitle.length >= 3 ? rawTitle : 'Spatial Zoning';
      const explanation =
        rawExplanation.length >= 10
          ? rawExplanation
          : `${title} (${strategyLabel}) generated within buildable setbacks.`;

      return {
        title,
        strategyLabel,
        explanation,
        rooms: normalizedRooms,
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  const validated = proposalsArraySchema.safeParse(normalizedCandidates);
  if (!validated.success) {
    throw new AppError(
      502,
      'AI_SCHEMA_VALIDATION_FAILED',
      'AI output failed strict layout schema validation.',
      validated.error.flatten(),
    );
  }

  return validated.data;
}
