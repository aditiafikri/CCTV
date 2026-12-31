import { NextFunction, Request, Response } from 'express';

/**
 * Parser body JSON & x-www-form-urlencoded tanpa body-parser/raw-body/iconv-lite.
 * Dibuat agar aman di Cloudflare Workers (iconv-lite asli crash saat startup di Workers).
 * Request multipart/form-data sengaja tidak disentuh (ditangani multer).
 */
export function edgeBodyParser(limitBytes = 5 * 1024 * 1024) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (req.body === undefined) {
      req.body = {};
    }

    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }

    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const isJson = contentType.includes('application/json') || contentType.includes('+json');
    const isForm = contentType.includes('application/x-www-form-urlencoded');
    if (!isJson && !isForm) {
      next();
      return;
    }

    try {
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
        total += buf.length;
        if (total > limitBytes) {
          res.status(413).json({ message: 'Ukuran data permintaan terlalu besar.' });
          return;
        }
        chunks.push(buf);
      }

      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        next();
        return;
      }

      if (isJson) {
        try {
          req.body = JSON.parse(raw);
        } catch {
          res.status(400).json({ message: 'Format JSON pada permintaan tidak valid.' });
          return;
        }
      } else {
        const params = new URLSearchParams(raw);
        const obj: Record<string, string | string[]> = {};
        for (const key of new Set(params.keys())) {
          const values = params.getAll(key);
          obj[key] = values.length > 1 ? values : values[0];
        }
        req.body = obj;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
