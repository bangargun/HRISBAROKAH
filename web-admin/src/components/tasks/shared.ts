import { BACKEND_API } from '@/lib/auth';

export type Audience = 'CREW' | 'HEAD';
export type TaskState = 'OPEN' | 'RETAKE' | 'WAITING' | 'RATED' | 'MISSED' | 'CANCELLED';

export interface TaskType {
  id: string; audience: Audience; name: string; photoGuide: string; score5: string; score3: string; score1: string;
  needsBefore: boolean; proof: 'PHOTO' | 'DAILY_REPORT'; defaultDue: 'TIME' | 'OPEN' | 'CLOSE' | 'REPORT'; exampleUrl: string | null; isActive: boolean;
}

export interface Task {
  id: string; title: string; photoGuide: string; date: string; dueAt: string; closesAt: string; state: TaskState;
  photoUrl: string | null; beforePhotoUrl: string | null; photosDeleted: boolean; note: string | null; submittedAt: string | null; late: boolean;
  distanceM: number | null; outsideOutlet: boolean | null; retakeDueAt: string | null; retakeNote: string | null; score: number | null; reviewNote: string | null; ratedByName: string | null;
  outlet: { id: string; name: string };
  assignee: { id: string; fullName: string; position: string };
  type: Pick<TaskType, 'score5' | 'score3' | 'score1' | 'needsBefore' | 'proof' | 'exampleUrl'> | null;
  report: { photos: string[]; total: number } | null;
}

export interface LoadRow {
  id: string; fullName: string; position: string; outletId: string; outlet: string;
  given: number; rated: number; missed: number; waiting: number; average: number | null;
}

export interface OutletOption { id: string; name: string; kind?: 'RESTO' | 'KANTOR' }

const TZ = 'Asia/Jakarta';
const ORIGIN = BACKEND_API.replace(/\/api\/v1\/?$/, '');
export const photoSrc = (url: string) => `${ORIGIN}${url}`;
export const clock = (iso: string) => new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso));
export const dayTime = (iso: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso));
export const guideLines = (text: string) => text.split('\n').filter(Boolean);
export const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

/** Perkecil foto contoh (sisi terpanjang 1600 px, JPEG) agar di bawah batas 2 MB server. */
export async function shrinkPhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file).catch(() => {
    throw new Error('File bukan gambar yang bisa dibaca');
  });
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}
