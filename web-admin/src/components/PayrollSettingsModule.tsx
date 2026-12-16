'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export interface Settings {
  basicSalaryProbation: number;
  basicSalaryRegular: number;
  probationMonths: number;
  mealAllowancePerDay: number;
  latePenaltyPerMinute: number;
  tenureAllowanceMonth7: number;
  tenureAllowanceMonth13: number;
  tenureAllowanceMonth19: number;
  tenureAllowanceStep: number;
  kasbonMaxPercent: number;
  kasbonOpenAfterPayday: number;
  kasbonCloseBeforePayday: number;
  kasbonMinMonths: number;
  kpiIncentiveGradeA: number;
  familyAllowance: number;
  offQuota: number;
  attendanceAllowancePerDay: number;
  weekendOffFine: number;
  holidayOffFine: number;
  excessOffFineStaff: number;
  excessOffFineLeader: number;
  fineShortNotice: number;
  fineSickNoLetter: number;
  fineHalfDay: number;
  fineQuarterDay: number;
  breakLatePenaltyPerMinute: number;
  breakLateDailyTolerance: number;
  breakLateMonthlyTolerance: number;
  officeAbsentFine: number;
  overtimePerDay: number;
  overtimeMaxPerPeriod: number;
  skipBreakPerHour: number;
  updatedAt: string;
}

type Key = Exclude<keyof Settings, 'updatedAt'>;

