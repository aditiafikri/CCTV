import { TipeNotifikasi } from '@prisma/client';
import { prisma } from '../config/prisma';

export async function createNotification(input: {
  userId?: number | null;
  type: TipeNotifikasi;
  module: string;
  title: string;
  message: string;
  linkPath?: string;
}): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        userId: input.userId ?? null,
        type: input.type,
        module: input.module,
        title: input.title.slice(0, 180),
        message: input.message.slice(0, 500),
        linkPath: input.linkPath ?? null,
      },
    });
  } catch (err) {
    console.error('[NOTIFICATION ERROR]', err);
  }
}
