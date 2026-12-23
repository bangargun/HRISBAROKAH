'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, ChevronDown, Loader2, LogOut, Pencil, Printer, RotateCcw, Search, UserPlus, X } from 'lucide-react';
import { apiBlob, apiFetch } from '@/lib/api';
import { getSessionUser } from '@/lib/auth';
import Dialog from '@/components/Dialog';
import { PeekCard, usePeek } from '@/components/Peek';
import EmployeeDialog, { EmployeeRecord } from '@/components/EmployeeDialog';
import ImportEmployeesDialog from '@/components/ImportEmployeesDialog';
import EmployeeDocumentsDialog from '@/components/EmployeeDocumentsDialog';
import EmployeeTransferDialog from '@/components/EmployeeTransferDialog';
import BankChangePanel, { type BankChange } from '@/components/BankChangePanel';
import RegistrationsModule, { AcceptedDialog, ReviewDialog, type AcceptResult, type RegistrationRow } from '@/components/RegistrationsModule';
import { CreateExitDialog, EXIT_STATUS, ManageExitDialog, REASON_LABEL, TYPE_LABEL, type ExitRow } from '@/components/ExitDialogs';
import { ROLE_LABEL } from '@/lib/navigation';
import { downloadWorkbook, newWorkbook, styleHeader } from '@/lib/excel';

const STATUS_LABEL: Record<string, string> = {
  PROBATION: 'Masa percobaan',
  PERMANENT: 'Tetap',
  CONTRACT: 'Kontrak',
  DAILY_WORKER: 'Harian',
  INTERN: 'Magang',
};
/** Satu warna per status kerja: dipakai di label tabel, kepala tabel saat disaring, dan kepala profil. */
const STATUS_COLOR: Record<string, { solid: string; tag: string }> = {
  PERMANENT: { solid: 'bg-emerald-800', tag: 'bg-emerald-100 text-emerald-900' },
  CONTRACT: { solid: 'bg-blue-800', tag: 'bg-blue-100 text-blue-900' },
  PROBATION: { solid: 'bg-orange-700', tag: 'bg-orange-100 text-orange-900' },
  DAILY_WORKER: { solid: 'bg-violet-800', tag: 'bg-violet-100 text-violet-900' },
  INTERN: { solid: 'bg-pink-800', tag: 'bg-pink-100 text-pink-900' },
};
const NEUTRAL_COLOR = { solid: 'bg-slate-700', tag: 'bg-slate-200 text-slate-800' };
const colorOf = (e: EmployeeRecord) => (e.user.isActive && STATUS_COLOR[e.status]) || NEUTRAL_COLOR;
const ADMIN_ROLES = ['SUPER_ADMIN', 'HR_ADMIN', 'FINANCE_ADMIN'];
const DEFAULT_PASSWORD = '123456';

interface LoginRow {
  outlet: string;
  fullName: string;
  position: string;
  employeeNo: string;
  username: string;
}

/** Daftar login per cabang, satu halaman per cabang; disimpan sebagai PDF lewat dialog cetak. */
function printLogins(rows: LoginRow[]) {
  const w = window.open('', '_blank', 'width=900,height=800');
  if (!w) return;
  const byOutlet = new Map<string, LoginRow[]>();
  for (const r of rows) byOutlet.set(r.outlet, [...(byOutlet.get(r.outlet) ?? []), r]);
  const pages = Array.from(byOutlet.entries())
    .map(
      ([outlet, list]) => `<section><h1>Akun login HRIS · ${escapeHtml(outlet)}</h1>
<p>${list.length} karyawan · login di aplikasi kru (https://hris.barokahgroupindonesia.tech/kru/) dengan nomor induk dan password di bawah. Segera ganti password setelah login.</p>
<table><thead><tr><th>No</th><th>Nama</th><th>Jabatan</th><th>Nomor induk (login)</th><th>Username lama</th><th>Password</th></tr></thead><tbody>
${list.map((r, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(r.fullName)}</td><td>${escapeHtml(r.position)}</td><td class="m">${escapeHtml(r.employeeNo)}</td><td class="m">${escapeHtml(r.username)}</td><td class="m">${DEFAULT_PASSWORD}</td></tr>`).join('')}
</tbody></table></section>`,
    )
    .join('');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Akun login karyawan per cabang</title>
<style>@page{size:A4;margin:14mm}body{font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#15181e}
section{break-after:page}section:last-child{break-after:auto}h1{font-size:15px;margin:0 0 4px}p{margin:0 0 10px;color:#5a6779}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #cfd6de;padding:5px 6px;text-align:left}th{background:#e8ebef}.m{font-family:monospace;font-size:12px}</style></head><body>
${pages}<script>window.onload=function(){window.print()}</script></body></html>`);
  w.document.close();
}

const escapeHtml = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const roleLabel = (r: string) => (r === 'EMPLOYEE' ? 'Kru' : ROLE_LABEL[r] ?? r);

function tenure(joinDate: string) {
  const start = new Date(joinDate);
  const now = new Date();
  let months = (now.getFullYear() - start.getUTCFullYear()) * 12 + (now.getMonth() - start.getUTCMonth());
  if (now.getDate() < start.getUTCDate()) months -= 1;
  if (months < 1) return 'Kurang dari 1 bulan';
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years ? `${years} tahun` : '', rest ? `${rest} bulan` : ''].filter(Boolean).join(' ');
}

/** Bulan penuh sejak tanggal masuk sampai hari ini. */
function monthsSince(joinDate: string) {
  const start = new Date(joinDate);
  const now = new Date();
  let months = (now.getFullYear() - start.getUTCFullYear()) * 12 + (now.getMonth() - start.getUTCMonth());
  if (now.getDate() < start.getUTCDate()) months -= 1;
  return months;
}

// Masa percobaan 3 bulan (SOP-HR-007); lewat dari itu status kerja perlu ditetapkan HR
const PROBATION_MONTHS = 3;

