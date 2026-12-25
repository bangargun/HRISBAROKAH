'use client';

import React, { useEffect, useState } from 'react';
import type { Person, RecapRow } from '@/lib/kiosk/today';
import type { KioskMethod, RecapRequest } from '@/lib/kiosk/types';
import { kioskFetch } from '@/lib/kiosk/api';
import { REQUEST_LABEL } from './RequestForm';
import { btnPrimary, hhmm, panel } from './ui';

export const RECAP_SECONDS = 45;

/** Permintaan pemilik 26 Des 2026: denda dan potongan disembunyikan sementara dari kru. true = tampil lagi. */
export const SHOW_FINES: boolean = false;

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const rp = (v: number | string) => rupiah.format(Number(v));

interface Fines {
  period: { start: string; end: string };
  asOf: string;
  rules: { latePenaltyPerMinute: number; breakLatePenaltyPerMinute: number; breakLateDailyTolerance: number; breakLateMonthlyTolerance: number; attendanceAllowancePerDay: number };
  fines: {
    daysPresent: number;
    lateMinutes: number;
    latePenalty: number;
    breakLateMinutes: number;
    breakLateCharged: number;
    breakLatePenalty: number;
    unpaidLeaveDays: number;
    absentDays: number;
    offExcessDays: number;
    unpaidDeduction: number;
    offFine: number;
    kasbonDeduction: number;
    attendanceAllowance: number;
    breakdown: {
      hasRoster: boolean;
      offQuota: number;
      offTaken: number;
      unusedOff: number;
      weekendOffDays: number;
      holidayOffDays: number;
      breakLate?: { date: string; minutes: number; tolerated: number; charged: number }[];
      late?: { date: string; minutes: number }[];
    };
  } | null;
}

const dayFmt = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const day = (ymd: string) => dayFmt.format(new Date(`${ymd}T00:00:00Z`));
const time = (d: Date | null) => (d ? hhmm(d) : '–');
// "1 j 5 m"; tanda pisah bila angka tidak tersedia di tablet
function minutes(m: number | null): string {
  if (m === null) return '–';
  const h = Math.floor(m / 60);
  return h > 0 ? `${h} j ${m % 60} m` : `${m} m`;
}

/**
 * Rekap pribadi kru yang baru dikenali: bulan berjalan (kru cabang ini) atau hari ini (kru tamu).
 * Tutup sendiri setelah 30 detik.
 */
const STATUS_LABEL: Record<string, string> = {
  PENDING_STORE_MANAGER: 'Menunggu Kepala Cabang',
  PENDING_HR: 'Menunggu HR',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
};

