import { createApp } from './app';
import { env } from './config/env';
import { storage } from './config/storage';
import { prisma } from './config/prisma';

const app = createApp();
storage.ensureDirs();

const server = app.listen(env.port, () => {
  console.log(`========================================================`);
  console.log(`  SISTEM MONITORING CCTV ARMADA PO TAM - BACKEND API`);
  console.log(`  Berjalan di: http://localhost:${env.port}`);
  console.log(`  Environment: ${env.nodeEnv}`);
  console.log(`  Storage:     ${env.storageDriver} (${env.storageLocalDir})`);
  console.log(`========================================================`);
});

async function shutdown() {
  console.log('Menutup server...');
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
