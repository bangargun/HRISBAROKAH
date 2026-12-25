import { BACKEND_API } from '@/lib/auth';
import { longDate, monthsWorked, periodEnd, tenureText } from '@/lib/contract';

/** Asal server untuk foto dan tanda tangan bertautan sementara */
export const BACKEND_ORIGIN = BACKEND_API.replace(/\/api\/v1\/?$/, '');

export type Category = 'SK' | 'PKWT' | 'EDARAN';
export type DocType =
  | 'SK_PENGANGKATAN'
  | 'SK_PROMOSI'
  | 'SK_MUTASI'
  | 'SK_PENYESUAIAN_GAJI'
  | 'PKWT_KRU'
  | 'PKWTT_TETAP'
  | 'SE_LIBUR_OPERASIONAL'
  | 'SE_KUOTA_LIBUR'
  | 'SE_CUTI_TAHUNAN'
  | 'SE_CUSTOM';

export interface ContractParty {
  birthPlace: string | null;
  birthDate: string;
  gender: string;
  address: string;
  outletAddress: string;
  outletCity: string | null;
  /** Kosong pada kontrak lama */
  joinDate?: string;
}

export type Stage = 'DRAFT' | 'READING' | 'OBJECTION' | 'READY' | 'DONE';
export interface Objection { n: number; title: string; hash: string; reason: string; reply: string | null }
export interface Approval {
  stage: Stage;
  code: string;
  total: number;
  agreed: number;
  /** Data diri dan semua pasal sudah disetujui */
  complete: boolean;
  /** Bukti dan alasan hanya dikirim server ke HR dan Super Admin */
  objections?: Objection[];
  signatureUrl?: string | null;
  selfieUrl?: string | null;
  files?: { id: string; fileName: string; mimeType: string }[];
}

export interface LegalDoc {
  id: string;
  docNumber: string;
  docType: DocType;
  category: Category;
  employeeId: string | null;
  employeeName: string | null;
  employeeNik: string | null;
  positionTitle: string | null;
  outletId: string | null;
  outletName: string | null;
  targetPosition: { id: string; title: string } | null;
  targetOutlet: { id: string; name: string } | null;
  salaryAmount: string | null;
  audience: string | null;
  subject: string | null;
  title: string;
  effectiveDate: string;
  expiredDate: string | null;
  signatoryName: string;
  signatoryRole: string;
  contentBody: string;
  considerations: string[];
  decisions: string[];
  /** Kontrak kerja: data para pihak saat terbit; kosong pada kontrak lama */
  party: ContractParty | null;
  probationMonths: number | null;
  status: 'ISSUED' | 'CANCELLED';
  cancelReason: string | null;
  sentAt: string | null;
  crewSignedAt: string | null;
  signedAt: string | null;
  /** Persetujuan kru; kosong untuk surat selain kontrak */
  approval: Approval | null;
  appliedAt: string | null;
  editedAt: string | null;
  createdAt: string;
}

const DOC_HEADING: Record<Category, string> = {
  SK: 'SURAT KEPUTUSAN',
  PKWT: 'PERJANJIAN KERJA',
  EDARAN: 'SURAT EDARAN',
};

