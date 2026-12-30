import { getCfEnv, isCloudflareWorkers } from './cfContext';

// Muat .env hanya pada mode Node.js lokal (bukan Cloudflare Workers)
if (!isCloudflareWorkers() && typeof process !== 'undefined' && typeof process.cwd === 'function') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const dotenv = require('dotenv') as { config: (opts?: { path?: string }) => unknown };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as { resolve: (...parts: string[]) => string };
    dotenv.config({ path: path.resolve(process.cwd(), '.env') });
  } catch {
    // Abaikan pada runtime edge/bundel tanpa file .env
  }
}

function readVar(key: string): string | undefined {
  const cf = getCfEnv();
  if (cf && cf[key] !== undefined && cf[key] !== null && String(cf[key]) !== '') {
    return String(cf[key]);
  }
  if (typeof process !== 'undefined' && process.env && process.env[key] !== undefined) {
    return process.env[key];
  }
  return undefined;
}

function safeResolve(dir: string): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as { resolve: (...parts: string[]) => string };
    return path.resolve(typeof process !== 'undefined' && process.cwd ? process.cwd() : '.', dir);
  } catch {
    return dir;
  }
}

export const env = {
  get nodeEnv(): string {
    return readVar('NODE_ENV') || (isCloudflareWorkers() ? 'production' : 'development');
  },
  get port(): number {
    return Number(readVar('PORT')) || 4000;
  },
  get databaseUrl(): string {
    return readVar('DATABASE_URL') || '';
  },
  get jwtSecret(): string {
    return readVar('JWT_SECRET') || 'tam-cctv-monitoring-fallback-secret-key-2026';
  },
  get jwtExpiresIn(): string {
    return readVar('JWT_EXPIRES_IN') || '12h';
  },
  get cookieName(): string {
    return readVar('COOKIE_NAME') || 'tam_session';
  },
  get cookieSecure(): boolean {
    const raw = readVar('COOKIE_SECURE');
    if (isCloudflareWorkers()) {
      return raw !== 'false';
    }
    return raw === 'true';
  },
  get corsOrigins(): string[] {
    const raw = readVar('CORS_ORIGIN');
    if (!raw) {
      return isCloudflareWorkers() ? ['*'] : ['http://localhost:5173'];
    }
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  },
  get publicAppUrl(): string {
    return (readVar('PUBLIC_APP_URL') || 'http://localhost:5173').replace(/\/$/, '');
  },
  get storageDriver(): 'local' | 's3' | 'r2' {
    if (getCfEnv()?.BUCKET) return 'r2';
    return (readVar('STORAGE_DRIVER') || 'local') as 'local' | 's3' | 'r2';
  },
  get storageLocalDir(): string {
    return safeResolve(readVar('STORAGE_LOCAL_DIR') || './storage/uploads');
  },
  get storageTempDir(): string {
    return safeResolve(readVar('STORAGE_TEMP_DIR') || './storage/chunks');
  },
  get maxFileSizeBytes(): number {
    return (Number(readVar('MAX_FILE_SIZE_MB')) || 2048) * 1024 * 1024;
  },
  get maxPdfSizeBytes(): number {
    return (Number(readVar('MAX_PDF_SIZE_MB')) || 50) * 1024 * 1024;
  },
  get maxImageSizeBytes(): number {
    return (Number(readVar('MAX_IMAGE_SIZE_MB')) || 15) * 1024 * 1024;
  },
  get rateLimitWindowMs(): number {
    return Number(readVar('RATE_LIMIT_WINDOW_MS')) || 15 * 60 * 1000;
  },
  get rateLimitMax(): number {
    return Number(readVar('RATE_LIMIT_MAX')) || 300;
  },
  get publicRateLimitMax(): number {
    return Number(readVar('PUBLIC_RATE_LIMIT_MAX')) || 120;
  },
  get authRateLimitMax(): number {
    return Number(readVar('AUTH_RATE_LIMIT_MAX')) || 20;
  },
};
