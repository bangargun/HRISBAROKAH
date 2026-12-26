'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, Pencil } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { ROLE_LABEL } from '@/lib/navigation';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';

type Role = 'SUPER_ADMIN' | 'OWNER' | 'AREA_MANAGER' | 'ASST_SPV_PRODUCTION' | 'ASST_SPV_SERVICE' | 'STORE_MANAGER' | 'HR_ADMIN' | 'FINANCE_ADMIN' | 'EMPLOYEE';
type Rule = { kind: 'TABLET' } | { kind: 'PUBLIC' } | { kind: 'LOGGED_IN' } | { kind: 'ROLES'; roles: Role[] };
interface Action { method: string; path: string; write: boolean; rule: Rule }
interface Override { role: Role; module: string; write: boolean; allowed: boolean }
interface Matrix { roles: Role[]; modules: { key: string; actions: Action[] }[]; overrides: Override[]; locked: string[] }
interface RoleHolders { role: Role; users: { id: string; username: string; employeeId: string | null; outletScope: string[]; fullName: string | null; outletName: string | null; positionTitle: string | null }[] }

/** Kolom matriks: peran web admin, kru (aplikasi HP) dan tablet cabang. */
const COLUMNS: { key: Role | 'TABLET'; label: string }[] = [
  { key: 'SUPER_ADMIN', label: 'Super Admin' },
  { key: 'OWNER', label: 'Owner' },
  { key: 'HR_ADMIN', label: 'HR' },
  { key: 'FINANCE_ADMIN', label: 'Keuangan' },
  { key: 'AREA_MANAGER', label: 'Supervisor' },
  { key: 'ASST_SPV_PRODUCTION', label: 'Asisten SPV Produksi' },
  { key: 'ASST_SPV_SERVICE', label: 'Asisten SPV Pelayanan' },
  { key: 'STORE_MANAGER', label: 'Kepala Cabang' },
  { key: 'EMPLOYEE', label: 'Kru (HP)' },
  { key: 'TABLET', label: 'Tablet cabang' },
];

/** Nama fitur untuk tiap grup endpoint server. Grup baru tampil dengan path aslinya. */
const MODULE_LABEL: Record<string, string> = {
  access: 'Hak akses',
  attendance: 'Absen & presensi',
  coaching: 'Pendampingan',
  'attendance-corrections': 'Koreksi absen',
  'attendance-review': 'Tinjauan absen tablet',
  'break-roster': 'Giliran istirahat',
  'break-recap': 'Rekap istirahat',
  'break-swaps': 'Tukar giliran istirahat',
  auth: 'Akun & login',
  'daily-reports': 'Laporan harian cabang',
  departments: 'Departemen & jabatan',
  'employee-exits': 'Karyawan keluar',
  employees: 'Data karyawan',
  'employees/:employeeId/documents': 'Dokumen karyawan',
  face: 'Wajah terdaftar',
  holidays: 'Hari libur',
  inspections: 'Sidak SPV',
  kiosk: 'Tablet absen',
  kpi: 'KPI kru',
  'crew-kpi-settings': 'Bobot KPI kru dan masa percobaan',
  tasks: 'Tugas berfoto (memberi dan menilai)',
  'my-tasks': 'Tugas saya (aplikasi HP)',
  worship: "Al-Qur'an & shalat kru",
  'my-worship': "Al-Qur'an & shalat saya (aplikasi HP)",
  'office-kpi': 'KPI admin kantor',
  'kpi-scorecards': 'KPI 2027 (scorecard)',
  'outlet-sales': 'Penjualan outlet (MRIS)',
  'legal-docs': 'Surat & kontrak',
  me: 'PIN absen (akun sendiri)',
  outlets: 'Cabang',
  'outlets/:id/devices': 'Perangkat tablet',
  payroll: 'Penggajian',
  'payroll/my': 'Slip gaji sendiri',
  requests: 'Pengajuan kru',
  sanctions: 'Surat peringatan',
  schedules: 'Jadwal shift',
  survey360: 'Survei 360°',
  training: 'Pelatihan (admin)',
  'training/my': 'Pelatihan saya (aplikasi HP)',
  'me/profile': 'Data diri & rekening (aplikasi HP)',
  'bank-changes': 'Persetujuan perubahan rekening',
  registration: 'Formulir data karyawan (link publik)',
  registrations: 'Pemeriksaan formulir data karyawan',
  sop: 'Pustaka SOP (PDF) dan tanda sudah dibaca',
  'kiosk-monitor': 'Pantau tablet absen',
  'live-attendance': 'Live Presensi',
  'prayer-times': 'Jadwal sholat (aplikasi HP)',
  quran: "Al-Qur'an (aplikasi HP)",
  knowledge: 'Knowledge (artikel untuk kru)',
  inbox: 'Kotak masuk (aplikasi HP)',
  announcements: 'Pengumuman dan teks berjalan',
  health: 'Cek kesehatan server (pemantauan)',
  telegram: 'Webhook bot Telegram',
  'me/push': 'Pemberitahuan di HP (akun sendiri)',
  'me/telegram': 'Hubungkan Telegram (akun sendiri)',
  notifications: 'Kirim ringkasan pagi',
};

