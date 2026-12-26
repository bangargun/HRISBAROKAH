import * as bcrypt from 'bcrypt';
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'crypto';

/** Kunci turunan JWT_SECRET, jadi salinan database saja tidak cukup untuk membaca PIN. */
function key() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET belum diatur');
  return Buffer.from(hkdfSync('sha256', secret, '', 'attendance-pin', 32));
}

export function sealPin(pin: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(pin, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

/** Null bila PIN belum pernah disimpan terenkripsi, atau JWT_SECRET sudah diganti. */
export function openPin(sealed: string | null): string | null {
  if (!sealed) return null;
  try {
    const raw = Buffer.from(sealed, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** Isian PIN baru: hash untuk diperiksa tablet, sandi untuk ditampilkan ke HR. Selalu ditulis berdua. */
export const newPin = async (pin: string) => ({ attendancePinHash: await bcrypt.hash(pin, 10), attendancePinCipher: sealPin(pin) });
