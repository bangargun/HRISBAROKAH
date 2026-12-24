/**
 * Isi awal indikator dari "Rancangan KPI Bisnis Kuliner 2027" (draf manajemen). Hanya dipakai saat tabel
 * masih kosong; sesudahnya bobot, target, dan indikator diatur dari aplikasi (tab Indikator & Bobot).
 */

export const SCORECARDS = ['CORPORATE', 'HR', 'FINANCE', 'OPERATIONS', 'PURCHASING', 'MARKETING', 'OUTLET_HEAD'] as const;
export type Scorecard = (typeof SCORECARDS)[number];
export const OUTLET_SCORECARD: Scorecard = 'OUTLET_HEAD';

/** Indikator yang dihitung dari data HRIS, dan omzet dari MRIS. */
export const AUTO_KEYS = ['OMZET', 'LABOR_COST', 'INSPECTION_SCORE', 'AUDIT_COMPLETION', 'DISCIPLINE', 'TRAINING', 'DAILY_REPORT', 'OUTLET_COUNT', 'TURNOVER', 'KPI_REVIEW', 'HEAD_TASKS'] as const;
export type AutoKey = (typeof AUTO_KEYS)[number];

type Def = {
  code?: string;
  area: string;
  name: string;
  definition: string;
  pic?: string;
  unit?: 'RP' | 'PERCENT' | 'NUMBER';
  direction?: 'HIGHER' | 'LOWER';
  weight?: number;
  source?: 'MANUAL' | 'MRIS' | 'AUTO';
  autoKey?: AutoKey;
  target?: number;
};

const auto = (autoKey: AutoKey) => ({ source: 'AUTO' as const, autoKey });

const HEAD_TASKS_DEF: Def = {
  area: 'Operasional', name: 'Tugas dari SPV', definition: 'Rata-rata nilai tugas berfoto (1-5 × 20); tidak dilaporkan = 0', weight: 20, ...auto('HEAD_TASKS'), target: 100,
};
/** Empat indikator 5% yang digantikan "Tugas dari SPV". */
export const REPLACED_BY_TASKS = ['Kebersihan outlet', 'Produktivitas tim', 'Penyelesaian keluhan', 'Ketepatan laporan'];