const rupiah = (v: string | number) => `Rp ${Number(v).toLocaleString('id-ID')}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);


export const isContract = (t: DocType) => t === 'PKWT_KRU' || t === 'PKWTT_TETAP';

/** Jenis kontrak dalam satu frasa: "Tetap, percobaan sampai 9 Februari 2027". */
export function contractKind(d: Pick<LegalDoc, 'docType' | 'expiredDate' | 'probationMonths'>, joinDate: string | undefined) {
  if (d.docType === 'PKWT_KRU') return `Waktu tertentu sampai ${d.expiredDate ? longDate(d.expiredDate) : '-'}`;
  return d.probationMonths && joinDate ? `Tetap, percobaan sampai ${longDate(periodEnd(joinDate.slice(0, 10), d.probationMonths))}` : 'Tetap, tanpa percobaan';
}

/** Tahap kontrak untuk label status. */
export function stageLabel(d: LegalDoc): { text: string; tint: string } {
  const a = d.approval;
  if (!a) return { text: '', tint: '' };
  if (a.stage === 'DRAFT') return { text: 'Belum dikirim', tint: 'bg-slate-200 text-slate-800' };
  if (a.stage === 'READING' && a.complete) return { text: 'Menunggu tanda tangan di HP', tint: 'bg-sky-100 text-sky-900' };
  if (a.stage === 'READING') return { text: `Membaca, ${a.agreed} dari ${a.total} pasal`, tint: 'bg-sky-100 text-sky-900' };
  if (a.stage === 'READY') return { text: 'Siap dicetak dan ditandatangani', tint: 'bg-yellow-300 text-ink' };
  if (a.stage === 'DONE') return { text: 'Selesai ditandatangani', tint: 'bg-emerald-100 text-emerald-900' };
  const open = a.objections?.filter((o) => !o.reply) ?? [];
  const where = open.map((o) => (o.n ? `Pasal ${o.n}` : 'data diri')).join(', ');
  return { text: where ? `Keberatan di ${where}` : 'Ada keberatan', tint: 'bg-rose-100 text-rose-900' };
}

/** Umur genap pada tanggal `on` */
function ageOn(birth: string, on: string) {
  return Number(on.slice(0, 4)) - Number(birth.slice(0, 4)) - (on.slice(5) < birth.slice(5) ? 1 : 0);
}

/** Halaman terakhir cetakan: bukti persetujuan di HP. Tanda tangan sah tetap yang basah di kertas. */
function approvalHtml(d: LegalDoc) {
  const a = d.approval;
  if (!a || !d.crewSignedAt) return '';
  const at = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(d.crewSignedAt)).replace(' pukul ', ', ');
  const image = a.signatureUrl ? `<img src="${esc(BACKEND_ORIGIN + a.signatureUrl)}" alt="Tanda tangan di HP">` : '';
  return `<div class="accw"><p class="acch">Catatan persetujuan di aplikasi</p><table class="acc">
