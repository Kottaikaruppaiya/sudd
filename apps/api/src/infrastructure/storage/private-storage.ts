import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../../config/env.ts';

export interface StoredFileMeta {
  storagePath: string;
  sizeBytes: number;
  sha256: string;
}

export interface FileStorageProvider {
  writePrivateFile(subFolder: string, fileName: string, content: Buffer | string): Promise<StoredFileMeta>;
  readPrivateFile(storagePath: string): Promise<Buffer>;
  verifyIntegrity(storagePath: string, expectedSha256: string): Promise<boolean>;
  getTotalUsedBytes(): Promise<number>;
}

class LocalPrivateFilesystemStorage implements FileStorageProvider {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
    fs.mkdirSync(path.join(this.rootDir, 'projects'), { recursive: true });
    fs.mkdirSync(path.join(this.rootDir, 'exports'), { recursive: true });
    fs.mkdirSync(path.join(this.rootDir, 'temporary'), { recursive: true });
  }

  private resolveSafePath(relativePath: string): string {
    const resolved = path.resolve(this.rootDir, relativePath);
    if (!resolved.startsWith(this.rootDir + path.sep) && resolved !== this.rootDir) {
      throw new Error('Forbidden storage path traversal attempt');
    }
    return resolved;
  }

  async writePrivateFile(
    subFolder: string,
    fileName: string,
    content: Buffer | string,
  ): Promise<StoredFileMeta> {
    const sanitizedName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const relPath = path.join(subFolder, `${Date.now()}-${sanitizedName}`);
    const fullPath = this.resolveSafePath(relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    const buf = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
    fs.writeFileSync(fullPath, buf);
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    return {
      storagePath: relPath,
      sizeBytes: buf.byteLength,
      sha256,
    };
  }

  async readPrivateFile(storagePath: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(storagePath);
    return fs.readFileSync(fullPath);
  }

  async verifyIntegrity(storagePath: string, expectedSha256: string): Promise<boolean> {
    const buf = await this.readPrivateFile(storagePath);
    const actual = crypto.createHash('sha256').update(buf).digest('hex');
    return actual === expectedSha256;
  }

  async getTotalUsedBytes(): Promise<number> {
    const walk = (dir: string): number => {
      if (!fs.existsSync(dir)) return 0;
      let total = 0;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) total += walk(p);
        else total += fs.statSync(p).size;
      }
      return total;
    };
    return walk(this.rootDir);
  }
}

export const privateStorage: FileStorageProvider = new LocalPrivateFilesystemStorage(
  env.privateStorageDir,
);
