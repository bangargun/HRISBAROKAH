import {
  BadgeCheck,
  Camera,
  ChefHat,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  LayoutGrid,
  MapPin,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface NavTab {
  id: string;
  label: string;
  /** Hanya untuk peran ini (sama dengan @Roles di backend). */
  only?: string[];
  /** Tidak untuk peran ini. */
  except?: string[];
}

export interface NavItem {
  /** Id menu di halaman utama (activeMenu), atau penanda untuk halaman terpisah. */
  id: string;
  label: string;
  icon: LucideIcon;
  /** Diisi bila menu ini halaman tersendiri, bukan bagian dari halaman utama. */
  href?: string;
  /** Isi menu; lebih dari satu tampil sebagai baris sub-menu di bawah menu atas. */
  tabs: NavTab[];
}

const TASK_ROLES = ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER', 'STORE_MANAGER', 'ASST_SPV_SERVICE'];

/** Daftar menu atas, dipakai semua halaman admin. */
export const NAV_ITEMS: NavItem[] = [
  { id: 'hub', label: 'Dasbor', icon: LayoutGrid, tabs: [{ id: 'bento-cards', label: 'Ringkasan' }] },
  { id: 'live', label: 'Live Presensi', icon: ChefHat, tabs: [{ id: 'live-now', label: 'Live Presensi' }] },
  { id: 'requests', label: 'Persetujuan', icon: ClipboardCheck, tabs: [{ id: 'leave-requests', label: 'Pengajuan Kru' }] },
  {
    id: 'employees',
    label: 'Data Karyawan',
    icon: Users,
    tabs: [
      { id: 'employee-list', label: 'Daftar Karyawan' },
      { id: 'discipline', label: 'Kedisiplinan & SP' },
      { id: 'tablet-monitor', label: 'Pantau Tablet' },
    ],
  },
  {
    id: 'outlets',
    label: 'Cabang',
    icon: MapPin,
    tabs: [
      { id: 'outlet-master', label: 'Daftar Cabang' },
      { id: 'letters', label: 'Surat & Kontrak' },
      { id: 'contracts', label: 'Persetujuan Kontrak', only: ['SUPER_ADMIN', 'HR_ADMIN'] },
    ],
  },
  {
    id: 'tasks',
    label: 'Tugas',
    icon: Camera,
    tabs: [
      { id: 'tasks-crew', label: 'Tugas Kru', only: TASK_ROLES },
      { id: 'tasks-head', label: 'Tugas Kepala Cabang', only: TASK_ROLES },
      { id: 'task-types', label: 'Jenis Tugas', only: ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER'] },
      { id: 'worship', label: "Al-Qur'an & Shalat", only: TASK_ROLES },
    ],
  },
  {
    id: 'payroll',
    label: 'Penggajian',
    icon: Wallet,
    tabs: [
      { id: 'payroll-calc', label: 'Gaji' },
      { id: 'daily-timesheet', label: 'Presensi Harian' },
      { id: 'attendance-month', label: 'Kehadiran' },
      { id: 'kasbon', label: 'Kasbon' },
      { id: 'break-recap', label: 'Rekap Istirahat' },
    ],
  },
  {
    id: 'performance',
    label: 'Kinerja',
    icon: TrendingUp,
    // Kepala Cabang hanya melihat scorecard cabangnya sendiri, tanpa ringkasan grup
    tabs: [
      { id: 'kpi-summary', label: 'Ringkasan KPI', except: ['STORE_MANAGER'] },
      { id: 'kpi-outlet', label: 'Kepala Cabang' },
      { id: 'kpi-org', label: 'Perusahaan & Departemen', except: ['STORE_MANAGER'] },
      { id: 'kpi-matrix', label: 'KPI Kru' },
      { id: 'kpi-crew-settings', label: 'Bobot KPI Kru', only: ['SUPER_ADMIN', 'HR_ADMIN'] },
      { id: 'kpi-office', label: 'KPI Kantor', only: ['SUPER_ADMIN', 'HR_ADMIN', 'AREA_MANAGER'] },
      { id: 'kpi-office-settings', label: 'Atur KPI Kantor', only: ['SUPER_ADMIN', 'HR_ADMIN'] },
      { id: 'kpi-indicators', label: 'Indikator & Bobot', except: ['STORE_MANAGER'] },
      // Server menolak Admin Keuangan membuka sidak
      { id: 'spv-inspections', label: 'Sidak SPV', except: ['FINANCE_ADMIN'] },
    ],
  },
  {
    id: 'development',
    label: 'Pelatihan',
    icon: GraduationCap,
    tabs: [
      { id: 'training-lms', label: 'Materi' },
      { id: 'weekly-quizzes', label: 'Kuis Mingguan' },
      { id: 'certification-tracker', label: 'Sertifikasi' },
      { id: 'training-schedules', label: 'Jadwal Pelatihan' },
      { id: 'training-bonds', label: 'Ikatan Training' },
      { id: 'survey-360', label: 'Evaluasi 360°' },
    ],
  },
  {
    id: 'sops',
    label: 'SOP',
    icon: FileCheck2,
    tabs: [
      { id: 'sop-library', label: 'Pustaka SOP' },
      { id: 'ai-sop-generator', label: 'Template SOP' },
      { id: 'daily-store-reports', label: 'Laporan Harian Cabang', only: TASK_ROLES },
      { id: 'clause-library', label: 'Klausul Baku' },
      { id: 'outlet-standard', label: 'Aturan Standar', only: ['SUPER_ADMIN', 'HR_ADMIN', 'FINANCE_ADMIN'] },
    ],
  },
  { id: 'coaching', label: 'Pendampingan', icon: BadgeCheck, tabs: [{ id: 'coaching-list', label: 'Sesi Pendampingan' }] },
];

/** Menu yang dikumpulkan di bawah satu menu Pengaturan. */
export const SETTINGS_ITEMS: NavItem[] = [
  {
    id: 'kru-portal',
    label: 'Aplikasi Kru',
    icon: Smartphone,
    tabs: [
      { id: 'kru-app', label: 'Aplikasi HP' },
      { id: 'announcements', label: 'Pengumuman', only: ['SUPER_ADMIN', 'HR_ADMIN'] },
      { id: 'knowledge', label: 'Knowledge', only: ['SUPER_ADMIN', 'HR_ADMIN'] },
    ],
  },
  {
    id: 'master-data',
    label: 'Master Data',
    icon: SlidersHorizontal,
    href: '/master-data',
    tabs: [
      { id: 'departments', label: 'Departemen & Jabatan' },
      { id: 'payroll', label: 'Komponen Gaji' },
      { id: 'leaves', label: 'Jenis Cuti' },
    ],
  },
  {
    id: 'permissions',
    label: 'Hak Akses',
    icon: ShieldCheck,
    tabs: [
      { id: 'matrix-roles', label: 'Matriks Peran' },
      { id: 'user-assignment', label: 'Penugasan Peran' },
    ],
  },
];
export const SETTINGS = { id: 'settings', label: 'Pengaturan', icon: Settings };

export const findMenu = (id: string | null) => [...NAV_ITEMS, ...SETTINGS_ITEMS].find((i) => i.id === id);

export const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  OWNER: 'Owner',
  HR_ADMIN: 'Admin HR',
  FINANCE_ADMIN: 'Admin Keuangan',
  AREA_MANAGER: 'Supervisor',
  ASST_SPV_PRODUCTION: 'Asisten SPV Produksi',
  ASST_SPV_SERVICE: 'Asisten SPV Pelayanan',
  STORE_MANAGER: 'Kepala Cabang',
};

/**
 * Peran yang hanya memakai sebagian web admin: menu dan sub-menu yang boleh dibuka (sama dengan
 * @Roles di backend). Peran lain melihat semua menu.
 */
const ASST_SPV_MENUS = { hub: ['bento-cards'], live: ['live-now'], performance: ['spv-inspections'] };
export const LIMITED_MENUS: Record<string, Record<string, string[]>> = {
  OWNER: { hub: ['bento-cards'], live: ['live-now'] },
  ASST_SPV_PRODUCTION: ASST_SPV_MENUS,
  // Melihat semua aktivitas kru di semua resto, tanpa mengubah dan tanpa data gaji
  ASST_SPV_SERVICE: {
    ...ASST_SPV_MENUS,
    tasks: ['tasks-crew', 'tasks-head', 'worship'],
    payroll: ['daily-timesheet', 'attendance-month'],
    sops: ['daily-store-reports'],
  },
};

/**
 * Fitur server (kunci Matriks Peran) di balik tiap menu. Menu disembunyikan bila Super Admin
 * mencabut akses Lihat semua fitur di baliknya. Menu yang tidak tercantum selalu tampil.
 */
export const MENU_MODULES: Record<string, string[]> = {
  live: ['live-attendance'],
  requests: ['requests'],
  employees: ['employees', 'sanctions', 'kiosk-monitor'],
  outlets: ['outlets', 'legal-docs'],
  tasks: ['tasks', 'worship'],
  sops: ['sop'],
  payroll: ['payroll', 'attendance', 'break-recap'],
  performance: ['kpi', 'kpi-scorecards', 'inspections', 'survey360', 'office-kpi'],
  development: ['training'],
  coaching: ['coaching'],
  'kru-portal': ['announcements', 'knowledge'],
};

/** Fitur server di balik tab: tab disembunyikan bila aksesnya dicabut dari peran. */
export const TAB_MODULES: Record<string, string> = {
  'live-now': 'live-attendance',
  'employee-list': 'employees',
  discipline: 'sanctions',
  'payroll-calc': 'payroll',
  'daily-timesheet': 'attendance',
  'attendance-month': 'attendance',
  'break-recap': 'break-recap',
  kasbon: 'requests',
  'tablet-monitor': 'kiosk-monitor',
  'outlet-master': 'outlets',
  letters: 'legal-docs',
  contracts: 'legal-docs',
  'tasks-crew': 'tasks',
  'tasks-head': 'tasks',
  'task-types': 'tasks',
  worship: 'worship',
  'kpi-crew-settings': 'crew-kpi-settings',
  'kpi-office': 'office-kpi',
  'kpi-office-settings': 'office-kpi',
  'clause-library': 'legal-docs',
  'outlet-standard': 'payroll',
};

/** Tab yang pindah ke Penggajian; tautan lama (notifikasi Telegram) tetap terbuka. */
export const MOVED_TABS: Record<string, string> = {
  'daily-timesheet': 'daily-timesheet',
  'attendance-month': 'attendance-month',
  'work-schedule': 'attendance-month',
  'manual-attendance': 'attendance-month',
  'break-recap': 'attendance-month',
};

/** Tab sebuah menu yang boleh dibuka peran ini; `blocked` = fitur yang dicabut (GET /access/me). */
export function visibleTabs(menuId: string, role: string | undefined, blocked: string[]): NavTab[] {
  const limited = LIMITED_MENUS[role ?? ''];
  return (findMenu(menuId)?.tabs ?? []).filter(
    (t) =>
      (!limited || !!limited[menuId]?.includes(t.id)) &&
      (!t.only || t.only.includes(role ?? '')) &&
      !t.except?.includes(role ?? '') &&
      !blocked.includes(TAB_MODULES[t.id]) &&
      // Rekap istirahat sudah menyatu di Kehadiran; hanya untuk peran yang tidak membuka Kehadiran (Keuangan)
      (t.id !== 'break-recap' || blocked.includes('attendance')),
  );
}
