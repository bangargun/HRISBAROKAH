import {
  BadgeCheck,
  Briefcase,
  ClipboardCheck,
  FileCheck2,
  FileText,
  GraduationCap,
  LayoutGrid,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  /** Id menu di halaman utama (activeMenu), atau penanda untuk halaman terpisah. */
  id: string;
  label: string;
  icon: LucideIcon;
  /** Diisi bila menu ini halaman tersendiri, bukan bagian dari halaman utama. */
  href?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Satu-satunya daftar menu samping, dipakai semua halaman admin. */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Utama',
    items: [
      { id: 'hub', label: 'Dasbor', icon: LayoutGrid },
      { id: 'requests', label: 'Persetujuan', icon: ClipboardCheck },
    ],
  },
  {
    label: 'Karyawan',
    items: [
      { id: 'employees', label: 'Data Karyawan', icon: Users },
      { id: 'outlets', label: 'Cabang', icon: MapPin },
      { id: 'legal-docs', label: 'Surat & Kontrak', icon: FileText },
    ],
  },
  {
    label: 'Operasional',
    items: [
      { id: 'sanctions', label: 'Kedisiplinan & SP', icon: ShieldAlert },
      { id: 'sops', label: 'SOP', icon: FileCheck2 },
      { id: 'payroll', label: 'Penggajian', icon: Wallet },
    ],
  },
  {
    label: 'Pengembangan',
    items: [
      { id: 'performance', label: 'Penilaian Kinerja', icon: TrendingUp },
      { id: 'development', label: 'Pelatihan', icon: GraduationCap },
      { id: 'career', label: 'Jenjang Karier', icon: Briefcase },
      { id: 'coaching', label: 'Pendampingan', icon: BadgeCheck },
    ],
  },
  {
    label: 'Pengaturan',
    items: [
      { id: 'kru-portal', label: 'Aplikasi Kru', icon: Smartphone },
      { id: 'master-data', label: 'Master Data', icon: SlidersHorizontal, href: '/master-data' },
      { id: 'permissions', label: 'Hak Akses', icon: ShieldCheck },
    ],
  },
];

export const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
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
export const LIMITED_MENUS: Record<string, { menu: string; subTabs: string[] }> = {
  ASST_SPV_PRODUCTION: { menu: 'performance', subTabs: ['spv-inspections'] },
  ASST_SPV_SERVICE: { menu: 'performance', subTabs: ['spv-inspections'] },
};

/**
 * Fitur server (kunci Matriks Peran) di balik tiap menu. Menu disembunyikan bila Super Admin
 * mencabut akses Lihat semua fitur di baliknya. Menu yang tidak tercantum selalu tampil.
 */
export const MENU_MODULES: Record<string, string[]> = {
  requests: ['requests'],
  employees: ['employees', 'kiosk-monitor'],
  outlets: ['outlets'],
  'legal-docs': ['legal-docs'],
  sanctions: ['sanctions'],
  sops: ['sop'],
  payroll: ['payroll', 'attendance', 'break-recap'],
  performance: ['kpi', 'kpi-scorecards', 'inspections', 'survey360'],
  development: ['training'],
  coaching: ['coaching'],
  'kru-portal': ['announcements', 'knowledge'],
};

/** Fitur server di balik tab Data Karyawan dan Penggajian: tab disembunyikan bila aksesnya dicabut dari peran. */
export const TAB_MODULES: Record<string, string> = {
  'employee-list': 'employees',
  'payroll-calc': 'payroll',
  'daily-timesheet': 'attendance',
  'attendance-month': 'attendance',
  'break-recap': 'break-recap',
  'tablet-monitor': 'kiosk-monitor',
};

/** Tab yang pindah ke Penggajian; tautan lama (notifikasi Telegram) tetap terbuka. */
export const MOVED_TABS: Record<string, string> = {
  'daily-timesheet': 'daily-timesheet',
  'attendance-month': 'attendance-month',
  'work-schedule': 'attendance-month',
  'manual-attendance': 'attendance-month',
  'break-recap': 'attendance-month',
};
