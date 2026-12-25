import { longDate } from './contract';
import { BACKEND_ORIGIN } from './legalDoc';

export type BondState = 'PENDING' | 'ACTIVE' | 'ENDED' | 'DUE' | 'PAID' | 'CLOSED' | 'DECLINED' | 'CANCELLED' | 'VOID';

/** Surat training eksternal berbayar; `state` dihitung server. */
export interface TrainingBond {
  id: string;
  docNumber: string;
  state: BondState;
  sessionId: string | null;
  employeeId: string;
  employeeName: string;
  positionTitle: string;
  outletName: string;
  title: string;
  provider: string;
  date: string;
  cost: number;
  endDate: string;
  penalty: number;
  points: string[];
  signatoryName: string;
  signatoryRole: string;
  signedAt: string | null;
  /** Hanya untuk HR */
  signatureUrl?: string | null;
  declineReason: string | null;
  cancelReason: string | null;
  settledAt: string | null;
  exitDate: string | null;
  createdAt: string;
}

export const BOND_STATE: Record<BondState, { text: string; tint: string }> = {
  PENDING: { text: 'Menunggu tanda tangan', tint: 'bg-sky-100 text-sky-900' },
  ACTIVE: { text: 'Masih terikat', tint: 'bg-emerald-100 text-emerald-900' },
  DUE: { text: 'Ganti rugi belum dibayar', tint: 'bg-yellow-300 text-ink' },
  PAID: { text: 'Ganti rugi sudah dibayar', tint: 'bg-emerald-100 text-emerald-900' },
  DECLINED: { text: 'Tidak disetujui kru', tint: 'bg-rose-100 text-rose-900' },
  ENDED: { text: 'Ikatan selesai', tint: 'bg-slate-200 text-slate-800' },
  CLOSED: { text: 'Keluar, tidak ditagih', tint: 'bg-slate-200 text-slate-800' },
  VOID: { text: 'Tidak jadi training', tint: 'bg-slate-200 text-slate-800' },
  CANCELLED: { text: 'Dibatalkan', tint: 'bg-slate-200 text-slate-800' },
};

export const rp = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

/** Sama dengan bond.util.ts di server; dipakai untuk pratinjau sebelum surat dikirim. */
export const bondPenalty = (cost: number) => Math.max(10_000_000, cost * 3);

/** Sisa waktu dalam tahun, bulan, hari: 20 Agu 2027 sampai 9 Jan 2029 = "1 tahun 4 bulan 20 hari". */
export function timeLeft(from: string, to: string): string {
  const [y, m, d] = from.slice(0, 10).split('-').map(Number);
  const end = new Date(`${to.slice(0, 10)}T00:00:00Z`).getTime();
  const plus = (n: number) => Date.UTC(y, m - 1 + n, Math.min(d, new Date(Date.UTC(y, m + n, 0)).getUTCDate()));
  let months = 0;
  while (plus(months + 1) <= end) months++;
  const days = Math.round((end - plus(months)) / 86_400_000);
  return [months >= 12 && `${Math.floor(months / 12)} tahun`, months % 12 && `${months % 12} bulan`, days > 0 && `${days} hari`].filter(Boolean).join(' ') || '0 hari';
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function bondHtml(b: TrainingBond, origin: string): string {
  const day = (iso: string) => new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' }).format(new Date(iso));
  const stamp = b.state === 'CANCELLED' ? `DIBATALKAN: ${b.cancelReason ?? ''}` : b.state === 'DECLINED' ? 'TIDAK DISETUJUI KARYAWAN' : b.state === 'VOID' ? 'TIDAK BERLAKU: TRAINING TIDAK DIIKUTI' : '';
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(b.docNumber)}</title>
<style>
@page { size: A4; margin: 16mm 20mm 20mm; }
body { font: 12pt/1.6 'Times New Roman', serif; color: #111; margin: 0; }
@media screen { body { padding: 20px; max-width: 800px; margin: auto; } }
img.kop { width: 100%; display: block; margin-bottom: 14px; }
h1 { text-align: center; font-size: 14pt; margin: 6px 0 0; } .no { text-align: center; margin: 0 0 16px; }
p { margin: 0 0 8px; } td { padding: 1px 6px; vertical-align: top; } td.k { width: 120px; }
ol { padding-left: 22px; margin: 8px 0; } li { margin-bottom: 6px; text-align: justify; }
.ttd { display: grid; grid-template-columns: 1fr 1fr; text-align: center; margin-top: 28px; break-inside: avoid; } .space { height: 80px; display: flex; align-items: center; justify-content: center; } .space img { max-height: 76px; max-width: 220px; }
.small { font-size: 9.5pt; color: #444; }
.void { border: 2px solid #b91c1c; color: #b91c1c; padding: 6px 10px; text-align: center; font-weight: bold; margin-bottom: 12px; }
</style></head><body>
<img class="kop" src="${origin}/kop-surat-barokah.jpg" alt="Kop surat Barokah Grup">
${stamp ? `<div class="void">${esc(stamp)}</div>` : ''}
<h1>SURAT TRAINING DAN IKATAN DINAS</h1>
<p class="no">Nomor: ${esc(b.docNumber)}</p>
<p>Pada ${day(b.createdAt)}, <b>Barokah Grup, unit usaha ${esc(b.outletName)}</b>, diwakili ${esc(b.signatoryName)} selaku ${esc(b.signatoryRole)} (Perusahaan), dan:</p>
<table><tr><td class="k">Nama</td><td>: ${esc(b.employeeName)}</td></tr><tr><td class="k">Jabatan</td><td>: ${esc(b.positionTitle)}</td></tr></table>
<p>selanjutnya disebut Karyawan, sepakat atas hal berikut:</p>
<ol>${b.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>
<div class="ttd"><div>Karyawan<div class="space">${b.signatureUrl ? `<img src="${esc(BACKEND_ORIGIN + b.signatureUrl)}" alt="Tanda tangan karyawan">` : ''}</div><b><u>${esc(b.employeeName)}</u></b>${b.signedAt ? `<div class="small">Disetujui di HP, ${day(b.signedAt)}</div>` : ''}</div>
<div>${esc(b.signatoryRole)}<div class="space"></div><b><u>${esc(b.signatoryName)}</u></b><div class="small">Barokah Grup</div></div></div>
</body></html>`;
}

/** Buka surat di tab baru; `print` langsung membuka kotak cetak. */
export function openBond(b: TrainingBond, print = false) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(bondHtml(b, window.location.origin));
  w.document.close();
  if (print) w.addEventListener('load', () => w.print());
}

export const bondSummary = (b: TrainingBond) => `${b.title}, terikat sampai ${longDate(b.endDate)}`;
