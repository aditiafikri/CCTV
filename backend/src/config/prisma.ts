import { PrismaClient, Prisma } from '@prisma/client';
import { PrismaD1 } from '@prisma/adapter-d1';
import { getCfContext, getCfEnv, isCloudflareWorkers } from './cfContext';

// Pastikan BigInt aman diserialisasi ke JSON pada seluruh respons REST API
(BigInt.prototype as unknown as { toJSON: () => number }).toJSON = function () {
  return Number(this);
};

declare global {
  // eslint-disable-next-line no-var
  var __tamPrisma: PrismaClient | undefined;
}

function getActivePrismaClient(): PrismaClient {
  const ctx = getCfContext();
  if (ctx?.cfEnv?.DB) {
    if (!ctx.prisma) {
      const adapter = new PrismaD1(ctx.cfEnv.DB);
      ctx.prisma = new PrismaClient({ adapter });
    }
    return ctx.prisma;
  }

  if (!global.__tamPrisma) {
    global.__tamPrisma = new PrismaClient({
      log:
        typeof process !== 'undefined' && process.env?.NODE_ENV === 'development'
          ? ['warn', 'error']
          : ['error'],
    });
  }
  return global.__tamPrisma;
}

// Proxy dinamis:
// - Di Cloudflare Workers: memakai 1 PrismaClient (PrismaD1) terisolasi per-request via AsyncLocalStorage.
// - Di Node.js / Vitest: memakai singleton PrismaClient sehingga vi.spyOn(prisma.model, ...) tetap berfungsi.
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getActivePrismaClient();
    const value = (client as unknown as Record<PropertyKey, unknown>)[prop];
    if (typeof value === 'function') {
      return value.bind(client);
    }
    return value;
  },
});

/**
 * Helper transaksi yang aman untuk MySQL maupun Cloudflare D1.
 * Cloudflare D1 tidak mendukung interactive transaction (BEGIN/COMMIT);
 * saat berjalan di Workers/D1, query dijalankan berurutan secara aman.
 */
export async function runTx<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  if (isCloudflareWorkers() || Boolean(getCfEnv()?.DB)) {
    return fn(getActivePrismaClient() as unknown as Prisma.TransactionClient);
  }
  return getActivePrismaClient().$transaction(fn);
}