<tr><td class="k">Pasal yang disetujui</td><td>${a.agreed} dari ${a.total}, disetujui satu per satu</td></tr>
<tr><td class="k">Tanda tangan di HP</td><td>${image}${at} WIB, dari akun karyawan, dengan selfie</td></tr>
<tr><td class="k">Kode dokumen</td><td>${esc(a.code)} (berubah kalau isi kontrak diubah)</td></tr></table></div>`;
}

/** Cetakan kontrak kerja: para pihak, pasal bernomor, dua tanda tangan. */
function contractHtml(d: LegalDoc, p: ContractParty, origin: string): string {
  const row = (k: string, v: string) => `<tr><td class="k">${k}</td><td>:</td><td>${esc(v || '-')}</td></tr>`;
  // Tanggal WIB, bukan UTC: surat yang terbit dini hari tetap bertanggal hari itu
  const signed = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(d.createdAt));
  const day = new Intl.DateTimeFormat('id-ID', { weekday: 'long', timeZone: 'UTC' }).format(new Date(signed));
  const articles = d.contentBody
    .split(/\n{2,}/)
    .map((block) => {
      const [first, second, ...rest] = block.split('\n');
      const isArticle = /^Pasal \d+$/.test(first.trim());
      const text = (isArticle ? rest : block.split('\n'))
        .map((l) => {
          const m = l.match(/^(\d+)\.\s+(.*)$/);
          return m ? `<p class="n"><span>${m[1]}.</span>${esc(m[2])}</p>` : `<p>${esc(l)}</p>`;
        })
        .join('');
      return isArticle ? `<h2>${esc(first)}<br>${esc(second ?? '')}</h2>${text}` : text;
    })
    .join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(d.docNumber)}</title>
<style>
@page { size: A4; margin: 16mm 20mm 20mm; @bottom-left { content: "Paraf: ______ / ______"; font: 8pt Arial; } @bottom-right { content: "Halaman " counter(page) " dari " counter(pages); font: 8pt Arial; } }
body { font: 11pt/1.5 'Times New Roman', serif; color: #111; margin: 0; }
@media screen { body { padding: 20px; } }
img.kop { width: 100%; display: block; margin-bottom: 12px; }
h1 { text-align: center; font-size: 14pt; margin: 4px 0 0; } .no { text-align: center; margin: 0 0 12px; }
h2 { font-size: 11pt; text-align: center; margin: 13px 0 3px; break-after: avoid; }
p { margin: 0 0 5px; text-align: justify; orphans: 2; widows: 2; } p.n { padding-left: 24px; position: relative; break-inside: avoid; } p.n span { position: absolute; left: 0; }
table { border-collapse: collapse; margin: 2px 0 8px 12px; } td { padding: 1px 4px; vertical-align: top; } td.k { width: 140px; }
.ttd { display: grid; grid-template-columns: 1fr 1fr; text-align: center; margin-top: 22px; break-inside: avoid; } .space { height: 78px; display: flex; align-items: center; justify-content: center; } .space span { border: 1px dashed #777; padding: 12px 8px; font: 8pt Arial; color: #666; }
table.acc { width: 100%; margin: 0; font: 9.5pt/1.45 Arial, sans-serif; } table.acc td { border: 1px solid #999; padding: 6px 8px; } table.acc td.k { color: #444; width: 150px; } table.acc img { float: right; height: 42px; margin-left: 10px; }
.acch { font: bold 10pt Arial, sans-serif; margin: 26px 0 5px; } .accw { break-inside: avoid; }
.void { border: 2px solid #b91c1c; color: #b91c1c; padding: 6px 10px; text-align: center; font-weight: bold; margin-bottom: 12px; }
</style></head><body>
<img class="kop" src="${origin}/kop-surat-barokah.jpg" alt="Kop surat Barokah Grup">
${d.status === 'CANCELLED' ? `<div class="void">DIBATALKAN: ${esc(d.cancelReason ?? '')}</div>` : ''}
<h1>${d.docType === 'PKWTT_TETAP' ? 'PERJANJIAN KERJA WAKTU TIDAK TERTENTU' : 'PERJANJIAN KERJA WAKTU TERTENTU'}</h1>
<p class="no">Nomor: ${esc(d.docNumber)}</p>
<p>Pada hari ini, ${day}, ${longDate(signed)}, bertempat di ${esc(p.outletCity || 'Tebing Tinggi')}, dibuat perjanjian kerja antara:</p>
<table>${row('Nama', d.signatoryName)}${row('Jabatan', d.signatoryRole)}${row('Perusahaan', `Barokah Grup, unit usaha ${d.outletName ?? '-'}`)}${row('Jenis usaha', 'Restoran')}${row('Alamat', 'Jl. Pahlawan No. 10J, Ps. Gambir, Kec. Tebing Tinggi Kota, Kota Tebing Tinggi, Sumatera Utara 20631')}${row('Alamat unit usaha', p.outletAddress)}</table>
<p>selanjutnya disebut <b>PIHAK PERTAMA</b>, dan</p>
<table>${row('Nama', d.employeeName ?? '')}${row('NIK', d.employeeNik ?? '')}${row('Tempat, tanggal lahir', p.birthDate && `${p.birthPlace ? `${p.birthPlace}, ` : ''}${longDate(p.birthDate)} (${ageOn(p.birthDate, signed)} tahun)`)}${row('Jenis kelamin', p.gender)}${row('Alamat', p.address)}${p.joinDate ? row('Tanggal masuk', `${longDate(p.joinDate)} (masa kerja ${tenureText(monthsWorked(p.joinDate, d.effectiveDate.slice(0, 10))).toLowerCase()} saat perjanjian berlaku)`) : ''}</table>
<p>selanjutnya disebut <b>PIHAK KEDUA</b>. Kedua pihak sepakat mengikatkan diri dengan ketentuan berikut.</p>
${articles}
<div class="ttd"><div>PIHAK PERTAMA<br>${esc(d.signatoryRole)}<div class="space"><span>Meterai</span></div><b><u>${esc(d.signatoryName)}</u></b></div><div>PIHAK KEDUA<br>${esc(d.positionTitle ?? 'Karyawan')}<div class="space"></div><b><u>${esc(d.employeeName ?? '')}</u></b></div></div>
${approvalHtml(d)}
</body></html>`;
}

