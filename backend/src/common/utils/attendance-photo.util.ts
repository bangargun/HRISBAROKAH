import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { businessDateString } from './business-date.util';

// Disajikan di /uploads hanya lewat alamat bertanda tangan (signed-upload.util)
export const UPLOADS_ROOT = join(process.cwd(), 'uploads');
// Tidak disajikan publik (foto acuan wajah karyawan)
export const PRIVATE_STORAGE_ROOT = join(process.cwd(), 'storage');

const MIN_BYTES = 5 * 1024;
const MAX_BYTES = 2 * 1024 * 1024;

export interface DecodedPhoto {
  buffer: Buffer;
  ext: 'jpg' | 'png';
}

/**
 * Mengubah foto base64 (boleh dengan awalan data URI) menjadi buffer,
 * dan memastikan isinya benar-benar JPEG/PNG berukuran wajar.
 */
export function decodePhoto(photoBase64: string, label = 'Foto selfie', minBytes = MIN_BYTES): DecodedPhoto {
  const data = photoBase64.includes('base64,') ? photoBase64.split('base64,')[1] : photoBase64;
  const buffer = Buffer.from(data, 'base64');

  const isJpeg = buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isJpeg && !isPng) {
    throw new BadRequestException(`${label} harus berupa gambar JPEG atau PNG`);
  }
  if (buffer.length < minBytes) {
    throw new BadRequestException(`${label} terlalu kecil atau rusak`);
  }
  if (buffer.length > MAX_BYTES) {
    throw new BadRequestException(`Ukuran ${label.toLowerCase()} maksimal 2 MB`);
  }
  return { buffer, ext: isJpeg ? 'jpg' : 'png' };
}

/** Simpan foto di /uploads; mengembalikan path /uploads/<folder>/<tanggal>/<uuid>.jpg */
export async function savePublicPhoto(folder: string, photo: DecodedPhoto): Promise<string> {
  const day = businessDateString();
  const dir = join(UPLOADS_ROOT, folder, day);
  await mkdir(dir, { recursive: true });

  const fileName = `${randomUUID()}.${photo.ext}`;
  await writeFile(join(dir, fileName), photo.buffer);
  return `/uploads/${folder}/${day}/${fileName}`;
}

/** Simpan selfie absensi; mengembalikan path /uploads/attendance/<tanggal>/<uuid>.jpg */
export function saveAttendancePhoto(photo: DecodedPhoto): Promise<string> {
  return savePublicPhoto('attendance', photo);
}

const AUDIO_TYPES: { ext: string; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: 'webm', mime: 'audio/webm', test: (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) },
  { ext: 'm4a', mime: 'audio/mp4', test: (b) => b.subarray(4, 8).toString('latin1') === 'ftyp' },
  { ext: 'ogg', mime: 'audio/ogg', test: (b) => b.subarray(0, 4).toString('latin1') === 'OggS' },
];
export const audioMime = (path: string) => AUDIO_TYPES.find((t) => path.endsWith(`.${t.ext}`))?.mime ?? 'application/octet-stream';

/** Simpan rekaman suara (base64) di folder privat; mengembalikan path relatif terhadap storage/ */
export async function savePrivateAudio(folder: string, audioBase64: string): Promise<string> {
  const buffer = Buffer.from(audioBase64.includes('base64,') ? audioBase64.split('base64,')[1] : audioBase64, 'base64');
  const type = AUDIO_TYPES.find((t) => t.test(buffer));
  if (!type || buffer.length < MIN_BYTES) throw new BadRequestException('Rekaman kosong atau rusak. Rekam ulang.');
  if (buffer.length > MAX_BYTES) throw new BadRequestException('Rekaman terlalu panjang');
  await mkdir(join(PRIVATE_STORAGE_ROOT, folder), { recursive: true });
  const relPath = join(folder, `${randomUUID()}.${type.ext}`);
  await writeFile(join(PRIVATE_STORAGE_ROOT, relPath), buffer);
  return relPath;
}

/** Simpan foto acuan wajah di folder privat; mengembalikan path relatif terhadap storage/ */
export async function saveFaceReferencePhoto(employeeId: string, photo: DecodedPhoto): Promise<string> {
  const relDir = join('faces', employeeId);
  await mkdir(join(PRIVATE_STORAGE_ROOT, relDir), { recursive: true });

  const relPath = join(relDir, `${randomUUID()}.${photo.ext}`);
  await writeFile(join(PRIVATE_STORAGE_ROOT, relPath), photo.buffer);
  return relPath;
}
