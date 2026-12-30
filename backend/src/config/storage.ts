import { Readable } from 'node:stream';
import { getCfEnv, isCloudflareWorkers } from './cfContext';
import { env } from './env';
import { AppError } from '../middleware/error.middleware';

export interface StorageStreamResult {
  stream: Readable;
  totalSize: number;
  start: number;
  end: number;
  isPartial: boolean;
}

export interface StorageAdapter {
  driver: 'local' | 's3' | 'r2';
  ensureDirs(): void;
  saveBuffer(
    buffer: Buffer,
    subDir: string,
    ext: string
  ): Promise<{ storageKey: string; size: number; sha256: string }>;
  saveChunk(uploadId: string, chunkIndex: number, buffer: Buffer): Promise<void>;
  assembleChunks(
    uploadId: string,
    totalChunks: number,
    subDir: string,
    ext: string
  ): Promise<{ storageKey: string; size: number; sha256: string; filePath: string }>;
  cleanupChunks(uploadId: string): Promise<void>;
  getAbsolutePath(storageKey: string): string;
  exists(storageKey: string): Promise<boolean>;
  getStat(storageKey: string): Promise<{ size: number } | null>;
  getReadStream(storageKey: string, rangeHeader?: string): Promise<StorageStreamResult>;
  deleteFile(storageKey: string): Promise<void>;
}

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v']);
const ALLOWED_PDF_MIMES = new Set(['application/pdf']);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const ALLOWED_VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm']);
export const ALLOWED_PDF_EXTS = new Set(['.pdf']);
export const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function getExtname(filename: string): string {
  const base = getBasename(filename);
  const idx = base.lastIndexOf('.');
  return idx >= 0 ? base.slice(idx).toLowerCase() : '';
}

function getBasename(filename: string): string {
  const parts = filename.split(/[/\\]/);
  return parts[parts.length - 1] || filename;
}

function randomHex(byteLen: number): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function sanitizeFileName(name: string): string {
  return getBasename(name)
    .replace(/[^a-zA-Z0-9._\- ]/g, '_')
    .slice(0, 200);
}

export function isAllowedVideo(mimeType: string, originalName: string): boolean {
  const ext = getExtname(originalName);
  return (
    ALLOWED_VIDEO_EXTS.has(ext) &&
    (ALLOWED_VIDEO_MIMES.has(mimeType.toLowerCase()) || mimeType === 'application/octet-stream')
  );
}

export function isAllowedPdf(mimeType: string, originalName: string): boolean {
  const ext = getExtname(originalName);
  return (
    ALLOWED_PDF_EXTS.has(ext) &&
    (ALLOWED_PDF_MIMES.has(mimeType.toLowerCase()) || mimeType === 'application/octet-stream')
  );
}

export function isAllowedImage(mimeType: string, originalName: string): boolean {
  const ext = getExtname(originalName);
  return ALLOWED_IMAGE_EXTS.has(ext) && ALLOWED_IMAGE_MIMES.has(mimeType.toLowerCase());
}

/**
 * Validasi magic-bytes sederhana untuk mencegah file berbahaya menyamar sebagai video/PDF.
 */
export function validateMagicBytes(buffer: Buffer, kategori: 'VIDEO' | 'DOKUMEN_PDF' | 'IMAGE'): boolean {
  if (buffer.length < 4) return false;
  if (kategori === 'DOKUMEN_PDF') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (kategori === 'IMAGE') {
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true;
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return true;
    }
    return false;
  }
  if (buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return true;
  }
  if (buffer.length >= 8) {
    const atom = buffer.subarray(4, 8).toString('ascii');
    if (['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(atom)) {
      return true;
    }
  }
  return false;
}

function parseRangeHeader(totalSize: number, rangeHeader?: string): {
  start: number;
  end: number;
  isPartial: boolean;
} {
  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-');
    const start = Math.max(0, parseInt(startStr, 10) || 0);
    const end = endStr ? Math.min(totalSize - 1, parseInt(endStr, 10)) : totalSize - 1;
    if (start >= totalSize || end < start) {
      const err = new Error('Range Not Satisfiable') as Error & { statusCode?: number };
      err.statusCode = 416;
      throw err;
    }
    return { start, end, isPartial: true };
  }
  return { start: 0, end: Math.max(0, totalSize - 1), isPartial: false };
}