const METHOD_LABEL: Record<string, string> = { GET: 'Lihat', POST: 'Tambah/aksi', PUT: 'Ubah', PATCH: 'Ubah', DELETE: 'Hapus' };

/** Pengaturan Super Admin untuk satu peran, fitur dan jenis aksi; undefined = aturan bawaan. */
type Lookup = (role: Role, module: string, write: boolean) => boolean | undefined;

function allows(a: Action, col: Role | 'TABLET', module: string, ov: Lookup): boolean {
  const rule = a.rule;
  if (rule.kind === 'TABLET') return col === 'TABLET';
  if (col === 'TABLET') return false;
  if (rule.kind === 'PUBLIC' || rule.kind === 'LOGGED_IN') return true;
  if (col === 'SUPER_ADMIN') return true;
  return ov(col, module, a.write) ?? rule.roles.includes(col);
}

/** Ringkasan per fitur. Aksi tanpa login (login, pasangkan tablet) tidak menandakan hak suatu peran. */
function cellText(actions: Action[], col: Role | 'TABLET', module: string, ov: Lookup): string {
  const counted = actions.filter((a) => a.rule.kind !== 'PUBLIC');
  const read = counted.some((a) => !a.write && allows(a, col, module, ov));
  const write = counted.some((a) => a.write && allows(a, col, module, ov));
  if (read && write) return 'Lihat & ubah';
  if (read) return 'Lihat';
  if (write) return 'Ubah';
  return '–';
}

/** Peran yang bisa diatur aksesnya oleh Super Admin (bukan Super Admin, Kru, atau Tablet). */
const EDITABLE_ROLES: Role[] = ['HR_ADMIN', 'FINANCE_ADMIN', 'AREA_MANAGER', 'ASST_SPV_PRODUCTION', 'ASST_SPV_SERVICE', 'STORE_MANAGER'];
const ADMIN_ROLES: Role[] = ['SUPER_ADMIN', 'OWNER', 'HR_ADMIN', 'FINANCE_ADMIN'];
/** Peran yang bisa dibatasi ke beberapa cabang (Kepala Cabang selalu cabangnya sendiri). */
const SCOPABLE = (r: Role) => r !== 'SUPER_ADMIN' && r !== 'STORE_MANAGER' && r !== 'EMPLOYEE';
const roleName = (r: Role) => ROLE_LABEL[r] ?? (r === 'EMPLOYEE' ? 'Kru' : r);