export default function MyRecap({
  person,
  rows,
  requests,
  proof,
  onClose,
}: {
  person: Person;
  rows: RecapRow[];
  requests: RecapRequest[];
  // Bukti identitas untuk mengambil potongan dan denda dari server
  proof: { method: KioskMethod; photoBase64: string; pin?: string };
  onClose: () => void;
}) {
  const [fines, setFines] = useState<Fines | null>(null);
  const [finesError, setFinesError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    kioskFetch('/kiosk/recap', { method: 'POST', body: JSON.stringify({ employeeId: person.employeeId, ...proof }) })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!alive) return;
        if (res.ok) setFines(body as Fines);
        else setFinesError(typeof body?.message === 'string' ? body.message : 'Potongan dan denda belum bisa dimuat.');
      })
      .catch(() => alive && setFinesError('Potongan dan denda butuh internet.'));
    return () => {
      alive = false;
    };
    // Sekali saat dibuka
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const breakLateBy = new Map((fines?.fines?.breakdown.breakLate ?? []).map((b) => [b.date, b]));
  const [left, setLeft] = useState(RECAP_SECONDS);
  useEffect(() => {
    const id = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (left <= 0) onClose();
  }, [left, onClose]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-4 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white">Rekap {person.fullName}</h1>
          <p className="text-sm text-slate-400">{person.isHome ? 'Bulan ini' : 'Hari ini di cabang ini'}</p>
        </div>
        <button type="button" onClick={onClose} className={btnPrimary}>
          Tutup ({Math.max(0, left)})
        </button>
      </div>

      {rows.length === 0 ? (
        <p className={`${panel} p-8 text-center text-base text-slate-300`}>Belum ada absen yang tercatat.</p>
      ) : (
        <div className={`${panel} overflow-x-auto`}>
          <table className="w-full text-left text-base text-slate-200">
            <thead className="border-b border-ink-700 text-sm text-slate-400">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Tanggal</th>
                <th scope="col" className="px-3 py-2 font-medium">Masuk</th>
                <th scope="col" className="px-3 py-2 font-medium">Pulang</th>
                <th scope="col" className="px-3 py-2 font-medium">Terlambat</th>
                <th scope="col" className="px-3 py-2 font-medium">Istirahat</th>
                <th scope="col" className="px-3 py-2 font-medium">Durasi</th>
                <th scope="col" className="px-3 py-2 font-medium">{SHOW_FINES ? 'Telat & denda istirahat' : 'Telat istirahat'}</th>
                <th scope="col" className="px-3 py-2 font-medium">Kerja</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.date} className="border-b border-ink-700/60 last:border-0">
                  <td className="whitespace-nowrap px-3 py-2">{day(r.date)}</td>
                  <td className="px-3 py-2">{time(r.clockIn)}</td>
                  <td className="px-3 py-2">{r.onBreak ? 'istirahat' : time(r.clockOut)}</td>
                  <td className={`px-3 py-2 ${r.lateMinutes ? 'text-brand-300' : ''}`}>{r.lateMinutes ? `${r.lateMinutes} m` : '–'}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {r.breaks.length ? r.breaks.map((b, i) => <p key={i}>{b.start}–{b.end ?? 'sedang'}</p>) : '–'}
                  </td>
                  <td className="px-3 py-2">{minutes(r.breakMinutes)}</td>
                  <td className={`px-3 py-2 ${breakLateBy.get(r.date)?.charged ? 'text-rose-300' : ''}`}>
                    {breakLateBy.get(r.date)
                      ? `${breakLateBy.get(r.date)!.minutes} m${!SHOW_FINES ? '' : breakLateBy.get(r.date)!.charged && fines ? `, denda ${rp(breakLateBy.get(r.date)!.charged * fines.rules.breakLatePenaltyPerMinute)}` : ', ditoleransi'}`
                      : SHOW_FINES || fines ? '–' : finesError ? 'butuh internet' : 'memuat…'}
                  </td>
                  <td className="px-3 py-2">{minutes(r.workMinutes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {SHOW_FINES ? (
        <FinesPanel data={fines} error={finesError} />
      ) : (
        fines?.fines?.breakdown.hasRoster && (
          <p className={`${panel} p-4 text-base text-slate-200`}>
            Off periode ini: {fines.fines.breakdown.offTaken} dari jatah {fines.fines.breakdown.offQuota}.
          </p>
        )
      )}
      {requests.length > 0 && (
        <section className={`${panel} p-4`} aria-labelledby="recap-requests">
          <h2 id="recap-requests" className="mb-2 text-base font-semibold text-white">Pengajuan cuti / izin</h2>
          <ul className="divide-y divide-ink-700/60 text-base text-slate-200">
            {requests.map((q, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {REQUEST_LABEL[q.type] ?? q.type}
                  {q.startDate && (
                    <span className="text-slate-400">
                      {' '}· {day(q.startDate)}{q.endDate && q.endDate !== q.startDate ? ` – ${day(q.endDate)}` : ''}
                    </span>
                  )}
                </span>
                <span className={q.status === 'APPROVED' ? 'text-emerald-300' : q.status === 'REJECTED' ? 'text-rose-300' : 'text-brand-200'}>
                  {STATUS_LABEL[q.status] ?? q.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-sm text-slate-400">Angka hari ini diperbarui setelah absen terkirim ke server.</p>
    </main>
  );
}

/** Potongan dan denda kehadiran periode gaji berjalan (perkiraan sampai hari ini). */
function FinesPanel({ data, error }: { data: Fines | null; error: string | null }) {
  if (error) return <p className={`${panel} p-4 text-base text-slate-300`}>{error}</p>;
  if (!data) return <p className={`${panel} p-4 text-base text-slate-400`}>Memuat potongan dan denda…</p>;
  const f = data.fines;
  if (!f) return <p className={`${panel} p-4 text-base text-slate-300`}>Belum ada perhitungan untuk periode ini.</p>;
  const b = f.breakdown;
  const items: [string, string, number][] = [
    [`Terlambat masuk`, `${b?.late?.length ?? 0} hari (${f.lateMinutes} menit), tidak dapat uang makan hari itu`, Number(f.latePenalty)],
    [
      `Terlambat kembali istirahat`,
      `${f.breakLateMinutes} menit, ${f.breakLateCharged} dipotong (toleransi ${data.rules.breakLateDailyTolerance} mnt/hari, ${data.rules.breakLateMonthlyTolerance} mnt/periode)`,
      Number(f.breakLatePenalty),
    ],
    [
      `Hari tanpa gaji`,
      [f.unpaidLeaveDays && `${f.unpaidLeaveDays} izin/sakit tidak dibayar`, f.absentDays && `${f.absentDays} mangkir`, f.offExcessDays && `${f.offExcessDays} off melebihi jatah`].filter(Boolean).join(', ') || 'tidak ada',
      Number(f.unpaidDeduction),
    ],
    [`Denda off`, b.hasRoster ? `${b.weekendOffDays} akhir pekan, ${b.holidayOffDays} libur nasional` : 'jadwal belum dibuat', Number(f.offFine)],
    [`Cicilan kasbon`, '', Number(f.kasbonDeduction)],
  ];
  const total = items.reduce((n, [, , v]) => n + v, 0);
  return (
    <section className={`${panel} p-4`} aria-labelledby="recap-fines">
      <h2 id="recap-fines" className="text-base font-semibold text-white">Potongan & denda periode ini</h2>
      <p className="mb-2 text-sm text-slate-400">
        {day(data.period.start)} – {day(data.period.end)} · perkiraan sampai {day(data.asOf)}; angka final ada di slip gaji
      </p>
      <ul className="divide-y divide-ink-700/60 text-base text-slate-200">
        {items.map(([label, note, value]) => (
          <li key={label} className="flex flex-wrap items-start justify-between gap-2 py-2">
            <span>
              {label}
              {note && <span className="block text-sm text-slate-400">{note}</span>}
            </span>
            <span className={value ? 'font-semibold text-rose-300' : 'text-slate-400'}>{value ? `−${rp(value)}` : '–'}</span>
          </li>
        ))}
        <li className="flex justify-between gap-2 py-2 font-semibold text-white">
          <span>Total potongan</span>
          <span className={total ? 'text-rose-300' : ''}>{total ? `−${rp(total)}` : rp(0)}</span>
        </li>
      </ul>
      {b.hasRoster && (
        <p className="mt-2 text-sm text-slate-300">
          Off {b.offTaken} dari jatah {b.offQuota}.{' '}
          {Number(f.attendanceAllowance)
            ? `Tunjangan full hadir sementara ${rp(f.attendanceAllowance)} (${b.unusedOff} jatah off belum diambil).`
            : `Tunjangan full hadir ${rp(data.rules.attendanceAllowancePerDay)} per jatah off yang tidak diambil.`}
        </p>
      )}
    </section>
  );
}
