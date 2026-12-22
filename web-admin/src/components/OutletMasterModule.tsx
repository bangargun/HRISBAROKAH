'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Coffee, ExternalLink, Loader2, Pencil, Plus, Power, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';
import { PeekCard, usePeek } from '@/components/Peek';
import HolidayList from '@/components/HolidayList';
import OutletDevicesPanel from '@/components/OutletDevicesPanel';
import PayrollSettingsModule, { OutletSettings, Settings } from '@/components/PayrollSettingsModule';
import { BreakRosterDialog, BreakSimulation } from '@/components/BreakRosterPanel';

type DayKey = 'weekday' | 'weekend' | 'holiday';

interface Outlet {
  id: string;
  code: string;
  name: string;
  brand: string | null;
  city: string | null;
  prayerCityId: string | null;
  prayerCityName: string | null;
  address: string;
  latitude: number;
  longitude: number;
  geofenceRadius: number;
  wifiBssid: string | null;
  managerId: string | null;
  manager: { id: string; fullName: string } | null;
  weekdayWorkStart: string;
  weekdayWorkEnd: string;
  weekendWorkStart: string;
  weekendWorkEnd: string;
  holidayWorkStart: string;
  holidayWorkEnd: string;
  weekdayOpen: string | null;
  weekdayClose: string | null;
  weekendOpen: string | null;
  weekendClose: string | null;
  holidayOpen: string | null;
  holidayClose: string | null;
  breakLimitMins: number;
  breakAutoStartMins: number;
  breakWindowStart: string | null;
  breakWindowEnd: string | null;
  breakRosterEnabled: boolean;
  breakManual: boolean;
  breakSessions?: BreakSession[] | null;
  severeLateAfter: string;
  phoneAttendance: boolean;
  kind: 'RESTO' | 'KANTOR';
  payrollCutoffDay: number;
  paydayDay: number;
  isActive: boolean;
  _count: { employees: number };
}

interface BreakSession {
  start: string;
  end: string;
  capacity: number;
}
type SessionInput = { start: string; end: string; capacity: string };

/** Isian form, urutannya sama dengan kolom di tabel. Sesi istirahat manual: [] = tidak dipakai. */
type OutletForm = { id?: string; sessions: SessionInput[] } & Record<
  | 'code' | 'name' | 'kind' | 'brand' | 'city' | 'prayerCityId' | 'address' | 'managerId'
  | 'weekdayWorkStart' | 'weekdayWorkEnd' | 'weekendWorkStart' | 'weekendWorkEnd' | 'holidayWorkStart' | 'holidayWorkEnd'
  | 'weekdayOpen' | 'weekdayClose' | 'weekendOpen' | 'weekendClose' | 'holidayOpen' | 'holidayClose'
  | 'breakLimitMins' | 'breakAutoStartMins' | 'breakWindowStart' | 'breakWindowEnd' | 'breakRosterEnabled' | 'breakManual' | 'severeLateAfter' | 'phoneAttendance' | 'latitude' | 'longitude' | 'geofenceRadius' | 'wifiBssid' | 'payrollCutoffDay' | 'paydayDay',
  string
>;

interface ManagerOption {
  id: string;
  fullName: string;
  user: { role: string; isActive: boolean };
}

// Sama dengan @Roles di backend outlets.controller.ts
const CREATORS = ['SUPER_ADMIN', 'HR_ADMIN'];
const EDITORS = ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER'];
const STATUS_CHANGERS = ['SUPER_ADMIN', 'HR_ADMIN'];
// Giliran istirahat: sama dengan @Roles BreakRosterController (Kepala Cabang hanya cabangnya)
const ROSTER_MANAGERS = ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER', 'STORE_MANAGER'];
// Angka gaji bersifat rahasia: sama dengan @Roles PayrollController
const PAYROLL_EDITORS = ['SUPER_ADMIN', 'HR_ADMIN', 'FINANCE_ADMIN'];

const DAYS: { key: DayKey; label: string }[] = [
  { key: 'weekday', label: 'Weekday (Sen–Jum)' },
  { key: 'weekend', label: 'Weekend (Sab–Min)' },
  { key: 'holiday', label: 'Libur nasional' },
];

const BRANDS = ['Ayam Pecak 2001 Seafood', 'Ayam Bakar Surabaya', 'Pecel Lele Pak Haji'];

const EMPTY_FORM: OutletForm = {
  code: '', name: '', kind: 'RESTO', brand: '', city: '', prayerCityId: '', address: '', managerId: '',
  weekdayWorkStart: '09:00', weekdayWorkEnd: '22:00',
  weekendWorkStart: '09:00', weekendWorkEnd: '23:00',
  holidayWorkStart: '09:00', holidayWorkEnd: '23:00',
  weekdayOpen: '10:00', weekdayClose: '22:00',
  weekendOpen: '10:00', weekendClose: '23:00',
  holidayOpen: '10:00', holidayClose: '23:00',
  breakLimitMins: '60', breakAutoStartMins: '15', breakWindowStart: '', breakWindowEnd: '', breakRosterEnabled: 'false', breakManual: 'false', severeLateAfter: '12:00', phoneAttendance: 'false', latitude: '', longitude: '', geofenceRadius: '50', wifiBssid: '',
  payrollCutoffDay: '31', paydayDay: '1',
  sessions: [],
};

function toForm(o: Outlet): OutletForm {
  const s = (v: string | number | null) => (v === null ? '' : String(v));
  return {
    id: o.id, code: o.code, name: o.name, kind: o.kind, brand: s(o.brand), city: s(o.city), prayerCityId: s(o.prayerCityId), address: o.address, managerId: s(o.managerId),
    weekdayWorkStart: o.weekdayWorkStart, weekdayWorkEnd: o.weekdayWorkEnd,
    weekendWorkStart: o.weekendWorkStart, weekendWorkEnd: o.weekendWorkEnd,
    holidayWorkStart: o.holidayWorkStart, holidayWorkEnd: o.holidayWorkEnd,
    weekdayOpen: s(o.weekdayOpen), weekdayClose: s(o.weekdayClose),
    weekendOpen: s(o.weekendOpen), weekendClose: s(o.weekendClose),
    holidayOpen: s(o.holidayOpen), holidayClose: s(o.holidayClose),
    breakLimitMins: s(o.breakLimitMins), breakAutoStartMins: s(o.breakAutoStartMins), breakWindowStart: s(o.breakWindowStart), breakWindowEnd: s(o.breakWindowEnd),
    breakRosterEnabled: String(o.breakRosterEnabled), breakManual: String(o.breakManual), severeLateAfter: o.severeLateAfter ?? '12:00', phoneAttendance: String(o.phoneAttendance), latitude: s(o.latitude), longitude: s(o.longitude),
    geofenceRadius: s(o.geofenceRadius), wifiBssid: s(o.wifiBssid),
    payrollCutoffDay: s(o.payrollCutoffDay), paydayDay: s(o.paydayDay),
    sessions: (o.breakSessions ?? []).map((x) => ({ start: x.start, end: x.end, capacity: String(x.capacity) })),
  };
}