/** Data diri yang belum diisi (dipakai gaji, tunjangan keluarga, dan kontak darurat). */
function missingData(e: EmployeeRecord) {
  return [
    !e.bankAccountNumber && 'rekening',
    !e.birthDate && 'tanggal lahir',
    !e.maritalStatus && 'status perkawinan',
    !e.address && 'alamat',
    !(e.emergencyName && e.emergencyPhone) && 'kontak darurat',
  ].filter(Boolean) as string[];
}

type Insight = 'ACTION' | 'BANK' | 'LEAVING' | 'PROBATION_DUE' | 'INCOMPLETE' | 'NEW' | 'BIRTHDAY' | 'MARRIED' | `STATUS:${string}`;

const INSIGHTS: Record<Exclude<Insight, 'ACTION' | 'BANK' | 'LEAVING' | `STATUS:${string}`>, { label: string; test: (e: EmployeeRecord) => boolean }> = {
  PROBATION_DUE: { label: `Masa percobaan lewat ${PROBATION_MONTHS} bulan`, test: (e) => e.status === 'PROBATION' && monthsSince(e.joinDate) >= PROBATION_MONTHS },
  INCOMPLETE: { label: 'Data belum lengkap', test: (e) => missingData(e).length > 0 },
  NEW: { label: 'Masuk 30 hari terakhir', test: (e) => Date.now() - new Date(e.joinDate).getTime() < 30 * 86_400_000 },
  BIRTHDAY: { label: 'Ulang tahun bulan ini', test: (e) => !!e.birthDate && new Date(e.birthDate).getUTCMonth() === new Date().getMonth() },
  MARRIED: { label: 'Menikah (tunjangan keluarga)', test: (e) => e.maritalStatus === 'Menikah' },
};
const insightTest = (i: Insight) => (i.startsWith('STATUS:') ? (e: EmployeeRecord) => e.status === i.slice(7) : INSIGHTS[i as keyof typeof INSIGHTS].test);

const longDate = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

/** Kolom yang disembunyikan di layar sempit; isinya tetap ada di profil. */
const WIDE = 'hidden whitespace-nowrap px-2 sm:table-cell xl:px-3';