function cleanKeyParts(subDir: string, ext: string): string {
  const cleanSubDir = subDir.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeExt = ext.startsWith('.')
    ? ext.toLowerCase().replace(/[^a-z0-9.]/g, '')
    : `.${ext.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const filename = `${Date.now()}-${randomHex(12)}${safeExt}`;
  return `${cleanSubDir}/${filename}`;
}

export class LocalDiskStorage implements StorageAdapter {
  driver: 'local' = 'local';
  private baseDir: string;
  private tempDir: string;
  private initialized = false;

  constructor(baseDir = env.storageLocalDir, tempDir = env.storageTempDir) {
    // Lazy init — tidak membuat folder di top-level agar aman di runtime non-disk
    this.baseDir = baseDir;
    this.tempDir = tempDir;
  }

  private getNodeModules() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('node:fs') as typeof import('node:fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('node:path') as typeof import('node:path');
    return { fs, path };
  }

  ensureDirs(): void {
    if (this.initialized) return;
    const { fs, path } = this.getNodeModules();
    const resolvedBase = path.resolve(this.baseDir);
    const resolvedTemp = path.resolve(this.tempDir);
    this.baseDir = resolvedBase;
    this.tempDir = resolvedTemp;
    for (const dir of [
      resolvedBase,
      resolvedTemp,
      path.join(resolvedBase, 'videos'),
      path.join(resolvedBase, 'pdfs'),
      path.join(resolvedBase, 'attachments'),
      path.join(resolvedBase, 'maintenance'),
    ]) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    this.initialized = true;
  }

  private assertSafePath(target: string, root: string): string {
    const { path } = this.getNodeModules();
    const resolved = path.resolve(target);
    const resolvedRoot = path.resolve(root);
    if (!resolved.startsWith(resolvedRoot + path.sep) && resolved !== resolvedRoot) {
      throw new Error('Akses path penyimpanan tidak diizinkan (path traversal terdeteksi).');
    }
    return resolved;
  }

  getAbsolutePath(storageKey: string): string {
    this.ensureDirs();
    const { path } = this.getNodeModules();
    const safeKey = storageKey.replace(/\\/g, '/').replace(/^\/+/, '');
    return this.assertSafePath(path.join(this.baseDir, safeKey), this.baseDir);
  }

  async saveBuffer(
    buffer: Buffer,
    subDir: string,
    ext: string
  ): Promise<{ storageKey: string; size: number; sha256: string }> {
    this.ensureDirs();
    const { fs, path } = this.getNodeModules();
    const storageKey = cleanKeyParts(subDir, ext);
    const fullPath = this.getAbsolutePath(storageKey);

    await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.promises.writeFile(fullPath, buffer);
    const sha256 = await sha256Hex(buffer);
    return { storageKey, size: buffer.length, sha256 };
  }

  async saveChunk(uploadId: string, chunkIndex: number, buffer: Buffer): Promise<void> {
    this.ensureDirs();
    const { fs, path } = this.getNodeModules();
    const safeUploadId = uploadId.replace(/[^a-zA-Z0-9_-]/g, '');
    const chunkDir = this.assertSafePath(path.join(this.tempDir, safeUploadId), this.tempDir);
    await fs.promises.mkdir(chunkDir, { recursive: true });
    const chunkPath = this.assertSafePath(path.join(chunkDir, `${chunkIndex}.part`), chunkDir);
    await fs.promises.writeFile(chunkPath, buffer);
  }

  async assembleChunks(
    uploadId: string,
    totalChunks: number,
    subDir: string,
    ext: string
  ): Promise<{ storageKey: string; size: number; sha256: string; filePath: string }> {
    this.ensureDirs();
    const { fs, path } = this.getNodeModules();
    const crypto = require('node:crypto') as typeof import('node:crypto');
    const safeUploadId = uploadId.replace(/[^a-zA-Z0-9_-]/g, '');
    const chunkDir = this.assertSafePath(path.join(this.tempDir, safeUploadId), this.tempDir);
    const storageKey = cleanKeyParts(subDir, ext);
    const finalPath = this.getAbsolutePath(storageKey);

    await fs.promises.mkdir(path.dirname(finalPath), { recursive: true });
    const writeStream = fs.createWriteStream(finalPath);
    const hash = crypto.createHash('sha256');
    let totalSize = 0;

    try {
      for (let i = 0; i < totalChunks; i++) {
        const chunkPath = this.assertSafePath(path.join(chunkDir, `${i}.part`), chunkDir);
        const chunkData = await fs.promises.readFile(chunkPath);
        hash.update(chunkData);
        totalSize += chunkData.length;
        await new Promise<void>((resolve, reject) => {
          writeStream.write(chunkData, (err) => (err ? reject(err) : resolve()));
        });
      }
      await new Promise<void>((resolve, reject) => {
        writeStream.end((err?: Error | null) => (err ? reject(err) : resolve()));
      });
    } catch (err) {
      writeStream.destroy();
      await fs.promises.unlink(finalPath).catch(() => undefined);
      throw err;
    }

    await this.cleanupChunks(safeUploadId);
    return { storageKey, size: totalSize, sha256: hash.digest('hex'), filePath: finalPath };
  }

  async cleanupChunks(uploadId: string): Promise<void> {
    this.ensureDirs();
    const { fs, path } = this.getNodeModules();
    const safeUploadId = uploadId.replace(/[^a-zA-Z0-9_-]/g, '');
    const chunkDir = this.assertSafePath(path.join(this.tempDir, safeUploadId), this.tempDir);
    await fs.promises.rm(chunkDir, { recursive: true, force: true }).catch(() => undefined);
  }

  async exists(storageKey: string): Promise<boolean> {
    try {
      const { fs } = this.getNodeModules();
      return fs.existsSync(this.getAbsolutePath(storageKey));
    } catch {
      return false;
    }
  }

  async getStat(storageKey: string): Promise<{ size: number } | null> {
    try {
      const { fs } = this.getNodeModules();
      const fullPath = this.getAbsolutePath(storageKey);
      if (!fs.existsSync(fullPath)) return null;
      return { size: fs.statSync(fullPath).size };
    } catch {
      return null;
    }
  }

  async getReadStream(storageKey: string, rangeHeader?: string): Promise<StorageStreamResult> {
    const { fs } = this.getNodeModules();
    const fullPath = this.getAbsolutePath(storageKey);
    const stat = fs.statSync(fullPath);
    const totalSize = stat.size;
    const { start, end, isPartial } = parseRangeHeader(totalSize, rangeHeader);

    return {
      stream: isPartial ? fs.createReadStream(fullPath, { start, end }) : fs.createReadStream(fullPath),
      totalSize,
      start,
      end,
      isPartial,
    };
  }

  async deleteFile(storageKey: string): Promise<void> {
    const { fs } = this.getNodeModules();
    const fullPath = this.getAbsolutePath(storageKey);
    await fs.promises.unlink(fullPath).catch(() => undefined);
  }
}

export class R2StorageAdapter implements StorageAdapter {
  driver: 'r2' = 'r2';

  constructor(private readonly bucket: R2Bucket) {}

  ensureDirs(): void {
    // R2 adalah object storage — tidak perlu membuat direktori.
  }

  getAbsolutePath(storageKey: string): string {
    return storageKey.replace(/\\/g, '/').replace(/^\/+/, '');
  }

  async saveBuffer(
    buffer: Buffer,
    subDir: string,
    ext: string
  ): Promise<{ storageKey: string; size: number; sha256: string }> {
    const storageKey = cleanKeyParts(subDir, ext);
    await this.bucket.put(storageKey, buffer);
    const sha256 = await sha256Hex(buffer);
    return { storageKey, size: buffer.length, sha256 };
  }

  async saveChunk(uploadId: string, chunkIndex: number, buffer: Buffer): Promise<void> {
    const safeUploadId = uploadId.replace(/[^a-zA-Z0-9_-]/g, '');
    await this.bucket.put(`_chunks/${safeUploadId}/${chunkIndex}.part`, buffer);
  }

  async assembleChunks(
    uploadId: string,
    totalChunks: number,
    subDir: string,
    ext: string
  ): Promise<{ storageKey: string; size: number; sha256: string; filePath: string }> {
    const safeUploadId = uploadId.replace(/[^a-zA-Z0-9_-]/g, '');
    const storageKey = cleanKeyParts(subDir, ext);
    const parts: Uint8Array[] = [];
    let totalSize = 0;

    for (let i = 0; i < totalChunks; i++) {
      const obj = await this.bucket.get(`_chunks/${safeUploadId}/${i}.part`);
      if (!obj) {
        throw new AppError(`Potongan upload #${i} tidak ditemukan di R2.`, 400);
      }
      const chunk = new Uint8Array(await obj.arrayBuffer());
      parts.push(chunk);
      totalSize += chunk.byteLength;
    }

    const merged = new Uint8Array(totalSize);
    let offset = 0;
    for (const part of parts) {
      merged.set(part, offset);
      offset += part.byteLength;
    }

    await this.bucket.put(storageKey, merged);
    const sha256 = await sha256Hex(merged);
    await this.cleanupChunks(safeUploadId);

    return { storageKey, size: totalSize, sha256, filePath: storageKey };
  }

  async cleanupChunks(uploadId: string): Promise<void> {
    const safeUploadId = uploadId.replace(/[^a-zA-Z0-9_-]/g, '');
    const prefix = `_chunks/${safeUploadId}/`;
    const list = await this.bucket.list({ prefix });
    if (list.objects.length > 0) {
      await this.bucket.delete(list.objects.map((o) => o.key));
    }
  }

  async exists(storageKey: string): Promise<boolean> {
    const head = await this.bucket.head(this.getAbsolutePath(storageKey));
    return head !== null;
  }

  async getStat(storageKey: string): Promise<{ size: number } | null> {
    const head = await this.bucket.head(this.getAbsolutePath(storageKey));
    return head ? { size: head.size } : null;
  }

  async getReadStream(storageKey: string, rangeHeader?: string): Promise<StorageStreamResult> {
    const key = this.getAbsolutePath(storageKey);
    const head = await this.bucket.head(key);
    if (!head) {
      throw new AppError('File tidak ditemukan di penyimpanan R2.', 404);
    }
    const totalSize = head.size;
    const { start, end, isPartial } = parseRangeHeader(totalSize, rangeHeader);

    const obj = isPartial
      ? await this.bucket.get(key, { range: { offset: start, length: end - start + 1 } })
      : await this.bucket.get(key);

    if (!obj || !obj.body) {
      throw new AppError('Gagal membaca stream file dari penyimpanan R2.', 404);
    }

    return {
      stream: Readable.fromWeb(obj.body as unknown as import('node:stream/web').ReadableStream),
      totalSize,
      start,
      end,
      isPartial,
    };
  }

  async deleteFile(storageKey: string): Promise<void> {
    await this.bucket.delete(this.getAbsolutePath(storageKey));
  }
}