/** Sesi manual untuk API (null = kembali ke giliran dari jendela + durasi) beserta jendelanya. */
/** "KAB. ASAHAN" -> "Kab. Asahan" */
function cityLabel(name: string) {
  return name.toLowerCase().replace(/(^|[\s.(-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

/** Wilayah jadwal sholat: kabupaten/kota dari daftar Kemenag, dicari dengan mengetik. '' = belum dipilih. */
function PrayerCityField({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [cities, setCities] = useState<{ id: string; name: string }[] | null>(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  useEffect(() => {
    apiFetch<{ id: string; name: string }[]>('/prayer-times/cities')
      .then(setCities)
      .catch((e: Error) => setError(e.message));
  }, []);
  // Tampilkan nama wilayah yang tersimpan setelah daftar termuat
  useEffect(() => {
    const hit = value && cities?.find((c) => c.id === value);
    if (hit) setText(cityLabel(hit.name));
  }, [cities, value]);
  const pick = (t: string) => {
    setText(t);
    const hit = cities?.find((c) => cityLabel(c.name).toLowerCase() === t.trim().toLowerCase());
    onChange(hit ? hit.id : '');
  };
  return (
    <label className="block space-y-1">
      <span className="font-medium text-slate-700">Wilayah jadwal sholat</span>
      <input
        list="prayer-cities"
        value={text}
        onChange={(e) => pick(e.target.value)}
        disabled={!cities}
        placeholder={cities ? 'Ketik nama kabupaten/kota, mis. Asahan' : 'Memuat daftar wilayah…'}
        className="input"
      />
      <datalist id="prayer-cities">
        {cities?.map((c) => <option key={c.id} value={cityLabel(c.name)} />)}
      </datalist>
      <span className={`block text-xs ${error || (text && !value) ? 'text-rose-600' : 'text-slate-500'}`}>
        {error || (text && !value ? 'Pilih wilayah dari daftar' : 'Jadwal resmi Kemenag. Kota kecamatan ikut kabupatennya, mis. Kisaran = Kab. Asahan.')}
      </span>
    </label>
  );
}

/** Cara mengatur istirahat cabang, untuk ditampilkan. */
function breakModeLabel(o: Pick<Outlet, 'breakRosterEnabled' | 'breakManual'>) {
  return !o.breakRosterEnabled ? 'Bebas, kru istirahat kapan saja' : o.breakManual ? 'Manual, jam tiap kru diatur setiap hari' : 'Otomatis, kru dibagi ke giliran';
}

export function sessionsBody(sessions: SessionInput[]) {
  if (!sessions.length) return { breakSessions: null };
  return {
    breakSessions: sessions.map((x) => ({ start: x.start, end: x.end, capacity: Number(x.capacity) })),
    breakWindowStart: sessions.map((x) => x.start).sort()[0],
    breakWindowEnd: sessions.map((x) => x.end).sort()[sessions.length - 1],
  };
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Jumlah giliran yang muat di jendela istirahat (sama dengan slotsFor di backend); '' bila tanpa jendela. */
function slotsIn(start: string, end: string, mins: string) {
  const d = Number(mins);
  if (!start || !end || !(d > 0)) return '';
  return String(Math.max(0, Math.floor((toMin(end) - toMin(start)) / d)));
}

/** Jam selesai jendela = mulai + giliran × durasi; '' bila jam mulai atau jumlah giliran kosong. */
function windowEnd(start: string, mins: string, count: string) {
  const n = Number(count);
  const d = Number(mins);
  if (!start || !(n > 0) || !(d > 0)) return '';
  const t = toMin(start) + n * d;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

const dayOfMonth = (d: number) => (d === 31 ? 'Akhir bulan' : `Tgl ${d}`);

/** Jam tiap giliran di jendela istirahat, mis. ["12:00–13:00", ...]. */
function slotTimes(start: string, end: string, mins: number) {
  const out: string[] = [];
  const hhmm = (t: number) => `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  if (mins <= 0) return out;
  for (let t = toMin(start); t + mins <= toMin(end); t += mins) out.push(`${hhmm(t)}–${hhmm(t + mins)}`);
  return out;
}

/** Nama cabang yang tersimpan huruf kapital semua ditampilkan Title Case; selain itu apa adanya. */
const titleCase = (name: string) =>
  name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : name;

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const rp = (n: number | string) => rupiah.format(Number(n));

/** Bagian form operasional yang dibuka tombol Ubah di kartu (null = form lengkap, mis. Tambah cabang). */
type OpsSection = 'info' | 'lokasi' | 'kepala' | 'jam' | 'istirahat' | 'absen' | 'gaji';
const SECTION_TITLE: Record<OpsSection, string> = {
  info: 'info cabang', lokasi: 'lokasi & absen', kepala: 'kepala cabang', jam: 'jam kerja', istirahat: 'istirahat', absen: 'absen', gaji: 'tutup buku & gajian',
};

/** Kartu angka gaji cabang; `sections` = bagian PAY_SECTIONS yang dibuka tombol Ubah. */
export const PAY_CARDS: { title: string; sections: string[]; office: boolean; both?: boolean; rows: [string, (v: Settings) => React.ReactNode][] }[] = [
  {
    title: 'Libur & off',
    sections: ['off'],
    office: false,
    rows: [
      ['Jatah off', (v) => `${v.offQuota} hari/periode`],
      ['Denda off akhir pekan', (v) => rp(v.weekendOffFine)],
      ['Denda off libur nasional', (v) => rp(v.holidayOffFine)],
      ['Off lebih jatah (staf/leader)', (v) => `${rp(v.excessOffFineStaff)} / ${rp(v.excessOffFineLeader)}`],
    ],
  },
  {
    title: 'Kasbon',
    sections: ['kasbon'],
    office: false,
    both: true,
    rows: [
      ['Batas cicilan', (v) => `${v.kasbonMaxPercent}% gaji pokok`],
      ['Pengajuan dibuka', (v) => `${v.kasbonOpenAfterPayday} hari setelah gajian`],
      ['Pengajuan ditutup', (v) => `${v.kasbonCloseBeforePayday} hari sebelum gajian`],
      ['Masa kerja minimal', (v) => (v.kasbonMinMonths > 0 ? `${v.kasbonMinMonths} bulan` : 'Tanpa syarat')],
    ],
  },
  {
    title: 'Gaji pokok & tunjangan',
    sections: ['pokok', 'tunjangan'],
    office: false,
    rows: [
      ['Gaji pokok (percobaan / tetap)', (v) => `${rp(v.basicSalaryProbation)} / ${rp(v.basicSalaryRegular)}`],
      ['Masa percobaan', (v) => `${v.probationMonths} bulan`],
      ['Uang makan', (v) => `${rp(v.mealAllowancePerDay)}/hari`],
      ['Tunjangan keluarga', (v) => `${rp(v.familyAllowance)}/bulan`],
      ['Insentif KPI nilai A', (v) => (Number(v.kpiIncentiveGradeA) > 0 ? rp(v.kpiIncentiveGradeA) : 'Tidak aktif')],
    ],
  },
  {
    title: 'Tunjangan masa kerja',
    sections: ['masaKerja'],
    office: false,
    rows: [
      ['Bulan ke-7 s.d. 12', (v) => `${rp(v.tenureAllowanceMonth7)}/bulan`],
      ['Bulan ke-13 s.d. 18', (v) => `${rp(v.tenureAllowanceMonth13)}/bulan`],
      ['Bulan ke-19 s.d. 24', (v) => `${rp(v.tenureAllowanceMonth19)}/bulan`],
      ['Setelah bulan ke-24', (v) => `+${rp(v.tenureAllowanceStep)} tiap 6 bulan`],
    ],
  },
  {
    title: 'Terlambat masuk kerja',
    sections: ['tunjangan'],
    office: false,
    rows: [
      ['Akibat telat', (v) => `Tidak dapat uang makan (${rp(v.mealAllowancePerDay)}), tanpa denda lain`],
      ['Kena sejak', () => 'Menit pertama lewat jam mulai shift'],
      ['Telat lewat batas jam', () => 'Tanpa istirahat + teguran'],
      ['Tetap dapat uang makan', () => 'Supervisor & Asisten SPV'],
    ],
  },
  {
    title: 'Terlambat kembali dari istirahat',
    sections: ['telatIstirahat'],
    office: false,
    rows: [
      ['Toleransi per hari', (v) => `${v.breakLateDailyTolerance} menit`],
      ['Toleransi per periode', (v) => `${v.breakLateMonthlyTolerance} menit`],
      ['Potongan di atas toleransi', (v) => `${rp(v.breakLatePenaltyPerMinute)}/menit`],
    ],
  },
  {
    title: 'Denda SOP per kejadian',
    sections: ['sop'],
    office: false,
    rows: [
      ['Off mendadak (< H-3)', (v) => rp(v.fineShortNotice)],
      ['Sakit tanpa surat (weekend/libur)', (v) => rp(v.fineSickNoLetter)],
      ['Masuk 25–50% jam kerja', (v) => rp(v.fineHalfDay)],
      ['Masuk < 25% jam kerja', (v) => rp(v.fineQuarterDay)],
    ],
  },
  { title: 'Potongan staf kantor', sections: ['kantor'], office: true, rows: [['Tidak masuk tanpa keterangan', (v) => `${rp(v.officeAbsentFine)}/hari`]] },
];

export function RuleCard({ title, onEdit, children }: { title: string; onEdit?: () => void; children: React.ReactNode }) {
  return (
    <section>
      <div className="flex min-h-11 items-end justify-between gap-2 border-b-2 border-ink pb-1 sm:min-h-9">
        <h3 className="pb-1 text-base font-semibold text-slate-900">{title}</h3>
        {onEdit && (
          <button type="button" onClick={onEdit} className="btn btn-sm btn-ghost" aria-label={`Ubah ${title}`}>
            <Pencil className="h-3.5 w-3.5" aria-hidden /> Ubah
          </button>
        )}
      </div>
      <div className="divide-y divide-slate-200">{children}</div>
    </section>
  );
}

/** Kolom yang disembunyikan di layar sempit; isinya tetap ada di halaman cabang. */
const WIDE = 'hidden whitespace-nowrap px-2 md:table-cell xl:px-3';

/** Yang belum lengkap di satu cabang, beserta bagian form yang mengisinya. */
function todo(o: Outlet): { label: string; section: OpsSection }[] {
  if (!o.isActive) return [];
  return [
    ...(o.kind !== 'KANTOR' && !o.manager ? [{ label: 'Kepala cabang belum dipilih', section: 'kepala' as const }] : []),
    ...(!o.prayerCityId ? [{ label: 'Wilayah sholat belum dipilih', section: 'lokasi' as const }] : []),
  ];
}
const tint = (o: Outlet) => (!o.isActive ? 'bg-slate-700' : o.kind === 'KANTOR' ? 'bg-violet-800' : 'bg-blue-800');
const hours = (o: Outlet, d: DayKey) => `${o[`${d}WorkStart`]}–${o[`${d}WorkEnd`]}`;

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs">{label}</dt>
      <dd className="text-base font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

// Sama dengan @Roles PUT /outlets/:id/position-targets
const TARGET_EDITORS = ['SUPER_ADMIN', 'HR_ADMIN'];

interface PositionTarget {
  positionId: string;
  title: string;
  department: string;
  target: number;
  actual: number;
}

/** Jumlah karyawan ideal per jabatan di cabang ini, dibanding karyawan aktif (dipakai Dashboard). */
function PositionTargetsCard({ outletId, outletName, canEdit }: { outletId: string; outletName: string; canEdit: boolean }) {
  const [rows, setRows] = useState<PositionTarget[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    apiFetch<PositionTarget[]>(`/outlets/${outletId}/position-targets`)
      .then(setRows)
      .catch((e) => setError((e as Error).message));
  }, [outletId]);
  useEffect(load, [load]);

  const shown = (rows ?? []).filter((r) => r.target > 0 || r.actual > 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const targets = (rows ?? []).map((r) => ({ positionId: r.positionId, target: Number(draft[r.positionId] ?? r.target) || 0 }));
      await apiFetch(`/outlets/${outletId}/position-targets`, { method: 'PUT', body: JSON.stringify({ targets }) });
      setEditing(false);
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <RuleCard
      title="Jumlah ideal per jabatan"
      onEdit={canEdit && rows ? () => { setDraft({}); setEditing(true); } : undefined}
    >
      {!rows ? (
        <p className="py-2.5 text-slate-600">{error ?? 'Memuat…'}</p>
      ) : shown.length === 0 ? (
        <p className="py-2.5 text-slate-600">Belum diisi. Isi jumlah ideal agar Dashboard bisa menunjukkan jabatan yang kurang.</p>
      ) : (
        shown.map((r) => (
          <Row key={r.positionId} label={r.title}>
            <span className={r.target > 0 && r.actual < r.target ? 'font-medium text-rose-700' : ''}>
              {r.actual} dari {r.target || '–'}
              {r.target > 0 && r.actual < r.target && ` (kurang ${r.target - r.actual})`}
            </span>
          </Row>
        ))
      )}
      {editing && rows && (
        <Dialog wide title={`Jumlah ideal per jabatan · ${outletName}`} onClose={() => !saving && setEditing(false)}>
          <form onSubmit={save} className="space-y-3 text-sm">
            <p className="text-slate-600">Isi 0 untuk jabatan yang tidak ada di cabang ini.</p>
            <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {rows.map((r) => (
                <label key={r.positionId} className="flex items-center justify-between gap-3">
                  <span className="text-slate-800">
                    {r.title} <span className="text-xs text-slate-500">· {r.department} · sekarang {r.actual}</span>
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    inputMode="numeric"
                    value={draft[r.positionId] ?? String(r.target)}
                    onChange={(e) => setDraft({ ...draft, [r.positionId]: e.target.value })}
                    className="input w-20 text-right"
                  />
                </label>
              ))}
            </div>
            {error && <p role="alert" className="alert-error">{error}</p>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" disabled={saving} onClick={() => setEditing(false)} className="btn btn-ghost px-4">Batal</button>
              <button type="submit" disabled={saving} className="btn btn-primary px-4">Simpan</button>
            </div>
          </form>
        </Dialog>
      )}
    </RuleCard>
  );
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <span className="text-slate-600">{label}</span>
      <span className="text-right font-medium tabular-nums text-slate-900">{children}</span>
    </div>
  );
}

export default function OutletMasterModule() {
  const role = getSessionUser()?.role ?? '';
  const canCreate = CREATORS.includes(role);
  const canEdit = EDITORS.includes(role);
  const canChangeStatus = STATUS_CHANGERS.includes(role);
  const canSetPayroll = PAYROLL_EDITORS.includes(role);
  const canRoster = ROSTER_MANAGERS.includes(role);
  const [rosterOf, setRosterOf] = useState<Outlet | null>(null);

  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [form, setForm] = useState<OutletForm | null>(null);
  const [toggling, setToggling] = useState<Outlet | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setOutlets(await apiFetch<Outlet[]>('/outlets?all=true'));
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(data: OutletForm) {
    const { id, code, sessions, ...f } = data;
    const body = {
      ...f,
      managerId: f.managerId || null,
      latitude: Number(f.latitude),
      longitude: Number(f.longitude),
      geofenceRadius: Number(f.geofenceRadius),
      breakLimitMins: Number(f.breakLimitMins),
      breakAutoStartMins: Number(f.breakAutoStartMins),
      breakWindowStart: f.breakWindowStart || null,
      breakWindowEnd: f.breakWindowEnd || null,
      breakRosterEnabled: f.breakRosterEnabled === 'true',
      breakManual: f.breakManual === 'true',
      ...sessionsBody(sessions),
      ...(f.severeLateAfter && { severeLateAfter: f.severeLateAfter }),
      phoneAttendance: f.phoneAttendance === 'true',
      payrollCutoffDay: Number(f.payrollCutoffDay),
      paydayDay: Number(f.paydayDay),
    };
    if (id) {
      await apiFetch(`/outlets/${id}`, { method: 'PUT', body: JSON.stringify(body) });
    } else {
      const { managerId, ...createBody } = body;
      await apiFetch('/outlets', { method: 'POST', body: JSON.stringify({ ...createBody, code }) });
    }
    setForm(null);
    setNotice({ kind: 'ok', text: `Cabang "${data.name.trim()}" ${id ? 'diperbarui' : 'ditambahkan'}.` });
    await load();
  }

  async function confirmToggle(outlet: Outlet) {
    setToggling(null);
    try {
      if (outlet.isActive) {
        await apiFetch(`/outlets/${outlet.id}`, { method: 'DELETE' });
      } else {
        await apiFetch(`/outlets/${outlet.id}`, { method: 'PUT', body: JSON.stringify({ isActive: true }) });
      }
      setNotice({ kind: 'ok', text: `Cabang "${outlet.name}" ${outlet.isActive ? 'dinonaktifkan' : 'diaktifkan kembali'}.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    }
    await load();
  }

  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [only, setOnly] = useState<OpsSection[] | null>(null);
  const [payEdit, setPayEdit] = useState<{ title: string; sections: string[] } | null>(null);
  const [pay, setPay] = useState<OutletSettings | null>(null);

  const shown = outlets.filter((o) => `${o.name} ${o.code} ${o.brand ?? ''} ${o.city ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));
  // Kepala Cabang hanya punya satu cabang, jadi langsung halaman cabangnya
  const selected = outlets.length === 1 ? outlets[0] : outlets.find((o) => o.id === selectedId) ?? null;
  // Yang nonaktif di bawah
  const sorted = [...shown].sort((a, b) => Number(b.isActive) - Number(a.isActive));
  const peekApi = usePeek({ width: 560, min: 380 });
  const { peek, enter: enterName, leave: leavePeek, close: closePeek } = peekApi;
  const peekOutlet = peek && shown.find((o) => o.id === peek.id);
  const open = (id: string | null) => {
    closePeek();
    setNotice(null);
    setSelectedId(id);
    // Di HP yang bergulir seluruh halaman, jadi kembali ke kepala cabangnya
    rootRef.current?.scrollIntoView();
  };

  const loadPay = useCallback(async (outletId: string) => {
    setPay(null);
    try {
      setPay(await apiFetch<OutletSettings>(`/payroll/settings/outlets/${outletId}`));
    } catch {
      setPay(null);
    }
  }, []);
  useEffect(() => {
    if (selected && canSetPayroll) loadPay(selected.id);
  }, [selected?.id, canSetPayroll, loadPay]); // eslint-disable-line react-hooks/exhaustive-deps

  const editOps = (o: Outlet, sections: OpsSection[]) => {
    setNotice(null);
    setOnly(sections);
    setForm(toForm(o));
  };
  const rowActions = (o: Outlet) =>
    [
      canEdit && { label: 'Ubah info', Icon: Pencil, act: () => editOps(o, ['info']), tone: 'hover:bg-slate-200 hover:text-slate-900' },
      canRoster && o.isActive && o.kind !== 'KANTOR' && { label: 'Giliran istirahat hari ini', Icon: Coffee, act: () => setRosterOf(o), tone: 'hover:bg-slate-200 hover:text-slate-900' },
      canChangeStatus && {
        label: o.isActive ? 'Nonaktifkan' : 'Aktifkan',
        Icon: o.isActive ? Power : RotateCcw,
        act: () => setToggling(o),
        tone: o.isActive ? 'hover:bg-rose-100 hover:text-rose-700' : 'hover:bg-slate-200 hover:text-slate-900',
      },
    ].flatMap((a) =>
      a
        ? [
            <button
              key={a.label}
              type="button"
              title={a.label}
              aria-label={`${a.label}: ${titleCase(o.name)}`}
              onClick={(e) => {
                e.stopPropagation();
                closePeek();
                a.act();
              }}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 sm:h-9 sm:w-9 ${a.tone}`}
            >
              <a.Icon className="h-4 w-4" aria-hidden />
            </button>,
          ]
        : [],
    );
  const editPay = (title: string, sections: string[]) => {
    setNotice(null);
    setPayEdit({ title, sections });
  };

  const people = outlets.reduce((n, o) => n + (o.isActive ? o._count.employees : 0), 0);
  const activeCount = outlets.filter((o) => o.isActive).length;
  const items = selected ? todo(selected) : [];
  const outline = 'btn border border-white/50 text-white hover:bg-white hover:text-ink';
  const todoTag = (label: string) => <span key={label} className="rounded bg-yellow-300 px-1.5 py-0.5 text-xs font-medium text-ink">{label}</span>;
  const kindTag = (o: Outlet) => (
    <>
      {!o.isActive && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs font-medium text-slate-800">Nonaktif</span>}
      {o.kind === 'KANTOR' && <span className="rounded bg-violet-100 px-1.5 py-0.5 text-xs font-medium text-violet-900">Kantor</span>}
    </>
  );
  const hasActions = canEdit || canRoster || canChangeStatus;

  return (
    <div ref={rootRef} className="-m-4 text-sm sm:-m-6 lg:flex lg:h-[calc(100%+3rem)] lg:flex-col">
      <div className="flex shrink-0 flex-wrap gap-2 border-b border-slate-200 bg-white px-4 py-4 sm:px-8">
        {outlets.length > 1 && (
          <select aria-label="Outlet" value={selected?.id ?? ''} onChange={(e) => open(e.target.value || null)} className="input font-medium sm:w-auto sm:min-w-[20rem]">
            <option value="">Semua outlet</option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>{titleCase(o.name)}{o.isActive ? '' : ' (nonaktif)'}</option>
            ))}
          </select>
        )}
        {!selected && outlets.length > 1 && (
          <div className="relative min-w-[11rem] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
            <label className="sr-only" htmlFor="outlet-search">Cari outlet</label>
            <input id="outlet-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama, kode, atau kota" className="input h-full pl-9" />
          </div>
        )}
        <button type="button" onClick={load} disabled={loading} aria-label="Muat ulang" title="Muat ulang" className="btn btn-secondary ml-auto w-11 shrink-0 px-0 sm:w-10">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
        </button>
        {selected && outlets.length > 1 && (
          <button type="button" onClick={() => open(null)} className="btn btn-dark shrink-0">Selesai</button>
        )}
      </div>

      <article key={selected?.id ?? 'all'} aria-label={selected ? titleCase(selected.name) : 'Semua outlet'} onScroll={closePeek} className="min-w-0 bg-white lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        {loadError && outlets.length === 0 ? (
          <div role="alert" className="alert-error m-4 sm:mx-8">
            <p>{loadError}</p>
            <button type="button" onClick={load} className="btn btn-secondary mt-3">Coba lagi</button>
          </div>
        ) : loading && outlets.length === 0 ? (
          <p className="flex items-center justify-center gap-2 p-10 text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat cabang…
          </p>
        ) : (
          <>
            <header className={`${selected ? tint(selected) : 'bg-ink'} px-4 py-5 text-white sm:px-8 sm:py-6`}>
              <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
                <div className="min-w-0 flex-1 basis-64">
                  <h2 className="text-balance text-2xl font-bold tracking-tight">{selected ? titleCase(selected.name) : 'Semua outlet'}</h2>
                  <p className="mt-1">
                    {selected
                      ? [selected.brand, selected.code, selected.kind === 'KANTOR' ? 'Kantor' : 'Resto', !selected.isActive && 'Nonaktif'].filter(Boolean).join(', ')
                      : `${activeCount} outlet aktif${outlets.length > activeCount ? `, ${outlets.length - activeCount} nonaktif` : ''}`}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p>Karyawan</p>
                  <p className="text-3xl font-bold tabular-nums tracking-tight">{selected ? selected._count.employees : people}</p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
                <dl className="flex flex-wrap gap-x-8 gap-y-3">
                  {selected ? (
                    <>
                      {selected.kind !== 'KANTOR' && <Figure label="Kepala cabang">{selected.manager?.fullName ?? 'Belum dipilih'}</Figure>}
                      {selected.kind !== 'KANTOR' && <Figure label="Jam kerja Sen–Jum">{hours(selected, 'weekday')}</Figure>}
                      <Figure label="Tutup buku">{dayOfMonth(selected.payrollCutoffDay)}</Figure>
                      <Figure label="Gajian">{dayOfMonth(selected.paydayDay)}</Figure>
                    </>
                  ) : (
                    <>
                      <Figure label="Resto">{outlets.filter((o) => o.isActive && o.kind !== 'KANTOR').length}</Figure>
                      <Figure label="Kantor">{outlets.filter((o) => o.isActive && o.kind === 'KANTOR').length}</Figure>
                      <Figure label="Belum lengkap">{outlets.filter((o) => todo(o).length > 0).length}</Figure>
                    </>
                  )}
                </dl>
                <div className="flex flex-wrap gap-2">
                  {selected ? (
                    <>
                      {canRoster && selected.isActive && selected.kind !== 'KANTOR' && (
                        <button type="button" onClick={() => setRosterOf(selected)} className={outline}>
                          <Coffee className="h-4 w-4" aria-hidden /> Giliran istirahat hari ini
                        </button>
                      )}
                      {canChangeStatus && (
                        <button type="button" onClick={() => setToggling(selected)} className={outline}>{selected.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
                      )}
                      {canEdit && (
                        <button type="button" onClick={() => editOps(selected, ['info'])} className="btn bg-white text-ink hover:bg-slate-100">
                          <Pencil className="h-4 w-4" aria-hidden /> Ubah info
                        </button>
                      )}
                    </>
                  ) : (
                    canCreate && (
                      <button
                        type="button"
                        onClick={() => {
                          setNotice(null);
                          setOnly(null);
                          setForm({ ...EMPTY_FORM });
                        }}
                        className="btn bg-white text-ink hover:bg-slate-100"
                      >
                        <Plus className="h-4 w-4" aria-hidden /> Tambah cabang
                      </button>
                    )
                  )}
                </div>
              </div>
            </header>

            {items.length > 0 && selected && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-yellow-300 px-4 py-3 text-ink sm:px-8">
                <p className="min-w-0 flex-1 font-medium">{items.map((t) => t.label).join('. ')}.</p>
                {canEdit && (
                  <button type="button" onClick={() => editOps(selected, items.map((t) => t.section))} className="btn btn-dark">Lengkapi</button>
                )}
              </div>
            )}
            {notice && (
              <p role={notice.kind === 'error' ? 'alert' : 'status'} className={`sticky top-2 z-10 mx-4 mt-4 sm:mx-8 ${notice.kind === 'error' ? 'alert-error' : 'alert-success'}`}>
                {notice.text}
              </p>
            )}

            {selected ? (
              <>
                <div className="grid items-start gap-x-12 gap-y-8 px-4 py-6 sm:px-8 lg:grid-cols-2">
                    <RuleCard title="Lokasi & absen" onEdit={canEdit ? () => editOps(selected, ['lokasi', 'absen']) : undefined}>
                      <Row label="Alamat">
                        {[selected.address, selected.city].filter(Boolean).join(', ')} ·{' '}
                        <a href={`https://www.google.com/maps?q=${selected.latitude},${selected.longitude}`} target="_blank" rel="noreferrer" className="link inline-flex items-center gap-1">
                          Peta <ExternalLink className="h-3 w-3" aria-hidden />
                        </a>
                      </Row>
                      <Row label="Jadwal sholat">{selected.prayerCityName ? `${cityLabel(selected.prayerCityName)} (jadwal resmi Kemenag)` : 'Wilayah belum dipilih'}</Row>
                      <Row label="Radius absen">{selected.geofenceRadius} m</Row>
                      {selected.kind === 'KANTOR' ? (
                        <Row label="Cara absen">HP dengan selfie</Row>
                      ) : (
                        <>
                          <Row label="Cara absen">Tablet cabang</Row>
                          <Row label="Absen lewat HP">{selected.phoneAttendance ? <span className="badge badge-success">Boleh</span> : 'Tidak'}</Row>
                        </>
                      )}
                    </RuleCard>

                    <RuleCard title="Jam kerja (buka tamu)" onEdit={canEdit && selected.kind !== 'KANTOR' ? () => editOps(selected, ['jam']) : undefined}>
                      {selected.kind === 'KANTOR' ? (
                        <p className="py-2.5 text-slate-600">Jam masuk dan pulang diatur per karyawan. Senin–Sabtu, absen lewat HP.</p>
                      ) : (
                        <table className="mt-2 w-full text-left tabular-nums">
                          <thead>
                            <tr className="text-xs text-slate-500">
                              <th scope="col" className="pb-1 font-medium">Hari</th>
                              <th scope="col" className="pb-1 text-right font-medium">Jam kerja</th>
                              <th scope="col" className="pb-1 text-right font-medium">Buka tamu</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {DAYS.map((d) => {
                              const open = selected[`${d.key}Open`];
                              const close = selected[`${d.key}Close`];
                              return (
                                <tr key={d.key}>
                                  <th scope="row" className="py-1.5 text-left font-normal text-slate-600">{d.label.split(' (')[0]}</th>
                                  <td className="py-1.5 text-right text-slate-900">{selected[`${d.key}WorkStart`]}–{selected[`${d.key}WorkEnd`]}</td>
                                  <td className="py-1.5 text-right text-slate-900">{open && close ? `${open}–${close}` : <span className="text-slate-400">–</span>}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </RuleCard>

                    {selected.kind !== 'KANTOR' && (
                      <RuleCard title="Istirahat" onEdit={canEdit ? () => editOps(selected, ['istirahat']) : undefined}>
                        <Row label="Durasi">{selected.breakLimitMins} menit</Row>
                        <Row label="Toleransi mulai istirahat">{selected.breakAutoStartMins} menit, lewat itu dimulai otomatis</Row>
                        <Row label="Cara mengatur">{breakModeLabel(selected)}</Row>
                        {selected.breakRosterEnabled && selected.breakManual ? null : selected.breakSessions?.length ? (
                          <Row label="Sesi sendiri">
                            {selected.breakSessions.map((x, i) => (
                              <span key={i} className="block tabular-nums">Sesi {i + 1}: {x.start}–{x.end} · {x.capacity} orang</span>
                            ))}
                          </Row>
                        ) : selected.breakWindowStart && selected.breakWindowEnd ? (
                          <Row label="Giliran">
                            {slotsIn(selected.breakWindowStart, selected.breakWindowEnd, String(selected.breakLimitMins))} giliran, {selected.breakWindowStart}–{selected.breakWindowEnd}
                          </Row>
                        ) : (
                          <Row label="Giliran">Bebas, tanpa jam istirahat</Row>
                        )}
                        <Row label="Tidak dapat istirahat bila masuk telat lewat">{selected.severeLateAfter}</Row>
                        {!selected.breakManual && !selected.breakSessions?.length && selected.breakWindowStart && selected.breakWindowEnd && (
                          <div className="flex flex-wrap gap-2 py-2.5">
                            {slotTimes(selected.breakWindowStart, selected.breakWindowEnd, selected.breakLimitMins).map((t) => (
                              <span key={t} className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs tabular-nums text-slate-700">{t}</span>
                            ))}
                          </div>
                        )}
                      </RuleCard>
                    )}

                    <RuleCard title="Kepala cabang & kru" onEdit={canEdit ? () => editOps(selected, ['kepala']) : undefined}>
                      <Row label="Kepala cabang">{selected.manager?.fullName ?? <span className="rounded bg-yellow-300 px-1.5 py-0.5 text-xs text-ink">Belum dipilih</span>}</Row>
                      <Row label="Karyawan aktif">{selected._count.employees} orang</Row>
                    </RuleCard>

                    {selected.kind !== 'KANTOR' && <PositionTargetsCard key={selected.id} outletId={selected.id} outletName={titleCase(selected.name)} canEdit={TARGET_EDITORS.includes(role)} />}

                    <RuleCard title="Tutup buku & gajian" onEdit={canEdit ? () => editOps(selected, ['gaji']) : undefined}>
                      <Row label="Tutup buku">{dayOfMonth(selected.payrollCutoffDay)}</Row>
                      <Row label="Tanggal gajian">{dayOfMonth(selected.paydayDay)}</Row>
                    </RuleCard>
                </div>
                {canSetPayroll && (
                  <div className="px-4 pb-8 sm:px-8">
                    <div className="flex flex-wrap items-center gap-3 pb-4">
                      <h2 className="text-xl font-bold tracking-tight text-slate-900">Aturan gaji</h2>
                      {pay && (
                        <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${pay.custom ? 'bg-orange-100 text-orange-900' : 'bg-slate-200 text-slate-800'}`}>
                          {pay.custom ? 'Khusus cabang ini' : 'Memakai Aturan Standar'}
                        </span>
                      )}
                    </div>
                    {pay ? (
                      <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-2">
                        {PAY_CARDS.filter((c) => (selected.kind === 'KANTOR') === c.office || c.both).map((c) => (
                          <RuleCard key={c.title} title={c.title} onEdit={() => editPay(c.title, c.sections)}>
                            {c.rows.map(([label, fmt]) => (
                              <Row key={label} label={label}>{fmt(pay.settings)}</Row>
                            ))}
                          </RuleCard>
                        ))}
                      </div>
                    ) : (
                      <p className="text-slate-600">Memuat…</p>
                    )}
                  </div>
                )}
              </>
            ) : sorted.length === 0 ? (
              <p className="p-10 text-center text-slate-600">{outlets.length === 0 ? 'Belum ada cabang.' : 'Tidak ada cabang yang cocok.'}</p>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b-2 border-ink text-xs text-slate-600">
                    <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Outlet</th>
                    {['Kepala cabang', 'Jam kerja Sen–Jum', 'Tutup buku', 'Gajian'].map((h) => (
                      <th key={h} scope="col" className={`${WIDE} py-3 font-medium`}>{h}</th>
                    ))}
                    <th scope="col" className={`py-3 pl-2 pr-4 text-right font-medium ${hasActions ? '' : 'sm:pr-8'}`}>Karyawan</th>
                    {hasActions && <th scope="col" className="hidden py-3 pl-2 pr-8 text-right font-medium sm:table-cell">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {sorted.map((o) => (
                    // Seluruh baris bisa ditekan; tombol pada nama melayani papan ketik dan pembaca layar
                    <tr key={o.id} onClick={() => open(o.id)} className={`cursor-pointer border-t border-slate-200 ${peek?.id === o.id ? 'bg-slate-100' : 'hover:bg-slate-50'}`}>
                      <td className="w-full py-2.5 pl-4 pr-2 sm:pl-8">
                        <button type="button" onPointerEnter={(e) => enterName(e, o.id)} onPointerLeave={leavePeek} className="group text-left">
                          <span className={`block font-semibold underline decoration-slate-300 underline-offset-4 group-hover:decoration-slate-900 ${o.isActive ? 'text-slate-900' : 'text-slate-600'}`}>{titleCase(o.name)}</span>
                          <span className="mt-0.5 block text-xs text-slate-600">{[o.code, o.city].filter(Boolean).join(', ')}</span>
                        </button>
                        <div className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
                          {kindTag(o)}
                          {todo(o).map((t) => todoTag(t.label))}
                        </div>
                        <div className="-ml-3 flex sm:hidden">{rowActions(o)}</div>
                      </td>
                      <td className={`${WIDE} ${o.manager ? '' : 'text-slate-500'}`}>{o.manager?.fullName ?? '-'}</td>
                      <td className={WIDE}>{o.kind === 'KANTOR' ? 'Per orang' : hours(o, 'weekday')}</td>
                      <td className={WIDE}>{dayOfMonth(o.payrollCutoffDay)}</td>
                      <td className={WIDE}>{dayOfMonth(o.paydayDay)}</td>
                      <td className={`whitespace-nowrap py-2.5 pl-2 pr-4 text-right text-base font-bold text-slate-900 ${hasActions ? '' : 'sm:pr-8'}`}>{o._count.employees}</td>
                      {hasActions && <td data-actions className="hidden whitespace-nowrap py-2.5 pl-2 pr-6 text-right sm:table-cell">{rowActions(o)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {(!selected || outlets.length === 1) && (
              <div className="px-4 py-8 sm:px-8">
                <HolidayList />
              </div>
            )}
          </>
        )}
        {selected && outlets.length > 1 && (
          <div className="border-t border-slate-200 px-4 py-4 sm:px-8 lg:hidden">
            <button type="button" onClick={() => open(null)} className="btn btn-dark w-full">Selesai</button>
          </div>
        )}
      </article>

      {peekOutlet && (
        <PeekCard api={peekApi}>
          <div className={`${tint(peekOutlet)} px-5 py-4 text-white`}>
            <p className="text-balance text-xl font-bold">{titleCase(peekOutlet.name)}</p>
            <p className="mt-0.5">{[peekOutlet.address, peekOutlet.city].filter(Boolean).join(', ')}</p>
          </div>
          <div className="divide-y divide-slate-200 px-5 py-2">
            {peekOutlet.kind !== 'KANTOR' &&
              DAYS.map((d) => {
                const from = peekOutlet[`${d.key}Open`];
                const to = peekOutlet[`${d.key}Close`];
                return (
                  <Row key={d.key} label={d.label}>
                    {hours(peekOutlet, d.key)}
                    {from && to && <span className="block text-xs font-normal text-slate-600">buka tamu {from}–{to}</span>}
                  </Row>
                );
              })}
            {peekOutlet.kind !== 'KANTOR' && <Row label="Istirahat">{peekOutlet.breakLimitMins} menit</Row>}
            <Row label="Absen">{peekOutlet.kind === 'KANTOR' ? 'HP dengan selfie' : peekOutlet.phoneAttendance ? 'Tablet cabang dan HP' : 'Tablet cabang'}</Row>
          </div>
        </PeekCard>
      )}

      {rosterOf && <BreakRosterDialog outlet={rosterOf} onClose={() => setRosterOf(null)} />}

      {form && <OutletFormDialog initial={form} only={only} onCancel={() => setForm(null)} onSave={save} />}

      {payEdit && selected && (
        <Dialog wide title={`${payEdit.title} · ${titleCase(selected.name)}`} onClose={() => setPayEdit(null)}>
          <PayrollSettingsModule outletId={selected.id} only={payEdit.sections} onChanged={() => loadPay(selected.id)} />
        </Dialog>
      )}

      {toggling && (
        <Dialog title={`${toggling.isActive ? 'Nonaktifkan' : 'Aktifkan kembali'} cabang "${toggling.name}"?`} onClose={() => setToggling(null)}>
          <p className="text-slate-600">
            {toggling.isActive
              ? 'Cabang nonaktif tidak muncul di pilihan cabang. Riwayat absensi dan gajinya tetap tersimpan. Cabang yang masih punya karyawan aktif tidak bisa dinonaktifkan.'
              : 'Cabang akan muncul lagi di pilihan cabang.'}
          </p>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => setToggling(null)} className="btn btn-ghost px-4">
              Batal
            </button>
            <button
              type="button"
              onClick={() => confirmToggle(toggling)}
              className={`btn px-4 ${toggling.isActive ? 'btn-danger' : 'btn-primary'}`}
            >
              {toggling.isActive ? 'Nonaktifkan' : 'Aktifkan'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/**
 * Form data cabang. `only` = bagian yang dibuka tombol Ubah di kartu; isian lain ikut terkirim apa adanya.
 * Null = form lengkap (Tambah cabang).
 */
function OutletFormDialog({
  initial,
  only,
  onCancel,
  onSave,
}: {
  initial: OutletForm;
  only: OpsSection[] | null;
  onCancel: () => void;
  onSave: (data: OutletForm) => Promise<void>;
}) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [managers, setManagers] = useState<ManagerOption[]>([]);
  const isEdit = Boolean(initial.id);
  const show = (sec: OpsSection) => !only || only.includes(sec);
  const isOffice = data.kind === 'KANTOR';
  const slotCount = slotsIn(data.breakWindowStart, data.breakWindowEnd, data.breakLimitMins);
  const ownSessions = data.sessions.length > 0;
  const mode = data.breakRosterEnabled !== 'true' ? 'free' : data.breakManual === 'true' ? 'manual' : 'auto';
  const setMode = (m: typeof mode) => setData({ ...data, breakRosterEnabled: String(m !== 'free'), breakManual: String(m === 'manual') });
  const setSession = (i: number, patch: Partial<SessionInput>) =>
    setData({ ...data, sessions: data.sessions.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  // Sesi baru menyambung dari sesi terakhir sepanjang durasi istirahat
  const nextSession = (prev: SessionInput | undefined): SessionInput => {
    const start = prev?.end || data.breakWindowStart || '14:00';
    return { start, end: windowEnd(start, data.breakLimitMins || '60', '1') || start, capacity: prev?.capacity ?? '1' };
  };
  const setSessionCount = (n: number) => {
    if (!Number.isFinite(n) || n < 1 || n > 12) return;
    const next = data.sessions.slice(0, n);
    while (next.length < n) next.push(nextSession(next[next.length - 1]));
    setData({ ...data, sessions: next });
  };
  const toggleManual = (on: boolean) => {
    if (!on) return setData({ ...data, sessions: [] });
    // Mulai dari giliran yang sekarang bila ada, selain itu 3 sesi berurutan
    const times = data.breakWindowStart && data.breakWindowEnd ? slotTimes(data.breakWindowStart, data.breakWindowEnd, Number(data.breakLimitMins)) : [];
    const seeded = times.map((t) => ({ start: t.slice(0, 5), end: t.slice(-5), capacity: '1' }));
    if (seeded.length) return setData({ ...data, sessions: seeded });
    const three: SessionInput[] = [];
    for (let i = 0; i < 3; i++) three.push(nextSession(three[i - 1]));
    setData({ ...data, sessions: three });
  };
  // Pasang dan cabut tablet hanya untuk HR dan Super Admin (sama dengan backend devices.controller.ts)
  const canManageDevices = STATUS_CHANGERS.includes(getSessionUser()?.role ?? '');
  const set = (key: keyof OutletForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setData({ ...data, [key]: e.target.value });

  // Kepala Cabang dipilih dari Store Manager aktif di cabang ini (hanya saat mengubah)
  useEffect(() => {
    if (!initial.id) return;
    apiFetch<ManagerOption[]>(`/employees?outletId=${initial.id}`)
      .then((list) => setManagers(list.filter((e) => e.user.role === 'STORE_MANAGER' && e.user.isActive)))
      .catch(() => setManagers([]));
  }, [initial.id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave(data);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  const field = 'input';
  const time = 'input px-2 py-1.5 tabular-nums';
  const section = 'space-y-3 border-t border-slate-100 pt-4';
  const heading = 'text-sm font-semibold text-slate-900';

  return (
    <Dialog wide title={!isEdit ? 'Tambah cabang' : only ? `${only.length > 1 && only[0] === 'kepala' ? 'Lengkapi data' : `Ubah ${SECTION_TITLE[only[0]]}`} · ${titleCase(initial.name)}` : `Ubah cabang · ${titleCase(initial.name)}`} onClose={onCancel}>
        <form onSubmit={submit} className="space-y-4">
          {show('info') && (
          <div className="space-y-3">
            <p className={heading}>Cabang</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-medium text-slate-700">Nama cabang</span>
                <input required maxLength={100} value={data.name} onChange={set('name')} className={field} />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-medium text-slate-700">Tipe cabang</span>
                <select value={data.kind} onChange={set('kind')} className={field}>
                  <option value="RESTO">Resto: kru absen di tablet (HP bila diizinkan), aturan resto</option>
                  <option value="KANTOR">Kantor: staf absen lewat HP, jam per orang, gaji diisi manual</option>
                </select>
                {isOffice && (
                  <span className="block text-xs text-slate-500">
                    Staf kantor absen lewat HP dengan selfie, tanpa cek lokasi. Libur setiap Minggu dan tanggal merah keagamaan;
                    tidak ada denda telat, istirahat, atau tunjangan full hadir. Jam masuk/pulang diatur di data masing-masing karyawan.
                  </span>
                )}
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Merek usaha</span>
                <input list="outlet-brands" maxLength={60} value={data.brand} onChange={set('brand')} className={field} />
                <datalist id="outlet-brands">
                  {BRANDS.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Kode</span>
                <input
                  required
                  value={data.code}
                  onChange={set('code')}
                  disabled={isEdit}
                  pattern="[A-Za-z0-9\-]{2,30}"
                  title="2-30 karakter: huruf, angka atau tanda hubung"
                  placeholder="APS-TEBING-01"
                  className={`${field} font-mono uppercase`}
                />
              </label>
            </div>
          </div>

          )}

          {show('lokasi') && (
          <div className={only ? 'space-y-3' : section}>
            <p className={heading}>Lokasi</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Kota / wilayah</span>
                <input maxLength={60} value={data.city} onChange={set('city')} className={field} />
              </label>
              <PrayerCityField value={data.prayerCityId} onChange={(prayerCityId) => setData({ ...data, prayerCityId })} />
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-medium text-slate-700">Alamat</span>
                <textarea required maxLength={300} rows={2} value={data.address} onChange={set('address')} className={field} />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Latitude</span>
                <input required type="number" step="any" min={-90} max={90} value={data.latitude} onChange={set('latitude')} placeholder="3.32850" className={field} />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Longitude</span>
                <input required type="number" step="any" min={-180} max={180} value={data.longitude} onChange={set('longitude')} placeholder="99.16250" className={field} />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Radius absen (meter)</span>
                <input required type="number" min={10} max={1000} step={1} value={data.geofenceRadius} onChange={set('geofenceRadius')} className={field} />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">BSSID Wi-Fi (opsional)</span>
                <input
                  value={data.wifiBssid}
                  onChange={set('wifiBssid')}
                  pattern="([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}"
                  title="Format AA:BB:CC:DD:EE:FF"
                  placeholder="AA:BB:CC:DD:EE:FF"
                  className={`${field} font-mono`}
                />
              </label>
            </div>
            <p className="text-xs text-slate-500">Koordinat: di Google Maps klik kanan titik lokasi cabang, lalu klik angkanya untuk menyalin.</p>
          </div>

          )}

          {show('kepala') && (
          <div className={only ? 'space-y-3' : section}>
            <p className={heading}>Kepala cabang</p>
            {isEdit ? (
              <label className="block space-y-1">
                <span className="sr-only">Kepala cabang</span>
                <select value={data.managerId} onChange={set('managerId')} className={field}>
                  <option value="">Belum dipilih</option>
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>{m.fullName}</option>
                  ))}
                </select>
                {managers.length === 0 && (
                  <span className="text-xs text-slate-500">Belum ada karyawan cabang ini dengan peran Kepala Cabang (Store Manager).</span>
                )}
              </label>
            ) : (
              <p className="text-slate-600">Dipilih setelah karyawan cabang ini didaftarkan dengan peran Kepala Cabang.</p>
            )}
          </div>

          )}

          {!isOffice && (<>
          {show('jam') && (
          <div className={only ? 'space-y-3' : section}>
            <p className={heading}>Jam kerja kru dan jam buka tamu</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-xs text-slate-500">
                    <th scope="col" className="pb-1 pr-2 font-medium">Hari</th>
                    <th scope="col" className="pb-1 pr-2 font-medium">Kerja mulai</th>
                    <th scope="col" className="pb-1 pr-2 font-medium">Kerja selesai</th>
                    <th scope="col" className="pb-1 pr-2 font-medium">Buka tamu</th>
                    <th scope="col" className="pb-1 font-medium">Tutup</th>
                  </tr>
                </thead>
                <tbody>
                  {DAYS.map((d) => (
                    <tr key={d.key}>
                      <th scope="row" className="whitespace-nowrap py-1 pr-2 text-left font-medium text-slate-700">{d.label}</th>
                      {(['WorkStart', 'WorkEnd', 'Open', 'Close'] as const).map((suffix) => {
                        const key = `${d.key}${suffix}` as Exclude<keyof OutletForm, "sessions" | "id">;
                        const required = suffix.startsWith('Work');
                        return (
                          <td key={suffix} className="py-1 pr-2">
                            <input
                              type="time"
                              required={required}
                              aria-label={`${d.label} ${suffix === 'WorkStart' ? 'kerja mulai' : suffix === 'WorkEnd' ? 'kerja selesai' : suffix === 'Open' ? 'buka tamu' : 'tutup'}`}
                              value={data[key] ?? ''}
                              onChange={set(key)}
                              className={time}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">Jam kerja dipakai menghitung terlambat. Jam buka tamu hanya informasi dan boleh dikosongkan.</p>
          </div>

          )}

          {show('istirahat') && (
          <div className={only ? 'space-y-3' : section}>
            <p className={heading}>Istirahat</p>
            <fieldset className="space-y-2">
              <legend className="font-medium text-slate-700">Cara mengatur istirahat</legend>
              {([
                ['free', 'Bebas', 'Tanpa giliran, kru istirahat kapan saja.'],
                ['auto', 'Otomatis', 'Sistem membagi kru yang masuk ke giliran setiap hari.'],
                ['manual', 'Manual', 'Kepala Cabang (web) atau tablet cabang mengatur jam mulai–selesai tiap kru setiap hari. Sistem mengawal durasinya: bila beda, muncul peringatan dan HR / Supervisor diberi tahu.'],
              ] as const).map(([value, label, hint]) => (
                <label key={value} className="flex items-start gap-2">
                  <input type="radio" name="breakMode" checked={mode === value} onChange={() => setMode(value)} className="mt-1" />
                  <span>
                    <span className="font-medium text-slate-700">{label}</span>
                    <span className="block text-xs text-slate-500">{hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Durasi istirahat (menit)</span>
                <input
                  required
                  type="number"
                  min={0}
                  max={240}
                  value={data.breakLimitMins}
                  onChange={(e) => setData({ ...data, breakLimitMins: e.target.value, breakWindowEnd: windowEnd(data.breakWindowStart, e.target.value, slotCount) })}
                  className={field}
                />
              </label>
              {mode === 'auto' && !ownSessions && (<>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Istirahat boleh mulai</span>
                <input
                  type="time"
                  value={data.breakWindowStart}
                  onChange={(e) => setData({ ...data, breakWindowStart: e.target.value, breakWindowEnd: windowEnd(e.target.value, data.breakLimitMins, slotCount || '1') })}
                  className={time}
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Jumlah giliran</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={slotCount}
                  onChange={(e) => setData({ ...data, breakWindowEnd: windowEnd(data.breakWindowStart, data.breakLimitMins, e.target.value) })}
                  className={field}
                />
              </label>
              </>)}
              {mode === 'auto' && ownSessions && (
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Jumlah sesi</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={data.sessions.length}
                    onChange={(e) => setSessionCount(Number(e.target.value))}
                    className={field}
                  />
                </label>
              )}
            </div>
            {mode === 'auto' && (<>
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={ownSessions} onChange={(e) => toggleManual(e.target.checked)} className="mt-1" />
              <span>
                <span className="font-medium text-slate-700">Atur sesi sendiri (jam dan jumlah orang)</span>
                <span className="block text-xs text-slate-500">Tentukan sendiri jam mulai–selesai dan jumlah orang di setiap sesi.</span>
              </span>
            </label>
            {ownSessions && (
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-left">
                  <thead className="table-head">
                    <tr>
                      <th scope="col" className="px-3 py-2">Sesi</th>
                      <th scope="col" className="px-3 py-2">Dari jam</th>
                      <th scope="col" className="px-3 py-2">Sampai jam</th>
                      <th scope="col" className="px-3 py-2">Jumlah orang</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.sessions.map((x, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2 font-medium text-slate-700">Sesi {i + 1}</td>
                        <td className="px-3 py-1.5">
                          <input type="time" required aria-label={`Sesi ${i + 1} dari jam`} value={x.start} onChange={(e) => setSession(i, { start: e.target.value })} className={time} />
                        </td>
                        <td className="px-3 py-1.5">
                          <input type="time" required aria-label={`Sesi ${i + 1} sampai jam`} value={x.end} onChange={(e) => setSession(i, { end: e.target.value })} className={time} />
                        </td>
                        <td className="px-3 py-1.5">
                          <input
                            type="number"
                            required
                            min={1}
                            max={100}
                            aria-label={`Sesi ${i + 1} jumlah orang`}
                            value={x.capacity}
                            onChange={(e) => setSession(i, { capacity: e.target.value })}
                            className={`${field} w-24`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="px-3 py-2 text-xs text-slate-500">
                  Kru yang masuk dibagi rata ke sesi tanpa melewati jumlah orangnya; bila kru lebih banyak dari total, kelebihannya masuk ke sesi
                  tersepi. Batas kembali tetap = jam mulai istirahat + durasi istirahat.
                </p>
              </div>
            )}
            </>)}
            <label className="block space-y-1 sm:w-1/3">
              <span className="font-medium text-slate-700">Toleransi mulai istirahat (menit)</span>
              <input
                required
                type="number"
                min={1}
                max={120}
                value={data.breakAutoStartMins}
                onChange={(e) => setData({ ...data, breakAutoStartMins: e.target.value })}
                className={field}
              />
            </label>
            <p className="text-xs text-slate-500">
              Kru yang belum menekan Istirahat sampai {data.breakAutoStartMins || '–'} menit setelah gilirannya dimulai, istirahatnya dimulai otomatis.
              Batas kembali = jam mulai istirahat + durasi; menekan &quot;Kembali dari istirahat&quot; tetap wajib.
            </p>
            {mode === 'auto' && !ownSessions && <p className="text-xs text-slate-500">
              {data.breakWindowStart && data.breakWindowEnd
                ? `${slotCount} giliran × ${data.breakLimitMins} menit: istirahat ${data.breakWindowStart}–${data.breakWindowEnd}. Kru yang masuk dibagi rata ke setiap giliran.`
                : 'Kosongkan jam mulai atau jumlah giliran bila kru bebas istirahat kapan saja.'}
            </p>}
            <label className="block max-w-xs">
              <span className="font-medium text-slate-700">Batas telat berat</span>
              <input
                type="time"
                required
                value={data.severeLateAfter}
                onChange={(e) => setData({ ...data, severeLateAfter: e.target.value })}
                className="input mt-1"
              />
              <span className="mt-1 block text-xs text-slate-500">
                Kru yang telat dan baru masuk pada/lewat jam ini tidak dapat istirahat, kena denda telat, dan masuk daftar Perlu teguran.
              </span>
            </label>
            {mode !== 'auto' ? null : isEdit && initial.id ? (
              <BreakSimulation outletId={initial.id} settings={{ ...data, ...sessionsBody(data.sessions) }} />
            ) : (
              <p className="text-xs text-slate-500">Simulasi giliran tersedia setelah cabang disimpan dan jadwal kru dibuat.</p>
            )}
          </div>

          )}

          {show('absen') && (<>
          <div className={section}>
            <p className={heading}>Tablet absen</p>
            <p className="text-xs text-slate-500">Pasangkan tablet setelah cabang disimpan.</p>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={data.phoneAttendance === 'true'}
                onChange={(e) => setData({ ...data, phoneAttendance: String(e.target.checked) })}
                className="mt-1"
              />
              <span>
                <span className="font-medium text-slate-700">Kru boleh absen juga lewat HP</span>
                <span className="block text-xs text-slate-500">
                  Masuk, istirahat dan pulang bisa dari aplikasi HP kru dengan selfie (lokasi tidak dicek). Hitungan telat dan istirahat sama
                  dengan tablet. Bila mati, kru hanya bisa absen lewat tablet.
                </span>
              </span>
            </label>
          </div>

          {isEdit && canManageDevices && initial.id && <OutletDevicesPanel outletId={initial.id} canManage />}
          </>)}
          </>)}

          {show('gaji') && (
          <div className={only ? 'space-y-3' : section}>
            <p className={heading}>Tutup buku & gajian</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Tanggal tutup buku</span>
                <input required type="number" min={1} max={31} value={data.payrollCutoffDay} onChange={set('payrollCutoffDay')} className={field} />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Tanggal gajian</span>
                <input required type="number" min={1} max={31} value={data.paydayDay} onChange={set('paydayDay')} className={field} />
              </label>
            </div>
            <p className="text-xs text-slate-500">Isi 31 untuk akhir bulan.</p>
          </div>
          )}

          {error && (
            <p role="alert" className="alert-error">{error}</p>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={onCancel} className="btn btn-ghost px-4">
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn btn-primary px-4"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Simpan
            </button>
          </div>
        </form>
    </Dialog>
  );
}
