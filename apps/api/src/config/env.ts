import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { FloorCapMode } from '@orvexa/shared-types';

dotenv.config();

const rawFloorMode = process.env.MAX_FLOOR_INTERPRETATION;
const defaultFloorCapMode: FloorCapMode =
  rawFloorMode === 'FIVE_TOTAL_STOREYS' ? 'FIVE_TOTAL_STOREYS' : 'GROUND_PLUS_FIVE';

const privateStorageDir = path.resolve(process.cwd(), process.env.PRIVATE_STORAGE_DIR || 'storage');

function resolveSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  const secretPath = path.join(privateStorageDir, 'runtime', '.session-secret');
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    fs.mkdirSync(path.dirname(secretPath), { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 3000),
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  aiProvider: 'gemini' as const,
  aiModel: process.env.AI_MODEL || 'gemini-4-hydrogen',
  sessionSecret: resolveSessionSecret(),
  sessionTtlHours: Math.max(1, Number(process.env.SESSION_TTL_HOURS || 24)),
  databaseUrl: process.env.DATABASE_URL || '',
  redisUrl: process.env.REDIS_URL || '',
  privateStorageDir,
  defaultFloorCapMode,
};