const DEFS: Record<Scorecard, Def[]> = {
  CORPORATE: [
    { code: 'C01', area: 'Keuangan', name: 'Pertumbuhan omzet', definition: '(Omzet berjalan − baseline) ÷ baseline', pic: 'Owner/Finance', weight: 15, target: 16 },
    { code: 'C02', area: 'Keuangan', name: 'Net profit margin', definition: 'Laba bersih ÷ omzet', pic: 'Finance', weight: 15, source: 'MRIS', target: 15 },
    { code: 'C03', area: 'Keuangan', name: 'Labor cost ratio', definition: 'Biaya tenaga kerja (gaji kotor) ÷ omzet semua cabang', pic: 'Finance/HR', direction: 'LOWER', weight: 5, ...auto('LABOR_COST'), target: 15 },
    { code: 'C04', area: 'Pertumbuhan', name: 'Jumlah outlet', definition: 'Cabang resto aktif', pic: 'Owner/Operations', unit: 'NUMBER', weight: 10, ...auto('OUTLET_COUNT'), target: 9 },
    { code: 'C05', area: 'Operasional', name: 'Kepatuhan SOP', definition: 'Rata-rata skor Sidak SPV bulan ini', pic: 'Operations', weight: 10, ...auto('INSPECTION_SCORE'), target: 95 },
    { code: 'C06', area: 'Operasional', name: 'Selisih stok tak terjelaskan', definition: 'Nilai selisih stok belum terjelaskan', pic: 'Purchasing', unit: 'RP', direction: 'LOWER', weight: 10, source: 'MRIS', target: 0 },
    { code: 'C07', area: 'Operasional', name: 'Selisih kas tak terjelaskan', definition: 'Nilai selisih kas belum terjelaskan', pic: 'Finance', unit: 'RP', direction: 'LOWER', weight: 5, source: 'MRIS', target: 0 },
    { code: 'C08', area: 'SDM', name: 'Turnover karyawan', definition: 'Karyawan keluar ÷ karyawan aktif (target: turun ≥30% dari baseline)', pic: 'HR', direction: 'LOWER', weight: 10, ...auto('TURNOVER') },
    { code: 'C09', area: 'SDM', name: 'Pelaksanaan review KPI', definition: 'Scorecard final ÷ scorecard wajib', pic: 'HR', weight: 5, ...auto('KPI_REVIEW'), target: 100 },
    { code: 'C10', area: 'Pelanggan', name: 'Kepuasan pelanggan', definition: 'Skor survei/penilaian pelanggan', pic: 'Operations', weight: 5, target: 90 },
    { code: 'C11', area: 'Organisasi', name: 'Kemandirian outlet', definition: 'Cabang yang punya PIC kompeten', pic: 'Owner/HR', unit: 'NUMBER', weight: 5 },
    { code: 'C12', area: 'Tata kelola', name: 'Ketepatan laporan', definition: 'Hari dengan laporan harian ÷ hari berjalan, semua cabang', pic: 'Finance', weight: 5, ...auto('DAILY_REPORT'), target: 100 },
  ],
  HR: [
    { area: 'HR', name: 'Employee turnover', definition: 'Karyawan keluar ÷ karyawan aktif', direction: 'LOWER', ...auto('TURNOVER') },
    { area: 'HR', name: 'Recruitment fulfillment', definition: 'Posisi terisi ÷ kebutuhan tenaga kerja', target: 95 },
    { area: 'HR', name: 'Recruitment lead time', definition: 'Hari dari permintaan sampai kandidat bergabung', unit: 'NUMBER', direction: 'LOWER' },
    { area: 'HR', name: 'Probation evaluation', definition: 'Evaluasi hari 30, 60, 90 terlaksana ÷ wajib', target: 100 },
    { area: 'HR', name: 'Training completion', definition: 'Materi pelatihan selesai ÷ materi wajib', ...auto('TRAINING'), target: 95 },
    { area: 'HR', name: 'Training effectiveness', definition: 'Peserta lulus uji ÷ peserta dievaluasi', target: 85 },
    { area: 'HR', name: 'Attendance discipline', definition: 'Hadir tepat waktu ÷ jadwal kerja (rata-rata kru)', ...auto('DISCIPLINE'), target: 98 },
    { area: 'HR', name: 'Performance review', definition: 'Scorecard final ÷ scorecard wajib', ...auto('KPI_REVIEW'), target: 100 },
    { area: 'HR', name: 'Talent pipeline', definition: 'Posisi kritis dengan kandidat pengganti siap', target: 100 },
  ],
  FINANCE: [
    { area: 'Finance', name: 'Ketepatan laporan', definition: 'Laporan tepat waktu ÷ laporan wajib', target: 100 },
    { area: 'Finance', name: 'Akurasi laporan', definition: 'Saldo/transaksi lolos rekonsiliasi ÷ sampel', target: 99 },
    { area: 'Finance', name: 'Net profit margin', definition: 'Laba bersih ÷ omzet grup', source: 'MRIS', target: 15 },
    { area: 'Finance', name: 'Budget variance', definition: 'Selisih aktual terhadap anggaran ÷ anggaran', direction: 'LOWER' },
    { area: 'Finance', name: 'Cash reconciliation', definition: 'Cabang selesai rekonsiliasi ÷ seluruh cabang', source: 'MRIS', target: 100 },
    { area: 'Finance', name: 'Accounts payable control', definition: 'Tagihan dibayar sesuai jadwal ÷ jatuh tempo', target: 95 },
    { area: 'Finance', name: 'Financial closing', definition: 'Tutup buku selesai sesuai tenggat', target: 100 },
  ],
  OPERATIONS: [
    { area: 'Operasional', name: 'SOP compliance', definition: 'Rata-rata skor Sidak SPV', ...auto('INSPECTION_SCORE'), target: 95 },
    { area: 'Operasional', name: 'Product consistency', definition: 'Produk lolos standar ÷ sampel produk', target: 95 },
    { area: 'Operasional', name: 'Service compliance', definition: 'Skor audit pelayanan', target: 90 },
    { area: 'Operasional', name: 'Outlet audit completion', definition: 'Sidak selesai ÷ sidak terjadwal', ...auto('AUDIT_COMPLETION'), target: 100 },
    { area: 'Operasional', name: 'Corrective action closure', definition: 'Temuan selesai sesuai tenggat ÷ jatuh tempo', target: 95 },
    { area: 'Operasional', name: 'Food waste ratio', definition: 'Nilai bahan terbuang ÷ nilai bahan digunakan', direction: 'LOWER', source: 'MRIS' },
    { area: 'Operasional', name: 'Outlet cleanliness', definition: 'Skor audit kebersihan', target: 95 },
    { area: 'Operasional', name: 'Complaint resolution', definition: 'Keluhan selesai sesuai SLA ÷ total keluhan', target: 95 },
  ],
  PURCHASING: [
    { area: 'Purchasing', name: 'Stock accuracy', definition: 'Item sesuai fisik dan sistem ÷ item diperiksa', source: 'MRIS', target: 98 },
    { area: 'Purchasing', name: 'Purchase order compliance', definition: 'Pembelian sesuai prosedur ÷ total pembelian', target: 100 },
    { area: 'Purchasing', name: 'Supplier fulfillment', definition: 'Pesanan sesuai jumlah/waktu ÷ total pesanan', target: 95 },
    { area: 'Purchasing', name: 'Purchase price variance', definition: 'Selisih harga aktual terhadap standar', direction: 'LOWER' },
    { area: 'Purchasing', name: 'Stock discrepancy', definition: 'Nilai selisih stok belum terjelaskan', unit: 'RP', direction: 'LOWER', source: 'MRIS', target: 0 },
    { area: 'Purchasing', name: 'Stock-out frequency', definition: 'Kejadian bahan utama kosong', unit: 'NUMBER', direction: 'LOWER' },
    { area: 'Purchasing', name: 'Inventory aging', definition: 'Stok melewati batas umur ÷ total stok', direction: 'LOWER' },
  ],
  MARKETING: [
    { area: 'Marketing', name: 'Sales growth campaign', definition: 'Perubahan omzet kampanye terhadap baseline' },
    { area: 'Marketing', name: 'Campaign ROI', definition: '(Laba tambahan − biaya kampanye) ÷ biaya' },
    { area: 'Marketing', name: 'Customer acquisition', definition: 'Jumlah pelanggan baru terukur', unit: 'NUMBER' },
    { area: 'Marketing', name: 'Repeat purchase rate', definition: 'Pelanggan kembali ÷ pelanggan teridentifikasi' },
    { area: 'Marketing', name: 'Promotion execution', definition: 'Program terlaksana ÷ direncanakan', target: 95 },
    { area: 'Marketing', name: 'Brand consistency', definition: 'Skor kepatuhan identitas brand', target: 95 },
  ],
  // Bobot di dokumen hanya berjumlah 95%; 5% sisanya ditambahkan ke Pencapaian omzet (bisa diubah di aplikasi)
  OUTLET_HEAD: [
    { code: 'OMZET', area: 'Keuangan', name: 'Pencapaian omzet', definition: 'Omzet aktual ÷ target omzet', unit: 'RP', weight: 20, ...auto('OMZET') },
    { area: 'Keuangan', name: 'Net profit outlet', definition: 'Laba outlet ÷ omzet', weight: 10, source: 'MRIS' },
    { area: 'Keuangan', name: 'Food cost', definition: 'Biaya bahan aktual ÷ omzet', direction: 'LOWER', weight: 10, source: 'MRIS' },
    { area: 'Keuangan', name: 'Labor cost', definition: 'Biaya tenaga kerja (gaji kotor) ÷ omzet', direction: 'LOWER', weight: 5, ...auto('LABOR_COST'), target: 15 },
    { area: 'Operasional', name: 'Kepatuhan SOP', definition: 'Rata-rata skor Sidak SPV', weight: 10, ...auto('INSPECTION_SCORE'), target: 95 },
    { area: 'Operasional', name: 'Akurasi stok', definition: 'Item sesuai fisik/sistem ÷ item diperiksa', weight: 5, source: 'MRIS', target: 98 },
    { area: 'Operasional', name: 'Pengendalian waste', definition: 'Bahan terbuang ÷ bahan dipakai', direction: 'LOWER', weight: 5, source: 'MRIS' },
    HEAD_TASKS_DEF,
    { area: 'SDM', name: 'Disiplin karyawan', definition: 'Hadir tepat waktu ÷ jadwal (rata-rata kru)', weight: 5, ...auto('DISCIPLINE'), target: 98 },
    { area: 'SDM', name: 'Pengembangan karyawan', definition: 'Materi pelatihan selesai ÷ materi wajib', weight: 5, ...auto('TRAINING'), target: 95 },
    { area: 'Pelanggan', name: 'Kepuasan pelanggan', definition: 'Skor survei/penilaian pelanggan', weight: 5, target: 90 },
  ],
};

/** Bobot rata bila dokumen tidak memberi bobot (departemen); dibulatkan 0,1 dan sisanya ke indikator terakhir. */
function equalWeights(n: number) {
  const each = Math.floor((100 / n) * 10) / 10;
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? Math.round((100 - each * (n - 1)) * 10) / 10 : each));
}

const toRow = (scorecard: Scorecard, d: Def, weight: number, sortOrder: number) => ({
  scorecard,
  code: d.code ?? null,
  area: d.area,
  name: d.name,
  definition: d.definition,
  pic: d.pic ?? '',
  unit: d.unit ?? 'PERCENT',
  direction: d.direction ?? 'HIGHER',
  weight,
  source: d.source ?? 'MANUAL',
  autoKey: d.autoKey ?? null,
  defaultTarget: d.target ?? null,
  sortOrder,
});

export function defaultIndicators() {
  return SCORECARDS.flatMap((scorecard) => {
    const defs = DEFS[scorecard];
    const even = equalWeights(defs.length);
    return defs.map((d, i) => toRow(scorecard, d, d.weight ?? even[i], i));
  });
}

export const headTasksIndicator = () => toRow(OUTLET_SCORECARD, HEAD_TASKS_DEF, HEAD_TASKS_DEF.weight!, 6);