export const PAY_SECTIONS: { id: string; title: string; fields: { key: Key; label: string; unit: 'rp' | 'bulan' | '%' | 'hari' | 'menit'; hint?: string }[] }[] = [
  {
    id: 'off',
    title: 'Libur & off (SOP-HR-001/003/006)',
    fields: [
      { key: 'offQuota', label: 'Jatah off reguler per periode', unit: 'hari', hint: 'Off dihitung dari hari yang tidak dijadwalkan masuk' },
      { key: 'attendanceAllowancePerDay', label: 'Tunjangan full hadir per jatah off tidak diambil', unit: 'rp', hint: 'Masuk gaji; hanya karyawan yang bekerja satu periode penuh' },
      { key: 'weekendOffFine', label: 'Denda off di akhir pekan, per hari', unit: 'rp', hint: 'Sabtu dan Minggu' },
      { key: 'holidayOffFine', label: 'Denda off di libur nasional, per hari', unit: 'rp' },
      { key: 'excessOffFineStaff', label: 'Denda off melebihi jatah, staf, per hari', unit: 'rp', hint: 'Ditambah potongan gaji pokok ÷ 30 per hari' },
      { key: 'excessOffFineLeader', label: 'Denda off melebihi jatah, leader, per hari', unit: 'rp', hint: 'Kepala Cabang, atau jabatan "Kepala" / "Leader"' },
    ],
  },
  {
    id: 'kasbon',
    title: 'Kasbon',
    fields: [
      { key: 'kasbonMaxPercent', label: 'Batas cicilan kasbon', unit: '%', hint: 'Persen dari gaji pokok per bulan' },
      { key: 'kasbonOpenAfterPayday', label: 'Pengajuan dibuka setelah gajian', unit: 'hari', hint: 'Mis. 10: gajian tgl 1, kasbon bisa diajukan mulai tgl 11' },
      { key: 'kasbonCloseBeforePayday', label: 'Pengajuan ditutup sebelum gajian berikutnya', unit: 'hari', hint: 'Mis. 7: gajian tgl 1, pengajuan terakhir 7 hari sebelumnya' },
      { key: 'kasbonMinMonths', label: 'Masa kerja minimal', unit: 'bulan', hint: 'Dihitung dari tanggal masuk; isi 0 bila tanpa syarat' },
    ],
  },
  {
    id: 'pokok',
    title: 'Gaji pokok (SOP-HR-007)',
    fields: [
      { key: 'basicSalaryProbation', label: 'Masa kerja di bawah batas', unit: 'rp' },
      { key: 'basicSalaryRegular', label: 'Masa kerja mencapai batas', unit: 'rp' },
      { key: 'probationMonths', label: 'Batas masa kerja', unit: 'bulan', hint: 'Bulan penuh di akhir periode' },
    ],
  },
  {
    id: 'tunjangan',
    title: 'Tunjangan',
    fields: [
      { key: 'mealAllowancePerDay', label: 'Uang makan per hari masuk tepat waktu', unit: 'rp', hint: 'Hari telat tidak dapat uang makan (Supervisor dan Asisten Supervisor tetap dapat)' },
      { key: 'overtimePerDay', label: 'Lembur per hari masuk', unit: 'rp', hint: 'Isi 0 untuk cabang tanpa lembur (mis. Ayam Bakar Surabaya)' },
      { key: 'overtimeMaxPerPeriod', label: 'Batas lembur per periode', unit: 'rp' },
      { key: 'skipBreakPerHour', label: 'Lembur tanpa istirahat per jam', unit: 'rp', hint: 'Dibayar tunai oleh kasir, tidak masuk gaji; isi 0 bila tidak berlaku' },
      { key: 'familyAllowance', label: 'Tunjangan keluarga per bulan', unit: 'rp', hint: 'Untuk status Menikah, mulai gajian kedua; isi 0 untuk menonaktifkan' },
      { key: 'kpiIncentiveGradeA', label: 'Tunjangan prestasi: KPI nilai A (skor ≥ 90)', unit: 'rp', hint: 'Masuk gaji otomatis bila KPI lengkap; isi 0 untuk menonaktifkan' },
    ],
  },
  {
    id: 'masaKerja',
    title: 'Tunjangan masa kerja',
    fields: [
      { key: 'tenureAllowanceMonth7', label: 'Masa kerja bulan ke-7 s.d. 12', unit: 'rp' },
      { key: 'tenureAllowanceMonth13', label: 'Masa kerja bulan ke-13 s.d. 18', unit: 'rp' },
      { key: 'tenureAllowanceMonth19', label: 'Masa kerja bulan ke-19 s.d. 24', unit: 'rp' },
      { key: 'tenureAllowanceStep', label: 'Tambahan per 6 bulan setelah bulan ke-24', unit: 'rp' },
    ],
  },
  {
    id: 'telatMasuk',
    title: 'Terlambat masuk kerja',
    fields: [
      { key: 'latePenaltyPerMinute', label: 'Denda per hari telat', unit: 'rp', hint: 'Sekali per hari telat, berapa pun menitnya (telat 1 menit sudah kena). Supervisor dan Asisten Supervisor tidak dipotong. Isi 0 bila hanya dicatat' },
    ],
  },
  {
    id: 'telatIstirahat',
    title: 'Terlambat kembali dari istirahat',
    fields: [
      { key: 'breakLatePenaltyPerMinute', label: 'Potongan per menit', unit: 'rp', hint: 'Hanya untuk menit di atas toleransi' },
      { key: 'breakLateDailyTolerance', label: 'Toleransi terlambat istirahat per hari', unit: 'menit' },
      { key: 'breakLateMonthlyTolerance', label: 'Toleransi terlambat istirahat per periode', unit: 'menit', hint: 'Jumlah menit yang ditoleransi dalam satu periode gaji' },
    ],
  },
  {
    id: 'sop',
    title: 'Denda SOP yang dipilih HR (per kejadian)',
    fields: [
      { key: 'fineShortNotice', label: 'Pengajuan off mendadak (< H-3)', unit: 'rp' },
      { key: 'fineSickNoLetter', label: 'Sakit di weekend/libur nasional tanpa surat dokter', unit: 'rp' },
      { key: 'fineHalfDay', label: 'Masuk 25–50% jam kerja di weekend/libur nasional', unit: 'rp' },
      { key: 'fineQuarterDay', label: 'Masuk < 25% jam kerja di weekend/libur nasional', unit: 'rp', hint: 'Terbitkan juga SP1 di menu Kedisiplinan' },
    ],
  },
  {
    id: 'kantor',
    title: 'Staf kantor',
    fields: [
      { key: 'officeAbsentFine', label: 'Potongan tidak masuk tanpa keterangan, per hari', unit: 'rp', hint: 'Hanya untuk cabang bertipe Kantor; komponen gaji lain diisi manual' },
    ],
  },
];

const rp = (n: number | string) => rupiah.format(Number(n) || 0);

