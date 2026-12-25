import { createHmac, timingSafeEqual } from 'crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Foto di /uploads (wajah kru, laporan) hanya terbuka lewat alamat bertanda tangan yang diberikan API kepada
 * pengguna yang sudah login. Tag <img> tidak bisa mengirim token, jadi izinnya ada di alamatnya.
 */
const DAY = 86_400;
const UPLOAD_PATH = /^\/uploads\/[\w./-]+$/;

function signature(path: string, exp: number): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET belum diatur');
  return createHmac('sha256', secret).update(`upload:${path}:${exp}`).digest('base64url');
}

export const isUploadPath = (value: string) => UPLOAD_PATH.test(value);

/** Berlaku 24-48 jam; dibulatkan per hari agar alamat foto tetap sama dan cache browser terpakai. */
export function signUploadPath(path: string, now = Date.now()): string {
  const exp = (Math.floor(now / 1000 / DAY) + 2) * DAY;
  return `${path}?e=${exp}&s=${signature(path, exp)}`;
}

/** Tautan singkat (10 menit) untuk berkas privat (diperiksa dengan verifyUpload); `path` milik modul masing-masing. */
export function signShortPath(path: string, seconds = 600): string {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  return `${path}?e=${exp}&s=${signature(path, exp)}`;
}

export function verifyUpload(path: string, e: unknown, s: unknown, now = Date.now()): boolean {
  if (typeof e !== 'string' || typeof s !== 'string' || !/^\d{1,12}$/.test(e) || Number(e) * 1000 < now) return false;
  const expected = Buffer.from(signature(path, Number(e)));
  const given = Buffer.from(s);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function requireSignedUpload(req: Request, res: Response, next: NextFunction) {
  if (verifyUpload(req.baseUrl + req.path, req.query.e, req.query.s)) return next();
  res.status(403).json({ statusCode: 403, message: 'Tautan foto tidak berlaku. Muat ulang halaman.' });
}