class UnavailableCloudStorageAdapter implements StorageAdapter {
  driver: 'r2' = 'r2';

  private fail(): never {
    throw new AppError(
      'Penyimpanan file (Cloudflare R2) belum diaktifkan. Hubungkan binding BUCKET pada wrangler.jsonc untuk mengunggah/mengunduh file.',
      503
    );
  }

  ensureDirs(): void {
    // No-op pada Cloudflare Workers tanpa binding R2
  }
  async saveBuffer(): Promise<{ storageKey: string; size: number; sha256: string }> {
    return this.fail();
  }
  async saveChunk(): Promise<void> {
    return this.fail();
  }
  async assembleChunks(): Promise<{ storageKey: string; size: number; sha256: string; filePath: string }> {
    return this.fail();
  }
  async cleanupChunks(): Promise<void> {
    return;
  }
  getAbsolutePath(storageKey: string): string {
    return storageKey;
  }
  async exists(): Promise<boolean> {
    return false;
  }
  async getStat(): Promise<{ size: number } | null> {
    return null;
  }
  async getReadStream(): Promise<StorageStreamResult> {
    return this.fail();
  }
  async deleteFile(): Promise<void> {
    return;
  }
}

const localStorageInstance = new LocalDiskStorage();
const unavailableCloudStorage = new UnavailableCloudStorageAdapter();

function getActiveStorage(): StorageAdapter {
  const bucket = getCfEnv()?.BUCKET;
  if (bucket) return new R2StorageAdapter(bucket);
  if (isCloudflareWorkers()) return unavailableCloudStorage;
  return localStorageInstance;
}

export const storage: StorageAdapter = new Proxy({} as StorageAdapter, {
  get(_target, prop) {
    const adapter = getActiveStorage();
    const value = (adapter as unknown as Record<PropertyKey, unknown>)[prop];
    if (typeof value === 'function') {
      return value.bind(adapter);
    }
    return value;
  },
});
