// Gambar rekap absen harian (PNG) dari tablet, untuk dikirim ke grup WhatsApp.
import type { BreakSession } from './types';

export type RecapStatus = 'ON_TIME' | 'LATE' | 'AWAY' | 'NOT_YET' | 'NO_NOTICE' | 'NOT_SCHEDULED';

export interface RecapImageInput {
  outletName: string;
  date: string; // YYYY-MM-DD
  generatedAt: Date;
  rows: {
    fullName: string;
    status: RecapStatus;
    clockIn?: string;
    clockOut?: string | null;
    lateMinutes?: number;
    reasonLabel?: string; // alasan tidak masuk (Sakit, Izin, ...)
  }[];
  // null: jadwal istirahat hari ini belum disusun
  sessions: Pick<BreakSession, 'start' | 'end' | 'crew'>[] | null;
}

const NOTE: Record<RecapStatus, string> = {
  ON_TIME: 'Tepat waktu',
  LATE: 'Telat',
  AWAY: '',
  NOT_YET: 'Belum datang',
  NO_NOTICE: 'Tanpa keterangan',
  NOT_SCHEDULED: '',
};

/** Baris tabel gambar: kru terjadwal / sudah absen / tidak masuk hari ini, urut nama. */
export function recapTable(rows: RecapImageInput['rows']) {
  return rows
    .filter((r) => r.status !== 'NOT_SCHEDULED')
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'))
    .map((r) => ({
      name: r.fullName,
      clockIn: r.clockIn ?? '–',
      late: r.lateMinutes ? `${r.lateMinutes} mnt` : '–',
      clockOut: r.clockOut ?? '–',
      note: r.status === 'AWAY' ? r.reasonLabel ?? 'Tidak masuk' : NOTE[r.status],
      late_: r.status === 'LATE',
    }));
}

export function recapCounts(rows: RecapImageInput['rows']) {
  const n = (s: RecapStatus[]) => rows.filter((r) => s.includes(r.status)).length;
  return { present: n(['ON_TIME', 'LATE']), late: n(['LATE']), notYet: n(['NOT_YET', 'NO_NOTICE']), away: n(['AWAY']) };
}

const W = 1080;
const PAD = 48;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const longDate = (ymd: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${ymd}T00:00:00Z`));
const hhmm = (d: Date) => new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(d).replace('.', ':');

function fit(g: CanvasRenderingContext2D, text: string, max: number): string {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

function wrap(g: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Gambar rekap harian sebagai PNG (latar terang, mudah dibaca di HP). */
export async function renderRecapPng(input: RecapImageInput): Promise<Blob> {
  const table = recapTable(input.rows);
  const counts = recapCounts(input.rows);
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Tablet tidak bisa membuat gambar');

  const ROW = 52;
  const cols = [PAD, PAD + 380, PAD + 500, PAD + 620, PAD + 740]; // Nama, Masuk, Telat, Pulang, Keterangan
  const SESSION_TIME_W = 220;
  g.font = `26px ${FONT}`;
  const sessionLines = (input.sessions ?? []).map((s) => ({
    time: `${s.start} – ${s.end}`,
    lines: wrap(g, s.crew.length ? s.crew.map((c) => c.fullName).join(', ') : 'Belum ada kru', W - PAD * 2 - SESSION_TIME_W),
  }));
  const breakHeight = input.sessions ? sessionLines.reduce((h, s) => h + s.lines.length * 36 + 20, 0) : 44;
  const H = PAD + 150 + 70 + 56 + Math.max(table.length, 1) * ROW + 60 + 50 + breakHeight + PAD;
  canvas.width = W;
  canvas.height = H;

  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  g.textBaseline = 'middle';

  let y = PAD;
  g.fillStyle = '#0f172a';
  g.font = `bold 40px ${FONT}`;
  g.fillText(fit(g, `Rekap Absen · ${input.outletName}`, W - PAD * 2), PAD, y + 22);
  g.font = `28px ${FONT}`;
  g.fillStyle = '#475569';
  g.fillText(`${longDate(input.date)} · dibuat ${hhmm(input.generatedAt)}`, PAD, y + 76);
  y += 150;

  g.font = `bold 28px ${FONT}`;
  g.fillStyle = '#0f172a';
  g.fillText(fit(g, `Hadir ${counts.present} · Telat ${counts.late} · Belum datang ${counts.notYet} · Tidak masuk ${counts.away}`, W - PAD * 2), PAD, y);
  y += 70;

  g.fillStyle = '#f1f5f9';
  g.fillRect(PAD - 12, y - 26, W - PAD * 2 + 24, 52);
  g.font = `bold 24px ${FONT}`;
  g.fillStyle = '#334155';
  ['Nama', 'Masuk', 'Telat', 'Pulang', 'Keterangan'].forEach((h, i) => g.fillText(h, cols[i], y));
  y += 56;

  g.font = `26px ${FONT}`;
  if (table.length === 0) {
    g.fillStyle = '#64748b';
    g.fillText('Belum ada kru terjadwal atau absen hari ini', PAD, y);
    y += ROW;
  }
  table.forEach((r, i) => {
    if (i % 2 === 1) {
      g.fillStyle = '#f8fafc';
      g.fillRect(PAD - 12, y - ROW / 2, W - PAD * 2 + 24, ROW);
    }
    g.fillStyle = '#0f172a';
    g.fillText(fit(g, r.name, cols[1] - cols[0] - 16), cols[0], y);
    g.fillText(r.clockIn, cols[1], y);
    g.fillStyle = r.late_ ? '#b91c1c' : '#0f172a';
    g.fillText(r.late, cols[2], y);
    g.fillStyle = '#0f172a';
    g.fillText(r.clockOut, cols[3], y);
    g.fillStyle = r.late_ ? '#b91c1c' : '#334155';
    g.fillText(fit(g, r.note, W - PAD - cols[4]), cols[4], y);
    y += ROW;
  });
  y += 60;

  g.fillStyle = '#0f172a';
  g.font = `bold 30px ${FONT}`;
  g.fillText('Jadwal Istirahat', PAD, y);
  y += 50;
  g.font = `26px ${FONT}`;
  if (!input.sessions) {
    g.fillStyle = '#64748b';
    g.fillText('Jadwal istirahat belum disusun', PAD, y);
  } else {
    for (const s of sessionLines) {
      g.fillStyle = '#0f172a';
      g.font = `bold 26px ${FONT}`;
      g.fillText(s.time, PAD, y);
      g.font = `26px ${FONT}`;
      g.fillStyle = '#334155';
      s.lines.forEach((line, i) => g.fillText(line, PAD + SESSION_TIME_W, y + i * 36));
      y += s.lines.length * 36 + 20;
    }
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal membuat gambar'))), 'image/png'),
  );
}

/** Simpan gambar ke folder Unduhan tablet. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