/** Penjelasan jenis potongan (mengacu SOP), memakai angka di formulir. Sama dengan halaman terakhir slip PDF. */
function DeductionGuide({ v }: { v: Record<Key, string> }) {
  const items: [string, string][] = [
    ['Hari tanpa gaji (SOP-HR-006)', 'Gaji pokok ÷ 30 per hari untuk izin, mangkir, sakit rawat jalan, sakit rawat inap hari ke-4 dst, dan off melebihi jatah.'],
    ['Terlambat masuk', `${rp(v.latePenaltyPerMinute)} per hari terlambat dari jam mulai shift, berapa pun menitnya. Telat lewat batas jam cabang: tidak dapat istirahat dan diberi teguran. Supervisor dan Asisten Supervisor tidak dipotong.`],
    [
      'Terlambat kembali dari istirahat',
      `Toleransi ${v.breakLateDailyTolerance} menit per hari dan ${v.breakLateMonthlyTolerance} menit per periode; kelebihannya ${rp(v.breakLatePenaltyPerMinute)} per menit. Istirahat paling lambat dimulai sesuai toleransi cabang (bawaan 15 menit) setelah sesi; lewat itu dimulai otomatis; belum menekan selesai = dianggap masih istirahat.`,
    ],
    ['Off di akhir pekan (SOP-HR-003)', `${rp(v.weekendOffFine)} per hari Sabtu/Minggu yang diambil off; jatah off ikut berkurang.`],
    ['Off di libur nasional (SOP-HR-003)', `${rp(v.holidayOffFine)} per hari libur nasional yang diambil off; jatah off ikut berkurang.`],
    [`Off melebihi jatah ${v.offQuota} hari (SOP-HR-003/006)`, `Gaji pokok ÷ 30 per hari, ditambah denda ${rp(v.excessOffFineStaff)}/hari (staf) atau ${rp(v.excessOffFineLeader)}/hari (leader).`],
    ['Pengajuan off mendadak (< H-3)', `${rp(v.fineShortNotice)} per kejadian, dipilih HR di tombol Ubah.`],
    ['Sakit di weekend/libur nasional tanpa surat dokter', `${rp(v.fineSickNoLetter)} per kejadian, dipilih HR.`],
    ['Masuk 25–50% jam kerja di weekend/libur nasional', `${rp(v.fineHalfDay)} per kejadian, dipilih HR.`],
    ['Masuk < 25% jam kerja di weekend/libur nasional', `${rp(v.fineQuarterDay)} per kejadian, dipilih HR, dan SP1.`],
    ['Cicilan kasbon (SOP-HR-002/004)', `Cicilan bulanan, paling banyak ${v.kasbonMaxPercent}% gaji pokok, dan tidak membuat gaji minus. Pengajuan dibuka ${v.kasbonOpenAfterPayday} hari setelah gajian s.d. ${v.kasbonCloseBeforePayday} hari sebelum gajian berikutnya, setelah masa kerja ${v.kasbonMinMonths} bulan.`],
    ['Denda / sanksi lain, BPJS, potongan lain', 'Diisi HR di tombol Ubah dengan catatan yang tampil di slip.'],
    ['Tidak memotong gaji', 'Cuti tahunan, cuti khusus, dan sakit rawat inap 3 hari pertama yang disetujui.'],
  ];
  return (
    <section className="card max-w-3xl p-4 text-sm" aria-labelledby="deduction-guide">
      <h3 id="deduction-guide" className="font-semibold text-slate-900">Jenis potongan</h3>
      <p className="text-slate-600">Mengacu SOP Barokah Grup. Penjelasan yang sama dicetak di halaman terakhir slip gaji PDF.</p>
      <dl className="mt-3 divide-y divide-slate-100">
        {items.map(([t, d]) => (
          <div key={t} className="grid gap-1 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
            <dt className="font-medium text-slate-800">{t}</dt>
            <dd className="text-slate-600">{d}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const stampFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export interface OutletSettings {
  outletId: string;
  outletName: string;
  custom: boolean;
  settings: Settings;
}

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

/**
 * Angka aturan gaji. Tanpa `outletId`: Standar (dipakai cabang yang belum diatur) plus tabel
 * perbandingan cabang. Dengan `outletId`: angka khusus cabang itu, atau Standar bila belum diatur.
 */
export default function PayrollSettingsModule({
  outletId,
  onChanged,
  only,
}: {
  outletId?: string;
  onChanged?: () => void;
  /** Hanya bagian ini (id PAY_SECTIONS) yang ditampilkan, mis. dari tombol Ubah di kartu cabang. */
  only?: string[];
}) {
  const [saved, setSaved] = useState<Settings | null>(null);
  const [form, setForm] = useState<Record<Key, string> | null>(null);
  const [custom, setCustom] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [overviewKey, setOverviewKey] = useState(0);
  const url = outletId ? `/payroll/settings/outlets/${outletId}` : '/payroll/settings';

  function apply(s: Settings) {
    setSaved(s);
    setForm(Object.fromEntries(PAY_SECTIONS.flatMap((sec) => sec.fields.map((f) => [f.key, String(s[f.key])]))) as Record<Key, string>);
  }
  function applyResponse(r: Settings | OutletSettings) {
    if ('settings' in r) {
      setCustom(r.custom);
      apply(r.settings);
    } else {
      apply(r);
    }
  }

  useEffect(() => {
    apiFetch<Settings | OutletSettings>(url)
      .then(applyResponse)
      .catch((e) => setNotice({ kind: 'error', text: (e as Error).message }));
  }, [url]);

  const changed = !!saved && !!form && (Object.keys(form) as Key[]).some((k) => Number(form[k]) !== saved[k]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form || !saved) return;
    setSaving(true);
    setNotice(null);
    try {
      // Cabang yang pertama kali diatur menyimpan semua angka (salinan Standar + perubahan)
      const keys = (Object.keys(form) as Key[]).filter((k) => (outletId && !custom) || Number(form[k]) !== saved[k]);
      const body = Object.fromEntries(keys.map((k) => [k, Number(form[k])]));
      applyResponse(await apiFetch<Settings | OutletSettings>(url, { method: 'PUT', body: JSON.stringify(body) }));
      setNotice({ kind: 'ok', text: 'Aturan gaji disimpan. Berlaku untuk perhitungan berikutnya; gaji yang sudah final tidak berubah.' });
      setOverviewKey((k) => k + 1);
      onChanged?.();
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function resetToStandard() {
    if (!outletId) return;
    setSaving(true);
    setNotice(null);
    try {
      applyResponse(await apiFetch<OutletSettings>(url, { method: 'DELETE' }));
      setNotice({ kind: 'ok', text: 'Cabang ini kembali memakai angka Standar.' });
      onChanged?.();
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  if (!form) {
    return notice ? (
      <p role="alert" className="alert-error">{notice.text}</p>
    ) : (
      <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat aturan gaji…
      </div>
    );
  }

  return (
    <>
    <form onSubmit={submit} className="max-w-3xl space-y-4 text-sm">
      {outletId ? (
        <p className={custom ? 'text-slate-600' : 'alert-warning'}>
          {custom
            ? 'Cabang ini memakai angka gaji sendiri. Dipakai untuk hitung gaji, insentif KPI, gaji berjalan di aplikasi kru dan batas kasbon kru cabang ini.'
            : 'Cabang ini masih memakai angka Standar (di bawah). Ubah lalu simpan untuk memberi cabang ini angka sendiri.'}
        </p>
      ) : (
        <p className="text-slate-600">
          <b>Standar</b>: dipakai semua cabang yang belum punya pengaturan gaji sendiri. Angka khusus cabang diatur di menu Cabang →
          Daftar Cabang → Aturan. Mengubah angka tidak mengubah gaji yang sudah final; hitung ulang draf yang masih berjalan agar memakai angka baru.
        </p>
      )}

      {PAY_SECTIONS.filter((sec) => !only || only.includes(sec.id)).map((sec) => (
        <fieldset key={sec.title} className="card p-4">
          <legend className="px-1 font-semibold text-slate-900">{sec.title}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {sec.fields.map((f) => (
              <label key={f.key} className="block space-y-1">
                <span className="font-medium text-slate-700">{f.label}</span>
                <div className="flex items-center rounded-md border border-slate-300 bg-white hover:border-slate-400 focus-within:border-brand-500">
                  {f.unit === 'rp' && <span className="pl-3 text-slate-500">Rp</span>}
                  <input
                    type="number"
                    required
                    min={0}
                    max={f.unit === '%' ? 100 : f.unit === 'bulan' ? 24 : f.unit === 'hari' ? 31 : f.unit === 'menit' ? 600 : undefined}
                    step={f.unit === 'rp' ? 1 : 1}
                    value={form[f.key]}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    className="w-full rounded-md border-0 bg-transparent px-3 py-2 tabular-nums text-slate-900 focus:ring-0"
                  />
                  {f.unit !== 'rp' && <span className="pr-3 text-slate-500">{f.unit}</span>}
                </div>
                {f.hint && <span className="text-xs text-slate-500">{f.hint}</span>}
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      {notice && (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-md border px-3 py-2 ${
            notice.kind === 'error' ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {notice.text}
        </p>
      )}

      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-slate-500">Terakhir diubah {saved && stampFmt.format(new Date(saved.updatedAt))}</span>
        <div className="flex gap-2">
          {outletId && custom && !changed && (
            <button type="button" disabled={saving} onClick={resetToStandard} className="btn btn-ghost">
              Kembalikan ke standar
            </button>
          )}
          {changed && (
            <button type="button" onClick={() => saved && apply(saved)} className="btn btn-ghost">
              Batalkan
            </button>
          )}
          <button
            type="submit"
            disabled={!changed || saving}
            className="btn btn-primary px-4"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {outletId && !custom ? 'Simpan untuk cabang ini' : 'Simpan aturan'}
          </button>
        </div>
      </div>
    </form>
    {!only && (
      <div className="mt-4">
        <DeductionGuide v={form} />
      </div>
    )}
    {!outletId && <OutletComparison key={overviewKey} />}
    </>
  );
}

/** Tabel angka gaji yang berlaku di tiap cabang aktif. */
function OutletComparison() {
  const [data, setData] = useState<{ standard: Settings; outlets: OutletSettings[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    apiFetch<{ standard: Settings; outlets: OutletSettings[] }>('/payroll/settings/outlets')
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, []);
  const cols: { key: Key; label: string; fmt: (n: number) => string }[] = [
    { key: 'basicSalaryProbation', label: 'Pokok percobaan', fmt: (n) => rupiah.format(n) },
    { key: 'basicSalaryRegular', label: 'Pokok tetap', fmt: (n) => rupiah.format(n) },
    { key: 'probationMonths', label: 'Percobaan', fmt: (n) => `${n} bln` },
    { key: 'mealAllowancePerDay', label: 'Uang makan', fmt: (n) => rupiah.format(n) },
    { key: 'latePenaltyPerMinute', label: 'Telat/hari', fmt: (n) => rupiah.format(n) },
    { key: 'kasbonMaxPercent', label: 'Kasbon', fmt: (n) => `${n}%` },
    { key: 'familyAllowance', label: 'Tunj. keluarga', fmt: (n) => rupiah.format(n) },
    { key: 'kpiIncentiveGradeA', label: 'Insentif A', fmt: (n) => rupiah.format(n) },
  ];
  return (
    <section className="mt-6 max-w-5xl space-y-2 text-sm" aria-labelledby="outlet-payroll-compare">
      <h3 id="outlet-payroll-compare" className="font-semibold text-slate-900">Angka gaji tiap cabang</h3>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[760px] text-left">
          <thead className="table-head">
            <tr>
              <th scope="col" className="px-3 py-2">Cabang</th>
              {cols.map((c) => <th key={c.key} scope="col" className="px-3 py-2 text-right">{c.label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!data ? (
              <tr><td colSpan={cols.length + 1} className="px-3 py-4 text-slate-500">Memuat…</td></tr>
            ) : data.outlets.length === 0 ? (
              <tr><td colSpan={cols.length + 1} className="empty-state">Belum ada cabang aktif.</td></tr>
            ) : (
              data.outlets.map((o) => (
                <tr key={o.outletId}>
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-900">{o.outletName}</div>
                    <span className={o.custom ? 'badge badge-info' : 'badge badge-neutral'}>{o.custom ? 'Khusus cabang' : 'Standar'}</span>
                  </td>
                  {cols.map((c) => (
                    <td
                      key={c.key}
                      className={`px-3 py-2 text-right tabular-nums ${o.custom && o.settings[c.key] !== data.standard[c.key] ? 'font-semibold text-sky-800' : 'text-slate-700'}`}
                    >
                      {c.fmt(o.settings[c.key])}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Angka tebal berbeda dari Standar.</p>
    </section>
  );
}
