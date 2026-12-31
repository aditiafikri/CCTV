import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { apiLimiter } from './middleware/rateLimit.middleware';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { edgeBodyParser } from './middleware/bodyParser.middleware';

import authRoutes from './modules/auth.routes';
import dashboardRoutes from './modules/dashboard.routes';
import trayekRoutes from './modules/trayek.routes';
import katalogKelasRoutes from './modules/katalog-kelas.routes';
import armadaRoutes from './modules/armada.routes';
import reportPenumpangRoutes from './modules/report-penumpang.routes';
import maintenanceCctvRoutes from './modules/maintenance-cctv.routes';
import pelanggaranRoutes from './modules/pelanggaran.routes';
import buktiCctvRoutes from './modules/bukti-cctv.routes';
import publicBuktiRoutes from './modules/public-bukti.routes';
import publicOkupansiRoutes from './modules/public-okupansi.routes';
import okupansiRoutes from './modules/okupansi.routes';
import {
  usersRouter,
  logsRouter,
  notificationsRouter,
  searchRouter,
  settingsRouter,
} from './modules/system.routes';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || env.corsOrigins.includes(origin) || env.corsOrigins.includes('*')) {
          cb(null, true);
        } else {
          cb(new Error('Origin tidak diizinkan oleh kebijakan CORS.'));
        }
      },
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(edgeBodyParser(5 * 1024 * 1024));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      app: 'SISTEM MONITORING CCTV ARMADA PO TAM',
      timestamp: new Date().toISOString(),
    });
  });

  // Public share routes (tanpa login, terpisah dari panel internal)
  app.use('/api/public/bukti', publicBuktiRoutes);
  app.use('/api/public/okupansi', publicOkupansiRoutes);

  // Internal API routes
  app.use('/api', apiLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/trayek', trayekRoutes);
  app.use('/api/katalog-kelas', katalogKelasRoutes);
  app.use('/api/armada', armadaRoutes);
  app.use('/api/report-penumpang', reportPenumpangRoutes);
  app.use('/api/maintenance-cctv', maintenanceCctvRoutes);
  app.use('/api/pelanggaran', pelanggaranRoutes);
  app.use('/api/bukti-cctv', buktiCctvRoutes);
  app.use('/api/okupansi', okupansiRoutes);
  app.use('/api/users', usersRouter);
  app.use('/api/activity-logs', logsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/search', searchRouter);
  app.use('/api/settings', settingsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