export function docHtml(d: LegalDoc, origin: string): string {
  if (d.category === 'PKWT' && d.party) return contractHtml(d, d.party, origin);
  const row = (k: string, v: string) => `<tr><td class="k">${esc(k)}</td><td>: ${esc(v)}</td></tr>`;
  const list = (items: string[]) => `<ol>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>`;
  const rows =
    d.category === 'EDARAN'
      ? [row('Perihal', d.subject || d.title), row('Ditujukan kepada', d.audience || 'Seluruh karyawan'), row('Berlaku', longDate(d.effectiveDate))]
      : [
          row('Nama', d.employeeName ?? '-'),
          row('NIK', d.employeeNik ?? '-'),
          row('Jabatan', d.targetPosition ? `${d.targetPosition.title} (sebelumnya ${d.positionTitle})` : d.positionTitle ?? '-'),
          row('Penempatan', d.targetOutlet ? `${d.targetOutlet.name} (sebelumnya ${d.outletName})` : d.outletName ?? '-'),
          ...(d.salaryAmount ? [row('Gaji pokok', `${rupiah(d.salaryAmount)} per bulan`)] : []),
          row('Berlaku', d.expiredDate ? `${longDate(d.effectiveDate)} s.d. ${longDate(d.expiredDate)}` : longDate(d.effectiveDate)),
        ];
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(d.docNumber)}</title>
<style>
@page { size: A4; margin: 18mm 18mm 20mm; }
body { font-family: 'Times New Roman', serif; color: #111; font-size: 12pt; line-height: 1.55; margin: 0; }
img.kop { width: 100%; display: block; margin-bottom: 14px; }
h1 { text-align: center; font-size: 14pt; margin: 6px 0 0; letter-spacing: .5px; }
.no { text-align: center; margin: 0 0 14px; }
.tentang { text-align: center; font-weight: bold; margin-bottom: 14px; }
table { border-collapse: collapse; margin: 6px 0 12px; } td { padding: 2px 6px; vertical-align: top; } td.k { width: 150px; }
.body { white-space: pre-wrap; text-align: justify; }
.ttd { margin-top: 36px; width: 260px; margin-left: auto; text-align: center; }
.ttd .space { height: 70px; }
.void { border: 2px solid #b91c1c; color: #b91c1c; padding: 6px 10px; text-align: center; font-weight: bold; margin-bottom: 12px; }
</style></head><body>
<img class="kop" src="${origin}/kop-surat-barokah.jpg" alt="Kop surat Barokah Grup">
${d.status === 'CANCELLED' ? `<div class="void">DIBATALKAN: ${esc(d.cancelReason ?? '')}</div>` : ''}
<h1>${DOC_HEADING[d.category]}</h1>
<p class="no">Nomor: ${esc(d.docNumber)}</p>
<p class="tentang">Tentang: ${esc(d.title)}</p>
${d.considerations.length ? `<p><b>Menimbang:</b></p>${list(d.considerations)}` : ''}
<p>${d.category === 'EDARAN' ? 'Disampaikan kepada seluruh pihak terkait:' : 'Dengan ini menetapkan kepada:'}</p>
<table>${rows.join('')}</table>
${d.decisions.length ? `<p><b>Memutuskan:</b></p>${list(d.decisions)}` : ''}
<div class="body">${esc(d.contentBody)}</div>
<div class="ttd">Ditetapkan pada ${esc(longDate(d.createdAt.slice(0, 10)))}<br>${esc(d.signatoryRole)}<div class="space"></div><b><u>${esc(d.signatoryName)}</u></b></div>
</body></html>`;
}


export function printDoc(d: LegalDoc) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(docHtml(d, window.location.origin));
  w.document.close();
  w.addEventListener('load', () => w.print());
}
