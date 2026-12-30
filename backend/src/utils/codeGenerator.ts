import crypto from 'crypto';

export function generateDocCode(prefix: string, date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${y}${m}${d}-${rand}`;
}

export function generateShareToken(byteLength = 24): string {
  return crypto.randomBytes(byteLength).toString('base64url');
}

export function generateUploadId(): string {
  return `upl_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
}
