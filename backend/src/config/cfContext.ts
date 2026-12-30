import { AsyncLocalStorage } from 'node:async_hooks';
import type { PrismaClient } from '@prisma/client';

export interface CfWorkerEnv {
  DB?: D1Database;
  BUCKET?: R2Bucket;
  ASSETS?: Fetcher;
  JWT_SECRET?: string;
  JWT_EXPIRES_IN?: string;
  COOKIE_NAME?: string;
  COOKIE_SECURE?: string;
  CORS_ORIGIN?: string;
  PUBLIC_APP_URL?: string;
  NODE_ENV?: string;
  MAX_FILE_SIZE_MB?: string;
  MAX_PDF_SIZE_MB?: string;
  MAX_IMAGE_SIZE_MB?: string;
  RATE_LIMIT_WINDOW_MS?: string;
  RATE_LIMIT_MAX?: string;
  PUBLIC_RATE_LIMIT_MAX?: string;
  AUTH_RATE_LIMIT_MAX?: string;
  [key: string]: unknown;
}

export interface CfRequestContext {
  cfEnv: CfWorkerEnv;
  prisma?: PrismaClient;
}

const cfStorage = new AsyncLocalStorage<CfRequestContext>();

export function runWithCfContext<T>(cfEnv: CfWorkerEnv, fn: () => T): T {
  return cfStorage.run({ cfEnv }, fn);
}

export function getCfContext(): CfRequestContext | undefined {
  return cfStorage.getStore();
}

export function getCfEnv(): CfWorkerEnv | undefined {
  return cfStorage.getStore()?.cfEnv;
}

export function isCloudflareWorkers(): boolean {
  const ctx = cfStorage.getStore();
  if (ctx?.cfEnv) return true;
  if (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers') {
    return true;
  }
  return false;
}