/** Foto wajah karyawan (selfie formulir, kiriman kru, atau wajah terdaftar di tablet); berkas privat, hanya HR dan Super Admin. */
function EmployeePhoto({ emp }: { emp: EmployeeRecord }) {
  const [photo, setPhoto] = useState<string | 'loading' | 'none'>('loading');
  useEffect(() => {
    let url: string | null = null;
    let gone = false;
    apiBlob(`/employees/${emp.id}/photo`)
      .then((b) => {
        if (!gone) setPhoto((url = URL.createObjectURL(b)));
      })
      .catch(() => !gone && setPhoto('none'));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [emp.id, emp.photoPath]);
  const box = 'h-36 w-28 shrink-0 rounded-md sm:h-48 sm:w-36';
  if (photo === 'loading' || photo === 'none') {
    return (
      <div className={`${box} flex items-center justify-center border border-white/50 p-2 text-center text-xs`}>
        {photo === 'loading' ? 'Memuat foto…' : emp.photoRequestedAt ? 'Menunggu foto baru dari kru' : 'Belum ada foto'}
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={photo} alt={`Foto wajah ${emp.fullName}`} className={`${box} bg-white object-cover`} />;
}

function Facts({ title, rows }: { title: string; rows: [string, string | null | undefined][] }) {
  return (
    <section>
      <h3 className="border-b-2 border-ink pb-2 text-base font-semibold text-slate-900">{title}</h3>
      <dl className="divide-y divide-slate-200">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-4 py-2.5">
            <dt className="w-32 shrink-0 text-slate-600">{label}</dt>
            <dd className={`min-w-0 flex-1 break-words ${value ? 'font-medium text-slate-900' : 'text-slate-500'}`}>{value || 'Belum diisi'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Data karyawan dengan susunan layar Gaji: kartu per cabang, tabel karyawan cabang, profil saat nama disorot atau ditekan. */
export default function EmployeeListModule({
  reloadKey,
  onChanged,
  onAdd,
  onOpenReport,
  showToast,
}: {
  /** Naik setiap kali karyawan baru ditambahkan dari luar modul ini */
  reloadKey: number;
  onChanged: () => void;
  onAdd: () => void;
  onOpenReport: (nik: string) => void;
  showToast: (msg: string) => void;
}) {
  const session = getSessionUser();
  const canEdit = session?.role === 'SUPER_ADMIN' || session?.role === 'HR_ADMIN';

  const [employees, setEmployees] = useState<EmployeeRecord[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<'active' | 'inactive'>('active');
  const [keyword, setKeyword] = useState('');
  const [outletFilter, setOutletFilter] = useState('ALL');
  const [insight, setInsight] = useState<Insight | null>(null);
  const [editing, setEditing] = useState<EmployeeRecord | null>(null);
  const [confirming, setConfirming] = useState<EmployeeRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [docsFor, setDocsFor] = useState<EmployeeRecord | null>(null);
  const [transferFor, setTransferFor] = useState<EmployeeRecord | null>(null);
  // Reset login massal (Super Admin): null = tertutup, 'confirm' = konfirmasi, array = hasil untuk PDF
  const [logins, setLogins] = useState<'confirm' | LoginRow[] | null>(null);
  const [exporting, setExporting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  // Yang menyatu dengan daftar ini: formulir masuk, pengajuan rekening, dan proses keluar
  const [forms, setForms] = useState<RegistrationRow[]>([]);
  const [bankChanges, setBankChanges] = useState<BankChange[]>([]);
  const [exits, setExits] = useState<ExitRow[]>([]);
  const [sideErrors, setSideErrors] = useState<string[]>([]);
  const [reviewingForm, setReviewingForm] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<AcceptResult | null>(null);
  const [formsOpen, setFormsOpen] = useState(false);
  const [exitFor, setExitFor] = useState<EmployeeRecord | null>(null);
  const [managingExit, setManagingExit] = useState<ExitRow | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const peekApi = usePeek({ width: 640, min: 420 });
  const { peek, enter: enterName, leave: leavePeek, close: closePeek } = peekApi;

  const load = useCallback(() => {
    apiFetch<EmployeeRecord[]>('/employees')
      .then((data) => {
        setEmployees(data);
        setLoadError(null);
      })
      .catch((e) => setLoadError((e as Error).message));
    setSideErrors([]);
    const side = <T,>(path: string, label: string, set: (rows: T[]) => void) =>
      apiFetch<T[]>(path).then(set).catch((e) => setSideErrors((all) => [...all, `${label}: ${(e as Error).message}`]));
    side<ExitRow>('/employee-exits', 'Proses keluar', setExits);
    if (canEdit) {
      side<RegistrationRow>('/registrations?status=PENDING', 'Formulir masuk', setForms);
      side<BankChange>('/bank-changes?status=PENDING', 'Pengajuan rekening', setBankChanges);
    }
  }, [canEdit]);

  const refresh = () => {
    load();
    onChanged();
  };
  const bankOf = (e: EmployeeRecord) => bankChanges.find((b) => b.employee.id === e.id);
  const openExitOf = (e: EmployeeRecord) => exits.find((x) => x.employee.id === e.id && x.status === 'OPEN');

  /** Yang harus dikerjakan HR untuk satu karyawan, paling mendesak dulu. */
  const todo = (e: EmployeeRecord) =>
    [
      openExitOf(e) && 'Proses keluar',
      bankOf(e) && 'Ganti rekening',
      e.user.isActive && INSIGHTS.PROBATION_DUE.test(e) && `Percobaan lewat ${PROBATION_MONTHS} bulan`,
      e.user.isActive && INSIGHTS.INCOMPLETE.test(e) && `${missingData(e).length} data belum diisi`,
    ].filter(Boolean) as string[];

  useEffect(load, [load, reloadKey]);

  const inView = useMemo(
    () => (employees ?? []).filter((e) => (view === 'active' ? e.user.isActive : !e.user.isActive)),
    [employees, view],
  );
  const outletOptions = useMemo(
    () => Array.from(new Set(inView.map((e) => e.outlet.name))).sort(),
    [inView],
  );
  const q = keyword.trim().toLowerCase();
  // Kepala Cabang hanya punya satu cabang, jadi langsung tabel orangnya
  const outletName = outletOptions.length === 1 ? outletOptions[0] : outletOptions.includes(outletFilter) ? outletFilter : 'ALL';
  const inOutlet = inView.filter((e) => outletName === 'ALL' || e.outlet.name === outletName);
  const matches = (i: Insight, e: EmployeeRecord) => (i === 'ACTION' ? todo(e).length > 0 : i === 'BANK' ? !!bankOf(e) : i === 'LEAVING' ? !!openExitOf(e) : insightTest(i)(e));
  const visible = inOutlet.filter((e) => {
    if (insight && !matches(insight, e)) return false;
    return !q || [e.fullName, e.nik, e.position.title, e.user.username, e.employeeNo ?? ''].some((v) => v.toLowerCase().includes(q));
  });
  // Formulir dari link publik tampil di puncak daftar sampai diterima atau ditolak
  const visibleForms = view === 'active' && !insight
    ? forms.filter((r) => (outletName === 'ALL' || r.outlet.name === outletName) && (!q || [r.fullName, r.nik].some((v) => v.toLowerCase().includes(q))))
    : [];
  const inactiveCount = (employees ?? []).filter((e) => !e.user.isActive).length;

  const isSelf = (e: EmployeeRecord) => e.user.id === session?.id;
  const lockedAdmin = (e: EmployeeRecord) => session?.role !== 'SUPER_ADMIN' && ADMIN_ROLES.includes(e.user.role);

  async function setActive(emp: EmployeeRecord, isActive: boolean) {
    setBusy(true);
    setActionError(null);
    try {
      await apiFetch(`/employees/${emp.id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive }) });
      setConfirming(null);
      showToast(`${emp.fullName} ${isActive ? 'diaktifkan kembali' : 'dinonaktifkan'}.`);
      load();
      onChanged();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const selected = (employees ?? []).find((e) => e.id === selectedId);
  const peekEmp = peek && visible.find((e) => e.id === peek.id);
  // Tanpa pencarian dan saringan, semua cabang tampil sebagai rekap per cabang
  const overview = outletName === 'ALL' && !q && !insight && inView.length > 0;
  const statusCounts = (list: EmployeeRecord[]) =>
    Object.keys(STATUS_LABEL).map((k) => [k, list.filter((e) => e.status === k).length] as const);
  const insightLabel = !insight
    ? null
    : insight.startsWith('STATUS:')
      ? STATUS_LABEL[insight.slice(7)]
      : insight === 'ACTION'
        ? 'Perlu ditindak'
        : insight === 'BANK'
          ? 'Mengajukan ganti rekening'
          : insight === 'LEAVING'
            ? 'Sedang proses keluar'
            : INSIGHTS[insight as keyof typeof INSIGHTS].label;
  const header = insight?.startsWith('STATUS:')
    ? `${STATUS_COLOR[insight.slice(7)].solid} text-white`
    : insight
      ? 'bg-yellow-300 text-ink'
      : view === 'inactive'
        ? 'bg-slate-700 text-white'
        : outletName === 'ALL'
          ? 'bg-ink text-white'
          : 'bg-blue-800 text-white';
  const openOutlet = (name: string) => {
    closePeek();
    setOutletFilter(name);
    // Di HP yang bergulir seluruh halaman, jadi kembali ke kepala cabangnya
    rootRef.current?.scrollIntoView();
  };
  const canRecordExit = canEdit || session?.role === 'STORE_MANAGER';
  const canSeePrivate = (e: EmployeeRecord) => (canEdit || session?.role === 'FINANCE_ADMIN') && !lockedAdmin(e);
  const rowActions = (e: EmployeeRecord) => {
    const editable = canEdit && !lockedAdmin(e);
    const active = e.user.isActive;
    return [
      editable && active && { label: 'Ubah data', Icon: Pencil, act: () => setEditing(e), tone: 'hover:bg-slate-200 hover:text-slate-900' },
      editable && active && { label: 'Mutasi', Icon: ArrowLeftRight, act: () => setTransferFor(e), tone: 'hover:bg-slate-200 hover:text-slate-900' },
      canRecordExit && active && !isSelf(e) && !openExitOf(e) && { label: 'Catat keluar', Icon: LogOut, act: () => setExitFor(e), tone: 'hover:bg-rose-100 hover:text-rose-700' },
      editable && !active && !isSelf(e) && { label: 'Aktifkan lagi', Icon: RotateCcw, act: () => { setActionError(null); setConfirming(e); }, tone: 'hover:bg-slate-200 hover:text-slate-900' },
    ].flatMap((a) =>
      a
        ? [
            <button
              key={a.label}
              type="button"
              title={a.label}
              aria-label={`${a.label}: ${e.fullName}`}
              onClick={(ev) => {
                ev.stopPropagation();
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
  };
  const tools: { label: string; run: () => void; disabled?: boolean }[] = [
    { label: 'Unduh Excel', run: exportExcel, disabled: !visible.length || exporting },
    { label: 'Cetak PDF', run: printPdf, disabled: !visible.length },
    ...(canEdit
      ? [
          { label: 'Impor Excel', run: () => setImporting(true) },
          { label: 'Link & riwayat formulir', run: () => setFormsOpen(true) },
        ]
      : []),
    ...(session?.role === 'SUPER_ADMIN'
      ? [{ label: 'Nomor induk & reset password', run: () => { setActionError(null); setLogins('confirm'); } }]
      : []),
  ];

  // Ekspor mengikuti filter yang sedang tampil (status, cabang, pencarian)
  const exportTitle = `Data karyawan ${view === 'active' ? 'aktif' : 'nonaktif'}${outletName !== 'ALL' ? ` · ${outletName}` : ''}`;
  const exportRows = () =>
    visible.map((e) => [
      e.fullName,
      e.nik,
      e.user.username,
      e.phone,
      e.outlet.name,
      e.position.title,
      e.position.department.name,
      roleLabel(e.user.role),
      STATUS_LABEL[e.status] ?? e.status,
      e.joinDate.slice(0, 10),
      tenure(e.joinDate),
    ]);
  const EXPORT_HEADERS = ['Nama', 'NIK', 'Username', 'No HP', 'Cabang', 'Jabatan', 'Departemen', 'Peran', 'Status kerja', 'Tanggal masuk', 'Masa kerja'];

  async function exportExcel() {
    setExporting(true);
    try {
      const wb = await newWorkbook();
      const ws = wb.addWorksheet('Karyawan');
      ws.addRow(EXPORT_HEADERS);
      styleHeader(ws, [28, 20, 16, 16, 24, 20, 20, 16, 16, 14, 18]);
      exportRows().forEach((r) => ws.addRow(r));
      ws.autoFilter = { from: 'A1', to: { row: 1, column: EXPORT_HEADERS.length } };
      const d = new Date();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      await downloadWorkbook(wb, `karyawan-${today}.xlsx`);
    } catch (e) {
      showToast(`Gagal membuat Excel: ${(e as Error).message}`);
    } finally {
      setExporting(false);
    }
  }

  // PDF lewat dialog cetak browser (pilih "Simpan sebagai PDF")
  async function issueLogins() {
    setBusy(true);
    setActionError(null);
    try {
      setLogins(await apiFetch<LoginRow[]>('/employees/issue-logins', { method: 'POST', body: JSON.stringify({ newPassword: DEFAULT_PASSWORD }) }));
      load();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function printPdf() {
    const w = window.open('', '_blank', 'width=1100,height=800');
    if (!w) return;
    const rows = exportRows()
      .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(String(c))}</td>`).join('')}</tr>`)
      .join('');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(exportTitle)}</title>
<style>@page{size:A4 landscape;margin:12mm}body{font-family:Arial,Helvetica,sans-serif;font-size:10px;color:#15181e}
h1{font-size:14px;margin:0 0 2px}p{margin:0 0 10px;color:#5a6779}table{width:100%;border-collapse:collapse}
th,td{border:1px solid #cfd6de;padding:4px 5px;text-align:left;vertical-align:top}th{background:#e8ebef}</style></head><body>
<h1>${escapeHtml(exportTitle)}</h1><p>Barokah Grup · dicetak ${new Date().toLocaleString('id-ID')} · ${visible.length} karyawan</p>
<table><thead><tr>${EXPORT_HEADERS.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
<script>window.onload=function(){window.print()}</script></body></html>`);
    w.document.close();
  }

  function renderProfile(emp: EmployeeRecord) {
    const isActive = emp.user.isActive;
    const editable = canEdit && !lockedAdmin(emp);
    const seePrivate = canSeePrivate(emp);
    const probationDue = INSIGHTS.PROBATION_DUE.test(emp);
    const missing = missingData(emp);
    const bankChange = bankOf(emp);
    // Server mengurutkan yang terbuka lebih dulu, lalu yang terbaru
    const exit = exits.find((x) => x.employee.id === emp.id);
    const leaving = exit?.status === 'OPEN';
    const action = 'btn border border-white/50 text-white hover:bg-white hover:text-ink';
    return (
      <>
        <header className={`${colorOf(emp).solid} relative px-4 py-5 pr-14 text-white sm:px-8 sm:py-7`}>
          <button type="button" onClick={() => setSelectedId(null)} aria-label="Tutup profil" className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-md text-white hover:bg-white/15 sm:h-9 sm:w-9">
            <X className="h-5 w-5" aria-hidden />
          </button>
          <div className="flex flex-wrap gap-x-8 gap-y-5">
            {canEdit && <EmployeePhoto key={emp.photoPath ?? 'none'} emp={emp} />}
            <div className="min-w-0 flex-1 basis-60">
              <h2 className="text-balance text-2xl font-bold tracking-tight sm:text-3xl">{emp.fullName}</h2>
              <p className="mt-1 text-base">{emp.position.title}, {emp.outlet.name}</p>
              <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
                {[
                  ['Status kerja', STATUS_LABEL[emp.status] ?? emp.status],
                  ['Masa kerja', tenure(emp.joinDate)],
                  ['Nomor induk', emp.employeeNo || 'Belum ada'],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs">{label}</dt>
                    <dd className="text-lg font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-5 flex flex-wrap gap-2">
                {editable && isActive && (
                  <button type="button" onClick={() => setEditing(emp)} className="btn bg-white text-ink hover:bg-slate-100">Ubah data</button>
                )}
                {editable && isActive && <button type="button" onClick={() => setTransferFor(emp)} className={action}>Mutasi</button>}
                {editable && <button type="button" onClick={() => setDocsFor(emp)} className={action}>Dokumen</button>}
                {isActive && <button type="button" onClick={() => { setSelectedId(null); onOpenReport(emp.nik); }} className={action}>Rapor</button>}
              </div>
            </div>
          </div>
        </header>

        {leaving && exit && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-rose-700 px-4 py-3 text-white sm:px-8">
            <p className="min-w-0 flex-1 font-medium">
              Sedang proses keluar ({TYPE_LABEL[exit.type].toLowerCase()}). Hari terakhir kerja {longDate(exit.lastWorkingDate)}.
            </p>
            <button type="button" onClick={() => setManagingExit(exit)} className="btn bg-white text-ink hover:bg-slate-100">
              {canRecordExit ? 'Kelola' : 'Lihat'}
            </button>
          </div>
        )}
        {bankChange && (
          <BankChangePanel
            key={bankChange.id}
            change={bankChange}
            onDone={(msg) => {
              showToast(msg);
              refresh();
            }}
          />
        )}

        {isActive && (probationDue || missing.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-yellow-300 px-4 py-3 text-ink sm:px-8">
            <div className="min-w-0 flex-1 space-y-0.5 font-medium">
              {probationDue && <p>Masa percobaan sudah lewat {PROBATION_MONTHS} bulan. Tetapkan status kontrak atau tetap.</p>}
              {missing.length > 0 && <p>Belum diisi: {missing.join(', ')}.</p>}
            </div>
            {editable && (
              <button type="button" onClick={() => setEditing(emp)} className="btn btn-dark">{probationDue ? 'Tetapkan status' : 'Lengkapi data'}</button>
            )}
          </div>
        )}

        <div className="grid gap-x-12 gap-y-8 px-4 py-6 sm:px-8 lg:grid-cols-2">
          <Facts
            title="Kepegawaian"
            rows={[
              ['Tanggal masuk', longDate(emp.joinDate)],
              ['Departemen', emp.position.department.name],
              ['NIK', emp.nik],
              ['Peran di aplikasi', roleLabel(emp.user.role)],
              ['Username', emp.user.username],
            ]}
          />
          <Facts
            title="Kontak"
            rows={[
              ['Nomor HP', emp.phone],
              ['Kontak darurat', [emp.emergencyName, emp.emergencyRelation && `(${emp.emergencyRelation})`].filter(Boolean).join(' ')],
              ['HP darurat', emp.emergencyPhone],
              ...(seePrivate ? ([['Alamat', emp.address], ['Domisili', emp.domicileAddress]] as [string, string | null][]) : []),
            ]}
          />
          {seePrivate && (
            <>
              <Facts
                title="Data diri"
                rows={[
                  ['Tempat lahir', emp.birthPlace],
                  ['Tanggal lahir', emp.birthDate && longDate(emp.birthDate)],
                  ['Agama', emp.religion],
                  ['Perkawinan', emp.maritalStatus],
                  ['Tanggungan', emp.dependents == null ? null : `${emp.dependents} orang`],
                ]}
              />
              <Facts
                title="Rekening gaji"
                rows={[
                  ['Bank', emp.bankName],
                  ['Nomor rekening', emp.bankAccountNumber],
                  ['Atas nama', emp.bankAccountHolder],
                ]}
              />
            </>
          )}
        </div>

        {exit && !leaving && (
          <div className="px-4 pb-6 sm:px-8">
            <Facts
              title="Riwayat keluar"
              rows={[
                ['Jenis', TYPE_LABEL[exit.type]],
                ['Alasan', REASON_LABEL[exit.reason] ?? exit.reason],
                ['Hari terakhir', longDate(exit.lastWorkingDate)],
                ['Status proses', EXIT_STATUS[exit.status]],
              ]}
            />
            <button type="button" onClick={() => setManagingExit(exit)} className="btn btn-secondary mt-3">Lihat rincian keluar</button>
          </div>
        )}

        {(editable || (canRecordExit && isActive && !leaving)) && !isSelf(emp) && (
          <div className="mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 py-5 sm:mx-8">
            <p className="text-slate-600">{isActive ? 'Akun aktif dan bisa login.' : 'Akun nonaktif dan tidak bisa login.'}</p>
            <div className="flex flex-wrap gap-2">
              {canRecordExit && isActive && !leaving && (
                <button type="button" onClick={() => setExitFor(emp)} className="btn btn-secondary">Catat keluar</button>
              )}
              {editable && (
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    setConfirming(emp);
                  }}
                  className={`btn ${isActive ? 'btn-danger-outline' : 'btn-secondary'}`}
                >
                  {isActive ? 'Nonaktifkan akun' : 'Aktifkan lagi'}
                </button>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  function renderPeek(emp: EmployeeRecord) {
    const items = todo(emp);
    return (
      <>
        <div className={`${colorOf(emp).solid} flex gap-5 p-5 text-white`}>
          {canEdit && <EmployeePhoto key={`${emp.id}${emp.photoPath}`} emp={emp} />}
          <div className="min-w-0">
            <p className="text-balance text-xl font-bold">{emp.fullName}</p>
            <p className="mt-0.5">{emp.position.title}, {emp.outlet.name}</p>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2">
              {[
                ['Status kerja', STATUS_LABEL[emp.status] ?? emp.status],
                ['Masa kerja', tenure(emp.joinDate)],
                ['Tanggal masuk', longDate(emp.joinDate)],
                ['Nomor induk', emp.employeeNo || 'Belum ada'],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs">{k}</dt>
                  <dd className="font-semibold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        {items.length > 0 && <p className="bg-yellow-300 px-5 py-2.5 font-medium text-ink">{items.join(', ')}</p>}
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 p-5">
          {[
            ['Nomor HP', emp.phone],
            ['Kontak darurat', [emp.emergencyName, emp.emergencyPhone].filter(Boolean).join(', ')],
            ...(canSeePrivate(emp)
              ? [
                  ['Rekening gaji', [emp.bankName, emp.bankAccountNumber].filter(Boolean).join(' ')],
                  ['Perkawinan', emp.maritalStatus],
                ]
              : []),
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-slate-600">{k}</dt>
              <dd className={v ? 'font-medium text-slate-900' : 'text-slate-500'}>{v || 'Belum diisi'}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  }

  const people = overview ? inView : visible;
  const figure = (id: Insight, label: string, n: number) => (
    <button key={id} type="button" aria-pressed={insight === id} onClick={() => setInsight(insight === id ? null : id)} className="group min-h-11 text-left">
      <span className="block text-xs">{label}</span>
      <span className={`block text-base font-semibold tabular-nums underline underline-offset-4 ${insight === id ? 'decoration-2' : 'decoration-1 group-hover:decoration-2'}`}>{n}</span>
    </button>
  );
  const todoTag = (label: string) => (
    <span key={label} className={`rounded px-1.5 py-0.5 text-xs font-medium ${label === 'Proses keluar' ? 'bg-rose-700 text-white' : 'bg-yellow-300 text-ink'}`}>{label}</span>
  );
  const hasActions = visible.some((e) => rowActions(e).length > 0);

  const dialogs = (
    <>
      {formsOpen && (
        <Dialog wide title="Formulir data karyawan" onClose={() => setFormsOpen(false)}>
          <RegistrationsModule showToast={showToast} onChanged={refresh} />
        </Dialog>
      )}
      {reviewingForm && (
        <ReviewDialog
          id={reviewingForm}
          onClose={() => setReviewingForm(null)}
          onAccepted={(res) => {
            setReviewingForm(null);
            showToast(res.created ? `${res.fullName} ditambahkan sebagai karyawan` : `Data ${res.fullName} diperbarui`);
            if (res.created || res.emailSkipped) setAccepted(res);
            else setSelectedId(res.employeeId);
            refresh();
          }}
          onRejected={(name) => {
            setReviewingForm(null);
            showToast(`Formulir ${name} ditolak`);
            refresh();
          }}
        />
      )}
      {accepted && <AcceptedDialog result={accepted} onClose={() => setAccepted(null)} showToast={showToast} />}
      {exitFor && (
        <CreateExitDialog
          employee={exitFor}
          isHr={canEdit}
          onClose={() => setExitFor(null)}
          onSaved={(name) => {
            setExitFor(null);
            showToast(`Proses keluar ${name} dicatat.`);
            refresh();
          }}
        />
      )}
      {managingExit && (
        <ManageExitDialog
          exit={managingExit}
          isHr={canEdit}
          onClose={() => setManagingExit(null)}
          onDone={(message) => {
            setManagingExit(null);
            showToast(message);
            refresh();
          }}
        />
      )}

      {importing && (
        <ImportEmployeesDialog
          onClose={() => setImporting(false)}
          onImported={(count) => {
            showToast(`${count} karyawan berhasil diimpor.`);
            load();
            onChanged();
          }}
        />
      )}

      {logins && (
        <Dialog title={logins === 'confirm' ? 'Buat nomor induk & reset password semua akun?' : 'Login karyawan sudah dibuat'} onClose={() => !busy && setLogins(null)}>
          {logins === 'confirm' ? (
            <div className="space-y-3 text-slate-700">
              <p>
                Karyawan yang belum punya nomor induk diberi nomor baru (BKN + tahun bergabung + urut, misalnya BKN26001). Lalu password{' '}
                <b>semua akun aktif kecuali Super Admin</b> diganti menjadi <b className="font-mono">{DEFAULT_PASSWORD}</b>.
              </p>
              <p>Password lama tidak bisa dikembalikan, dan semua yang sedang login (termasuk HR dan Kepala Cabang) akan keluar.</p>
              {actionError && <p role="alert" className="alert-error">{actionError}</p>}
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button type="button" disabled={busy} onClick={() => setLogins(null)} className="btn btn-ghost px-4">Batal</button>
                <button type="button" disabled={busy} onClick={issueLogins} className="btn btn-danger px-4">
                  {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  Ya, reset semua
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-slate-700">
              <p>
                {logins.length} akun sekarang login dengan nomor induk dan password <b className="font-mono">{DEFAULT_PASSWORD}</b>. Unduh daftarnya per
                cabang, lalu pilih &quot;Simpan sebagai PDF&quot; di jendela cetak.
              </p>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button type="button" onClick={() => setLogins(null)} className="btn btn-ghost px-4">Tutup</button>
                <button type="button" onClick={() => printLogins(logins)} className="btn btn-primary px-4">
                  <Printer className="h-4 w-4" aria-hidden /> Unduh PDF per cabang
                </button>
              </div>
            </div>
          )}
        </Dialog>
      )}

      {transferFor && (
        <EmployeeTransferDialog
          employee={transferFor}
          onClose={() => setTransferFor(null)}
          onDone={(msg) => {
            setTransferFor(null);
            showToast(msg);
            load();
            onChanged();
          }}
        />
      )}

      {docsFor && <EmployeeDocumentsDialog employee={docsFor} onClose={() => setDocsFor(null)} />}

      {editing && (
        <EmployeeDialog
          employee={editing}
          // Dimuat ulang saat ditutup supaya status PIN absen yang baru diatur ikut terbaca
          onClose={() => {
            setEditing(null);
            load();
          }}
          onSaved={(name) => {
            setEditing(null);
            showToast(`Data ${name} tersimpan.`);
            load();
            onChanged();
          }}
        />
      )}

      {confirming && (
        <Dialog
          title={confirming.user.isActive ? `Nonaktifkan ${confirming.fullName}?` : `Aktifkan lagi ${confirming.fullName}?`}
          onClose={() => !busy && setConfirming(null)}
        >
          <p className="text-slate-700">
            {confirming.user.isActive
              ? 'Akunnya tidak bisa login lagi dan tidak ikut dihitung gaji periode berikutnya. Riwayat presensi dan gajinya tetap tersimpan. Anda bisa mengaktifkannya lagi kapan saja.'
              : 'Akunnya bisa login lagi dengan username dan password yang lama, dan ikut dihitung gaji lagi.'}
          </p>
          {actionError && (
            <p role="alert" className="alert-error">{actionError}</p>
          )}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" disabled={busy} onClick={() => setConfirming(null)} className="btn btn-ghost px-4">
              Batal
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setActive(confirming, !confirming.user.isActive)}
              className={`btn px-4 ${confirming.user.isActive ? 'btn-danger' : 'btn-primary'}`}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {confirming.user.isActive ? 'Nonaktifkan' : 'Aktifkan lagi'}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );

  return (
    <div ref={rootRef} className="-m-4 text-sm sm:-m-6 lg:flex lg:h-[calc(100%+3rem)] lg:flex-col">
      <div className="flex shrink-0 flex-wrap gap-2 border-b border-slate-200 bg-white px-4 py-4 sm:px-8">
        {outletOptions.length > 1 && (
          <select aria-label="Cabang" value={outletName} onChange={(e) => openOutlet(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[16rem]">
            <option value="ALL">Semua outlet</option>
            {outletOptions.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        )}
        <select
          aria-label="Status akun"
          value={view}
          onChange={(e) => {
            setView(e.target.value as 'active' | 'inactive');
            setOutletFilter('ALL');
            setInsight(null);
          }}
          className="input font-medium sm:w-auto"
        >
          <option value="active">Masih bekerja</option>
          <option value="inactive">Sudah keluar ({inactiveCount})</option>
        </select>
        {view === 'active' && inOutlet.length > 0 && (
          <select
            aria-label="Saring karyawan"
            value={insight && !insight.startsWith('STATUS:') ? insight : ''}
            onChange={(e) => setInsight((e.target.value || null) as Insight | null)}
            className="input font-medium sm:w-auto sm:max-w-[13rem]"
          >
            <option value="">Tanpa saringan</option>
            <option value="ACTION">Perlu ditindak ({inOutlet.filter((e) => matches('ACTION', e)).length})</option>
            {canEdit && <option value="BANK">Mengajukan ganti rekening ({inOutlet.filter(bankOf).length})</option>}
            <option value="LEAVING">Sedang proses keluar ({inOutlet.filter(openExitOf).length})</option>
            {(Object.keys(INSIGHTS) as (keyof typeof INSIGHTS)[]).map((k) => (
              <option key={k} value={k}>{INSIGHTS[k].label} ({inOutlet.filter(INSIGHTS[k].test).length})</option>
            ))}
          </select>
        )}
        <div className="relative min-w-[11rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
          <label className="sr-only" htmlFor="emp-search">Cari karyawan</label>
          <input id="emp-search" type="search" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Cari nama atau NIK" className="input h-full pl-9" />
        </div>
        <div className="relative" onKeyDown={(e) => e.key === 'Escape' && setMenuOpen(false)}>
          <button type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)} className="btn btn-secondary">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Lainnya <ChevronDown className="h-4 w-4" aria-hidden />
          </button>
          {menuOpen && <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} aria-hidden />}
          {menuOpen && (
            <div className="absolute right-0 z-20 mt-1 w-60 rounded-md border border-slate-300 bg-white py-1 shadow-lg">
              {tools.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  disabled={t.disabled}
                  onClick={() => {
                    setMenuOpen(false);
                    t.run();
                  }}
                  className="block min-h-11 w-full px-3 text-left text-slate-800 hover:bg-slate-100 disabled:opacity-50 sm:min-h-9"
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <article aria-label="Data karyawan" onScroll={closePeek} className={`min-w-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto ${overview ? 'bg-canvas' : 'bg-white'}`}>
        {loadError ? (
          <p role="alert" className="alert-error m-4 sm:mx-8">Gagal memuat karyawan: {loadError}</p>
        ) : employees === null ? (
          <p className="flex items-center justify-center gap-2 p-10 text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat karyawan…
          </p>
        ) : (
          <>
            <header className={`${header} px-4 py-5 sm:px-8 sm:py-6`}>
              <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
                <div className="min-w-0 flex-1 basis-64">
                  <h2 className="text-balance text-2xl font-bold tracking-tight">{outletName === 'ALL' ? 'Semua outlet' : outletName}</h2>
                  <p className="mt-1">
                    {insightLabel ?? (view === 'inactive' ? 'Sudah keluar' : outletName === 'ALL' ? `${outletOptions.length} outlet` : 'Karyawan yang masih bekerja')}
                    {q && `, mencari "${keyword.trim()}"`}
                  </p>
                </div>
                <div className="sm:text-right" aria-live="polite">
                  <p>Karyawan</p>
                  <p className="text-3xl font-bold tabular-nums tracking-tight">
                    {people.length}
                    {people.length !== inOutlet.length && <span className="text-base font-medium"> dari {inOutlet.length}</span>}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
                <div className="flex flex-wrap gap-x-8 gap-y-3" role="group" aria-label="Saring dari angka">
                  {statusCounts(inOutlet).filter(([, n]) => n > 0).map(([k, n]) => figure(`STATUS:${k}`, STATUS_LABEL[k], n))}
                  {view === 'active' && inOutlet.length > 0 && figure('ACTION', 'Perlu ditindak', inOutlet.filter((e) => matches('ACTION', e)).length)}
                </div>
                {canEdit && view === 'active' && (
                  <button type="button" onClick={onAdd} className={`btn ${header.includes('yellow') ? 'btn-dark' : 'bg-white text-ink hover:bg-slate-100'}`}>
                    <UserPlus className="h-4 w-4" aria-hidden /> Tambah karyawan
                  </button>
                )}
              </div>
            </header>

            {sideErrors.length > 0 && <p role="alert" className="alert-error m-4 sm:mx-8">Sebagian data tidak termuat. {sideErrors.join('. ')}</p>}
            {visibleForms.length > 0 && (
              <section aria-label="Formulir masuk" className="max-h-60 overflow-y-auto bg-yellow-300 text-ink">
                <h3 className="px-4 pt-3 font-semibold sm:px-8">Formulir masuk, belum diperiksa ({visibleForms.length})</h3>
                <ul className="divide-y divide-yellow-500/60">
                  {visibleForms.map((r) => (
                    <li key={r.id}>
                      <button type="button" onClick={() => setReviewingForm(r.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-yellow-200 focus-visible:!-outline-offset-2 sm:px-8">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{r.fullName}</span>
                          <span className="block truncate text-xs">{r.registered ? 'Perbarui data' : 'Karyawan baru'}, {r.outlet.name}</span>
                        </span>
                        <span className="font-semibold underline underline-offset-4">Periksa</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {people.length === 0 ? (
              <p className="p-10 text-center text-slate-600">
                {inView.length > 0
                  ? 'Tidak ada karyawan yang cocok dengan pencarian atau saringan ini.'
                  : view === 'active'
                    ? 'Belum ada karyawan aktif.'
                    : 'Belum ada karyawan yang keluar.'}
              </p>
            ) : overview ? (
              <ul className="grid gap-4 p-4 sm:grid-cols-2 sm:px-8 sm:py-6 xl:grid-cols-3">
                {outletOptions.map((name) => {
                  const list = inView.filter((e) => e.outlet.name === name);
                  const due = view === 'active' ? list.filter((e) => todo(e).length > 0).length : 0;
                  const counts = statusCounts(list).filter(([, n]) => n > 0);
                  return (
                    <li key={name}>
                      {/* Warna kepala kartu sama dengan kepala halaman cabang yang dibukanya */}
                      <button type="button" onClick={() => openOutlet(name)} className="group flex h-full w-full flex-col overflow-hidden rounded-lg border border-slate-300 bg-white text-left hover:border-ink">
                        <span className={`flex min-h-[6.25rem] w-full items-start justify-between gap-4 p-4 text-white ${view === 'inactive' ? 'bg-slate-700 group-hover:bg-slate-800' : 'bg-blue-800 group-hover:bg-blue-900'}`}>
                          <span className="min-w-0 text-balance text-base font-bold leading-snug">{name}</span>
                          <span className="shrink-0 text-right">
                            <span className="block text-4xl font-bold leading-none tabular-nums">{list.length}</span>
                            <span className="mt-1 block text-xs">karyawan</span>
                          </span>
                        </span>
                        <span className="block w-full flex-1 p-4">
                          <span aria-hidden className="flex h-2.5 gap-0.5 overflow-hidden rounded-sm">
                            {counts.map(([k, n]) => <span key={k} className={STATUS_COLOR[k].solid} style={{ flexGrow: n }} />)}
                          </span>
                          <span className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
                            {counts.map(([k, n]) => (
                              <span key={k} className="inline-flex items-center gap-1.5 text-slate-700">
                                <span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${STATUS_COLOR[k].solid}`} />
                                {STATUS_LABEL[k]} <b className="tabular-nums text-slate-900">{n}</b>
                              </span>
                            ))}
                          </span>
                        </span>
                        {view === 'active' && (
                          <span className={`block w-full px-4 py-2.5 ${due ? 'bg-yellow-300 font-semibold text-ink' : 'border-t border-slate-200 text-slate-600'}`}>
                            {due ? `${due} perlu ditindak` : 'Data lengkap'}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b-2 border-ink text-xs text-slate-600">
                    <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Karyawan</th>
                    {['Status kerja', 'Masa kerja', 'Nomor induk', 'Nomor HP'].map((h) => (
                      <th key={h} scope="col" className={`${WIDE} py-3 font-medium ${h === 'Nomor HP' ? 'sm:max-lg:hidden' : ''}`}>{h}</th>
                    ))}
                    {hasActions && <th scope="col" className="hidden py-3 pl-2 pr-8 text-right font-medium sm:table-cell">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {visible.map((emp) => {
                    const status = <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${colorOf(emp).tag}`}>{STATUS_LABEL[emp.status] ?? emp.status}</span>;
                    const items = todo(emp);
                    return (
                      // Seluruh baris bisa ditekan; tombol pada nama melayani papan ketik dan pembaca layar
                      <tr
                        key={emp.id}
                        onClick={() => {
                          closePeek();
                          setSelectedId(emp.id);
                        }}
                        className={`cursor-pointer border-t border-slate-200 ${peek?.id === emp.id ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
                      >
                        <td className="w-full py-2.5 pl-4 pr-2 sm:pl-8">
                          <button type="button" aria-haspopup="dialog" onPointerEnter={(e) => enterName(e, emp.id)} onPointerLeave={leavePeek} className="group text-left">
                            <span className="block font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 group-hover:decoration-slate-900">{emp.fullName}</span>
                            <span className="mt-0.5 block text-xs text-slate-600">{emp.position.title}{outletName === 'ALL' && `, ${emp.outlet.name}`}</span>
                          </button>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            <span className="sm:hidden">{status}</span>
                            {items.map(todoTag)}
                          </div>
                          <div className="-ml-3 flex sm:hidden">{rowActions(emp)}</div>
                        </td>
                        <td className={WIDE}>{status}</td>
                        <td className={WIDE}>{tenure(emp.joinDate)}</td>
                        <td className={`${WIDE} ${emp.employeeNo ? '' : 'text-slate-500'}`}>{emp.employeeNo || '-'}</td>
                        <td className={`${WIDE} sm:max-lg:hidden`}>{emp.phone}</td>
                        {hasActions && <td data-actions className="hidden whitespace-nowrap py-2.5 pl-2 pr-6 text-right sm:table-cell">{rowActions(emp)}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </>
        )}
      </article>

      {peekEmp && <PeekCard api={peekApi}>{renderPeek(peekEmp)}</PeekCard>}

      {/* Dialog lain bersarang di profil supaya Escape hanya menutup yang paling atas */}
      {selected ? (
        <Dialog wide="full" title={`Profil ${selected.fullName}`} bar={null} onClose={() => setSelectedId(null)}>
          <div className="-m-5">
            {renderProfile(selected)}
            {dialogs}
          </div>
        </Dialog>
      ) : (
        dialogs
      )}
    </div>
  );
}