/** Hak akses yang berlaku: aturan bawaan server, ditambah pengaturan Super Admin per peran. */
export default function AccessRightsModule({ tab }: { tab: 'matrix-roles' | 'user-assignment' }) {
  const [matrix, setMatrix] = useState<Matrix | null>(null);
  const [holders, setHolders] = useState<RoleHolders[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<Role | null>(null);
  const [editUser, setEditUser] = useState<{ employeeId: string; name: string; role: Role; outletScope: string[] } | null>(null);
  const me = typeof window === 'undefined' ? null : getSessionUser();
  const isSuper = me?.role === 'SUPER_ADMIN';

  const load = () => {
    setError(null);
    const req =
      tab === 'matrix-roles'
        ? apiFetch<Matrix>('/access/matrix').then(setMatrix)
        : apiFetch<RoleHolders[]>('/access/role-holders').then(setHolders);
    req.catch((e) => setError((e as Error).message));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [tab]);

  const ov: Lookup = useMemo(() => {
    const map = new Map((matrix?.overrides ?? []).map((o) => [`${o.role}|${o.module}|${o.write}`, o.allowed]));
    const locked = new Set(matrix?.locked ?? []);
    return (role, module, write) => (locked.has(module) ? undefined : map.get(`${role}|${module}|${write}`));
  }, [matrix]);

  const modules = useMemo(
    () =>
      (matrix?.modules ?? [])
        .map((m) => ({ ...m, label: MODULE_LABEL[m.key] ?? `/${m.key}` }))
        .sort((a, b) => a.label.localeCompare(b.label, 'id')),
    [matrix],
  );

  if (error) return <p role="alert" className="alert-error">{error}</p>;

  if (tab === 'user-assignment') {
    if (!holders) return <Loading />;
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Akun aktif per peran. Tekan <span className="font-medium text-slate-900">Ubah peran</span> di samping nama untuk memindahkan akun ke peran lain.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {holders.map((h) => (
            <section key={h.role} className="card p-4" aria-labelledby={`role-${h.role}`}>
              <h3 id={`role-${h.role}`} className="flex items-baseline justify-between text-sm font-semibold text-slate-900">
                {roleName(h.role)}
                <span className="text-xs font-normal text-slate-500">{h.users.length} akun</span>
              </h3>
              {h.users.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">Belum ada akun dengan peran ini.</p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {h.users.slice(0, 50).map((u) => (
                    <li key={u.id} className="flex flex-wrap items-center justify-between gap-x-3 py-1.5">
                      <span className="text-slate-900">{u.fullName ?? u.username}</span>
                      <span className="flex items-center gap-2 text-xs text-slate-500">
                        {[u.positionTitle, u.outletName].filter(Boolean).join(' · ') || u.username}
                        {u.outletScope.length > 0 && SCOPABLE(h.role) && (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">{u.outletScope.length} cabang</span>
                        )}
                        {u.employeeId && u.id !== me?.id && (isSuper || !ADMIN_ROLES.includes(h.role)) && (
                          <button
                            type="button"
                            onClick={() => setEditUser({ employeeId: u.employeeId!, name: u.fullName ?? u.username, role: h.role, outletScope: u.outletScope })}
                            className="btn btn-ghost px-2 py-1 text-xs"
                          >
                            {isSuper ? 'Ubah peran & cabang' : 'Ubah peran'}
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                  {h.users.length > 50 && (
                    <li className="py-1.5 text-xs text-slate-500">dan {h.users.length - 50} akun lain, lihat Data Karyawan.</li>
                  )}
                </ul>
              )}
            </section>
          ))}
        </div>
        {editUser && (
          <ChangeRoleDialog user={editUser} isSuper={isSuper} onClose={() => setEditUser(null)} onSaved={() => { setEditUser(null); load(); }} />
        )}
      </div>
    );
  }

  if (!matrix) return <Loading />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Hak akses yang berlaku saat ini. Buka sebuah baris untuk melihat aksi satu per satu.
        {isSuper ? ' Tekan Atur akses di bawah nama peran untuk mengubah fitur yang boleh dilihat atau diubah peran itu.' : ' Hanya Super Admin yang bisa mengubah hak akses.'}
      </p>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="table-head">
            <tr>
              <th scope="col" className="p-3 text-left">Fitur</th>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col" className="p-3 text-left align-top">
                  {c.label}
                  {isSuper && EDITABLE_ROLES.includes(c.key as Role) && (
                    <button
                      type="button"
                      onClick={() => setEditRole(c.key as Role)}
                      className="mt-1 flex items-center gap-1 text-xs font-normal text-ink-700 underline-offset-2 hover:underline"
                    >
                      <Pencil className="h-3 w-3" aria-hidden /> Atur akses
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {modules.map((m) => {
              const isOpen = open === m.key;
              return (
                <React.Fragment key={m.key}>
                  <tr className="align-top">
                    <th scope="row" className="p-3 text-left font-medium text-slate-900">
                      <button
                        type="button"
                        onClick={() => setOpen(isOpen ? null : m.key)}
                        aria-expanded={isOpen}
                        className="flex items-center gap-1.5 text-left hover:text-ink"
                      >
                        {isOpen ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />}
                        {m.label}
                      </button>
                    </th>
                    {COLUMNS.map((c) => {
                      const text = cellText(m.actions, c.key, m.key, ov);
                      return (
                        <td key={c.key} className={`p-3 ${text === '–' ? 'text-slate-500' : 'text-slate-800'}`}>{text}</td>
                      );
                    })}
                  </tr>
                  {isOpen &&
                    m.actions.map((a) => (
                      <tr key={`${a.method} ${a.path}`} className="bg-slate-50 text-xs">
                        <td className="py-1.5 pl-9 pr-3 text-slate-600">
                          {METHOD_LABEL[a.method] ?? a.method} <span className="font-mono text-slate-500">{a.path}</span>
                        </td>
                        {a.rule.kind === 'PUBLIC' ? (
                          <td colSpan={COLUMNS.length} className="px-3 py-1.5 text-slate-500">Terbuka tanpa login</td>
                        ) : (
                          COLUMNS.map((c) => (
                            <td key={c.key} className="px-3 py-1.5">
                              {allows(a, c.key, m.key, ov) ? <span className="text-emerald-700">Ya</span> : <span className="text-slate-500">–</span>}
                            </td>
                          ))
                        )}
                      </tr>
                    ))}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <section className="card space-y-2 p-4 text-sm text-slate-700" aria-labelledby="access-notes">
        <h3 id="access-notes" className="font-semibold text-slate-900">Aturan tambahan yang tidak terlihat di tabel</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>Super Admin selalu punya semua akses, dan fitur Hak akses tidak bisa diatur, agar tidak ada yang terkunci atau menaikkan haknya sendiri.</li>
          <li>Kepala Cabang hanya melihat dan mengubah data cabangnya sendiri, walau aksesnya ditambah.</li>
          <li>Akun admin bisa dibatasi ke beberapa cabang lewat Penugasan Peran; akun itu hanya melihat data cabang yang diizinkan.</li>
          <li>Hanya Super Admin yang boleh mengubah, menonaktifkan, atau mereset password akun admin lain.</li>
          <li>Kru hanya melihat data miliknya sendiri: absen, slip gaji, pengajuan dan survei.</li>
          <li>Absen dari HP ditutup: absen masuk, istirahat dan pulang hanya lewat tablet cabang.</li>
          <li>Tablet cabang hanya bisa dipakai di cabang tempat ia dipasangkan, dan berhenti bekerja begitu dicabut.</li>
        </ul>
      </section>
      {editRole && (
        <RoleAccessDialog
          role={editRole}
          modules={modules}
          matrix={matrix}
          ov={ov}
          onClose={() => setEditRole(null)}
          onSaved={(m) => { setMatrix(m); setEditRole(null); }}
        />
      )}
    </div>
  );
}

/** Super Admin mencentang fitur yang boleh dilihat (Lihat) dan diubah (Ubah) satu peran. */
function RoleAccessDialog({ role, modules, matrix, ov, onClose, onSaved }: {
  role: Role;
  modules: { key: string; label: string; actions: Action[] }[];
  matrix: Matrix;
  ov: Lookup;
  onClose: () => void;
  onSaved: (m: Matrix) => void;
}) {
  // Hanya fitur yang memakai aturan peran; aksi terbuka untuk semua akun login tidak bisa dicabut di sini
  const rows = modules
    .filter((m) => !matrix.locked.includes(m.key))
    .map((m) => {
      const byRole = (write: boolean) => m.actions.filter((a) => a.write === write && a.rule.kind === 'ROLES');
      const kind = (write: boolean) => {
        const acts = byRole(write);
        if (!acts.length) return null;
        const def = acts.some((a) => a.rule.kind === 'ROLES' && a.rule.roles.includes(role));
        return { def, now: ov(role, m.key, write) ?? def };
      };
      return { key: m.key, label: m.label, read: kind(false), write: kind(true) };
    })
    .filter((r) => r.read || r.write);
  const [value, setValue] = useState(() => new Map(rows.flatMap((r) => [[`${r.key}|false`, r.read?.now], [`${r.key}|true`, r.write?.now]])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async (reset: boolean) => {
    setBusy(true);
    setErr(null);
    const items = reset
      ? []
      : rows.flatMap((r) =>
          ([[false, r.read], [true, r.write]] as const)
            .filter(([w, k]) => k && value.get(`${r.key}|${w}`) !== k.def)
            .map(([w]) => ({ module: r.key, write: w, allowed: !!value.get(`${r.key}|${w}`) })),
        );
    try {
      onSaved(await apiFetch<Matrix>(`/access/roles/${role}`, { method: 'PUT', body: JSON.stringify({ items }) }));
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const box = (key: string, write: boolean, k: { def: boolean } | null) =>
    k ? (
      <label className="inline-flex items-center gap-1.5">
        <input
          type="checkbox"
          checked={!!value.get(`${key}|${write}`)}
          onChange={(e) => setValue(new Map(value).set(`${key}|${write}`, e.target.checked))}
          className="h-4 w-4"
        />
        <span className="sr-only">{write ? 'Ubah' : 'Lihat'}</span>
        {value.get(`${key}|${write}`) !== k.def && <span className="text-xs text-amber-700">diubah</span>}
      </label>
    ) : (
      <span className="text-slate-500">–</span>
    );

  return (
    <Dialog title={`Atur akses: ${roleName(role)}`} onClose={() => !busy && onClose()} wide>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Centang fitur yang boleh dibuka peran ini. <b>Ubah</b> mencakup semua aksi tambah, ubah dan hapus di fitur itu.
          Perubahan langsung berlaku untuk semua akun dengan peran ini.
        </p>
        <div className="max-h-[55vh] overflow-y-auto rounded border border-slate-100">
          <table className="w-full text-sm">
            <thead className="table-head sticky top-0">
              <tr>
                <th scope="col" className="p-2 text-left">Fitur</th>
                <th scope="col" className="p-2 text-left">Lihat</th>
                <th scope="col" className="p-2 text-left">Ubah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.key}>
                  <th scope="row" className="p-2 text-left font-normal text-slate-800">{r.label}</th>
                  <td className="p-2">{box(r.key, false, r.read)}</td>
                  <td className="p-2">{box(r.key, true, r.write)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {err && <p role="alert" className="alert-error">{err}</p>}
        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-3">
          <button type="button" disabled={busy} onClick={() => save(true)} className="btn btn-ghost">Kembalikan bawaan</button>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={onClose} className="btn btn-ghost">Batal</button>
            <button type="button" disabled={busy} onClick={() => save(false)} className="btn btn-primary">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/** Pindahkan satu akun ke peran lain. Peran admin hanya bisa diberikan atau dicabut Super Admin. */
function ChangeRoleDialog({ user, isSuper, onClose, onSaved }: {
  user: { employeeId: string; name: string; role: Role; outletScope: string[] };
  isSuper: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const options = (['SUPER_ADMIN', ...EDITABLE_ROLES, 'EMPLOYEE'] as Role[]).filter((r) => isSuper || !ADMIN_ROLES.includes(r));
  const [role, setRole] = useState<Role>(user.role);
  const [allOutlets, setAllOutlets] = useState(user.outletScope.length === 0);
  const [scope, setScope] = useState<string[]>(user.outletScope);
  const [outlets, setOutlets] = useState<{ id: string; name: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const showScope = isSuper && SCOPABLE(role);
  useEffect(() => {
    if (isSuper) apiFetch<{ id: string; name: string }[]>('/outlets').then(setOutlets).catch(() => setOutlets([]));
  }, [isSuper]);
  const newScope = showScope && !allOutlets ? scope : [];
  const scopeChanged = isSuper && [...newScope].sort().join() !== [...user.outletScope].sort().join();
  const save = async () => {
    if (showScope && !allOutlets && scope.length === 0) {
      setErr('Pilih minimal satu cabang, atau pilih Semua cabang');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      if (role !== user.role) {
        await apiFetch(`/employees/${user.employeeId}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
      }
      if (scopeChanged) {
        await apiFetch(`/employees/${user.employeeId}/outlet-scope`, { method: 'PUT', body: JSON.stringify({ outletIds: newScope }) });
      }
      onSaved();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog title={`${isSuper ? 'Ubah peran & cabang' : 'Ubah peran'}: ${user.name}`} onClose={() => !busy && onClose()}>
      <div className="space-y-4">
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Peran</span>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="input">
            {options.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
          </select>
        </label>
        {role === 'EMPLOYEE' && user.role !== 'EMPLOYEE' && (
          <p className="text-sm text-slate-600">Akun ini tidak bisa lagi membuka web admin; ia memakai aplikasi HP kru.</p>
        )}
        {showScope && (
          <fieldset className="space-y-2 text-sm">
            <legend className="mb-1 font-medium text-slate-700">Cabang yang boleh diakses</legend>
            <label className="flex items-center gap-2">
              <input type="radio" checked={allOutlets} onChange={() => setAllOutlets(true)} /> Semua cabang
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" checked={!allOutlets} onChange={() => setAllOutlets(false)} /> Hanya cabang tertentu
            </label>
            {!allOutlets && (
              <div className="max-h-56 space-y-1 overflow-y-auto rounded border border-slate-100 p-2">
                {outlets === null ? (
                  <p className="text-slate-500">Memuat cabang…</p>
                ) : (
                  outlets.map((o) => (
                    <label key={o.id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={scope.includes(o.id)}
                        onChange={(e) => setScope(e.target.checked ? [...scope, o.id] : scope.filter((x) => x !== o.id))}
                      />
                      {o.name}
                    </label>
                  ))
                )}
              </div>
            )}
            <p className="text-xs text-slate-500">Akun ini hanya melihat dan mengurus data karyawan, absen, gaji dan lainnya dari cabang yang dicentang.</p>
          </fieldset>
        )}
        {err && <p role="alert" className="alert-error">{err}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" disabled={busy} onClick={onClose} className="btn btn-ghost">Batal</button>
          <button type="button" disabled={busy || (role === user.role && !scopeChanged)} onClick={save} className="btn btn-primary">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Simpan
          </button>
        </div>
      </div>
    </Dialog>
  );
}

function Loading() {
  return (
    <p className="flex items-center gap-2 py-6 text-sm text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat…
    </p>
  );
}
