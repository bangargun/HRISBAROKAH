'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { BACKEND_API, getSessionUser, getToken } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import AccessRightsModule from '@/components/AccessRightsModule';
import CoachingModule from '@/components/CoachingModule';
import LegalDocsModule from '@/components/LegalDocsModule';
import TrainingModule from '@/components/training/TrainingModule';
import { actionFor, useAdminRequests } from '@/lib/requests';
import AppShell from '@/components/AppShell';
import DashboardHome from '@/components/DashboardHome';
import EmployeeDialog from '@/components/EmployeeDialog';
import EmployeeListModule from '@/components/EmployeeListModule';
import BankChangesModule from '@/components/BankChangesModule';
import RegistrationsModule from '@/components/RegistrationsModule';
import CorrectionsModule from '@/components/CorrectionsModule';
import DailyAttendanceModule from '@/components/DailyAttendanceModule';
import AttendanceReviewModule from '@/components/AttendanceReviewModule';
import CrewAppPreview from '@/components/CrewAppPreview';
import KpiModule from '@/components/KpiModule';
import InspectionsModule from '@/components/InspectionsModule';
import Survey360Module from '@/components/Survey360Module';
import SanctionsModule from '@/components/SanctionsModule';
import RequestsApprovalModule from '@/components/RequestsApprovalModule';
import OutletMasterModule from '@/components/OutletMasterModule';
import WorkScheduleModule from '@/components/WorkScheduleModule';
import PayrollModule from '@/components/PayrollModule';
import PayrollSettingsModule from '@/components/PayrollSettingsModule';
import {
  Building2,
  Users,
  Clock,
  Wallet,
  CalendarDays,
  FileText,
  ShieldAlert,
  GraduationCap,
  Volume2,
  VolumeX,
  CheckCircle2,
  FileCheck2,
  Plus,
  TrendingUp,
  Calendar,
  Eye,
  Edit2,
  X,
  Sparkles,
  Smartphone,
  Activity,
  ShieldCheck,
  Printer,
  UserPlus,
  LayoutGrid,
  Award,
  Star,
  Briefcase,
  FileDown,
} from 'lucide-react';
import ExitsModule from '@/components/ExitsModule';
import SopModule from '@/components/sop/SopModule';
import SopDocument, { type SopDocId } from '@/components/sop/SopDocument';
import {
  CareerPathView,
} from '@/components/BerlianModules';

type MainMenuId =
  | 'hub'
  | 'employees'
  | 'attendance'
  | 'payroll'
  | 'performance'
  | 'development'
  | 'career'
  | 'coaching'
  | 'sops'
  | 'sanctions'
  | 'requests'
  | 'kru-portal'
  | 'permissions'
  | 'legal-docs'
  | 'outlets';

export default function AdminDashboard() {
  const [activeMenu, setActiveMenu] = useState<MainMenuId>('hub');
  const [activeSubTab, setActiveSubTab] = useState<string>('bento-cards');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Jumlah absen tablet yang menunggu tinjauan, untuk angka di menu Presensi
  const [reviewCount, setReviewCount] = useState(0);
  const refreshReviewCount = useCallback(() => {
    const role = getSessionUser()?.role;
    if (role !== 'SUPER_ADMIN' && role !== 'HR_ADMIN' && role !== 'STORE_MANAGER') return;
    apiFetch<unknown[]>('/attendance-review?status=NEEDS_REVIEW')
      .then((list) => setReviewCount(Array.isArray(list) ? list.length : 0))
      .catch(() => setReviewCount(0));
  }, []);
  useEffect(() => {
    refreshReviewCount();
  }, [refreshReviewCount]);

  // Pengajuan rekening gaji dari aplikasi kru yang menunggu HR
  const canReviewBank = ['SUPER_ADMIN', 'HR_ADMIN'].includes(getSessionUser()?.role ?? '');
  const [bankChangeCount, setBankChangeCount] = useState(0);
  const refreshBankChangeCount = useCallback(() => {
    if (!['SUPER_ADMIN', 'HR_ADMIN'].includes(getSessionUser()?.role ?? '')) return;
    apiFetch<unknown[]>('/bank-changes?status=PENDING')
      .then((list) => setBankChangeCount(Array.isArray(list) ? list.length : 0))
      .catch(() => setBankChangeCount(0));
  }, []);
  useEffect(() => {
    refreshBankChangeCount();
  }, [refreshBankChangeCount]);

  // Formulir data karyawan dari link publik yang menunggu HR
  const [registrationCount, setRegistrationCount] = useState(0);
  const refreshRegistrationCount = useCallback(() => {
    if (!['SUPER_ADMIN', 'HR_ADMIN'].includes(getSessionUser()?.role ?? '')) return;
    apiFetch<{ count: number }>('/registrations/pending-count')
      .then((r) => setRegistrationCount(r?.count ?? 0))
      .catch(() => setRegistrationCount(0));
  }, []);
  useEffect(() => {
    refreshRegistrationCount();
  }, [refreshRegistrationCount]);

  // States: Artikel Kepemimpinan (Leader Hub) & Kuis 10 Soal

  // States: Asesmen DISC Kepribadian (20 Soal Situasional Restoran)

  // Modal States
  const [reviewModalData, setReviewModalData] = useState<{ title: string; category: string; data: Record<string, any> } | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // State Interaktif Aplikasi Kru Resto (Portal Mobile Staf)
  const [kruActiveStaffId] = useState<string>('STF-01');

  // Time Clock State
  const [timeClockStatus] = useState<'not_clocked' | 'clocked_in'>('not_clocked');
  const [, setTimeClockLiveSeconds] = useState<number>(0);

  // Export PDF Report Modal State (Per Outlet & Filter Bulan dengan Nama-Nama Karyawan)
  const [isExportPdfModalOpen, setIsExportPdfModalOpen] = useState<boolean>(false);
  const [exportPdfOutlet, setExportPdfOutlet] = useState<string>('Cabang Senopati, Jaksel');
  const [exportPdfMonth, setExportPdfMonth] = useState<string>('Oktober 2026');
  const [exportPdfIncludeEmployeeDetails, setExportPdfIncludeEmployeeDetails] = useState<boolean>(true);

  const [, setCurrentTime] = useState<string>('');
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }) + ' WIB'
      );
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  // Live timer for Time Clock
  useEffect(() => {
    let interval: any = null;
    if (timeClockStatus === 'clocked_in') {
      interval = setInterval(() => {
        setTimeClockLiveSeconds((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [timeClockStatus]);

  // Full Roster & Payroll Directory per Outlet untuk Cetak PDF Resmi (Dinamis dari Master Data)
  const getExportPayrollDirectory = (): Record<
    string,
    {
      outletName: string;
      address: string;
      leader: string;
      supervisor: string;
      employees: {
        nik: string;
        name: string;
        position: string;
        department: string;
        daysWorked: number;
        baseSalary: number;
        mealAllowance: number;
        leaveIncentive: number;
        kasbonDeduction: number;
        stockFineDeduction?: number;
        penaltyDeduction: number;
        paymentMethod: string;
        bankAccount: string;
      }[];
    }
  > => {
    const result: Record<string, any> = {};
    outletsConfigList.forEach((outlet) => {
      const outletEmployees = employeesMasterList.filter(
        (emp) =>
          emp.outlet.toLowerCase().includes(outlet.name.toLowerCase()) ||
          outlet.name.toLowerCase().includes(emp.outlet.toLowerCase()) ||
          emp.outlet.toLowerCase().includes(outlet.city.toLowerCase())
      );
      result[outlet.name] = {
        outletName: outlet.name,
        address: outlet.address,
        leader: outlet.managerName || 'Store Manager',
        supervisor: 'Supervisor Operasional Area',
        employees: outletEmployees.map((emp) => ({
          nik: emp.id,
          name: emp.fullName,
          position: emp.positionTitle,
          department: emp.department,
          daysWorked: 30,
          baseSalary: emp.positionKey === 'koki' ? 3000000 : emp.positionKey === 'kasir' ? 2600000 : 2400000,
          mealAllowance: 600000,
          leaveIncentive: 0,
          kasbonDeduction: 0,
          stockFineDeduction: 0,
          penaltyDeduction: 0,
          paymentMethod: emp.paymentMethod,
          bankAccount: emp.accountNumber,
        })),
      };
    });
    return result;
  };

  const handleDownloadPayrollBudgetPdfFiltered = (
    selectedOutlet: string,
    selectedMonth: string,
    includeEmployeeDetails: boolean
  ) => {
    const exportPayrollDirectoryByOutlet = getExportPayrollDirectory();
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showToast('Pop-up browser terblokir. Harap izinkan pop-up untuk mencetak PDF laporan.');
      return;
    }
    const isAllOutlets = selectedOutlet === 'SEMUA';
    
    // Tentukan outlets to print
    const outletsToPrint = isAllOutlets
      ? Object.keys(exportPayrollDirectoryByOutlet)
      : [selectedOutlet];

    let grandTotalCrew = 0;
    let grandTotalBaseSalary = 0;
    let grandTotalMeal = 0;
    let grandTotalIncentive = 0;
    let grandTotalKasbon = 0;
    let grandTotalStockFine = 0;
    let grandTotalTHP = 0;

    outletsToPrint.forEach((key) => {
      const data = exportPayrollDirectoryByOutlet[key];
      if (data) {
        data.employees.forEach((emp) => {
          grandTotalCrew += 1;
          grandTotalBaseSalary += emp.baseSalary;
          grandTotalMeal += emp.mealAllowance;
          grandTotalIncentive += emp.leaveIncentive;
          grandTotalKasbon += emp.kasbonDeduction;
          const fine = emp.stockFineDeduction || 0;
          grandTotalStockFine += fine;
          grandTotalTHP += emp.baseSalary + emp.mealAllowance + emp.leaveIncentive - emp.kasbonDeduction - fine - emp.penaltyDeduction;
        });
      }
    });

    const activeOutletData = !isAllOutlets ? exportPayrollDirectoryByOutlet[selectedOutlet] : null;

    const htmlContent = `
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="utf-8" />
        <title>Laporan Payroll ${isAllOutlets ? 'Konsolidasi Seluruh Cabang' : activeOutletData?.outletName} - ${selectedMonth}</title>
        <style>
          @page {
            size: A4 landscape;
            margin: 12mm;
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #0f172a;
            margin: 0;
            padding: 15px;
            background: #ffffff;
            font-size: 10.5px;
            line-height: 1.4;
          }
          .header {
            border-bottom: 2.5px solid #0f172a;
            padding-bottom: 12px;
            margin-bottom: 16px;
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
          }
          .header-left {
            display: flex;
            align-items: center;
            gap: 14px;
          }
          .logo-badge {
            background: #0f172a;
            color: #f59e0b;
            font-weight: 900;
            font-size: 14px;
            padding: 8px 12px;
            border-radius: 8px;
            border: 1px solid #f59e0b;
            letter-spacing: 0.5px;
          }
          .title {
            font-size: 16px;
            font-weight: 900;
            color: #0f172a;
            margin: 0;
            text-transform: uppercase;
            letter-spacing: -0.2px;
          }
          .subtitle {
            font-size: 10.5px;
            color: #475569;
            margin-top: 2px;
          }
          .badge {
            background: #ecfdf5;
            color: #047857;
            padding: 4px 9px;
            border-radius: 6px;
            font-size: 9.5px;
            font-weight: 800;
            border: 1px solid #a7f3d0;
            display: inline-block;
          }
          .summary-grid {
            display: grid;
            grid-template-columns: repeat(5, 1fr);
            gap: 10px;
            margin-bottom: 16px;
          }
          .summary-card {
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 8px 10px;
          }
          .summary-card .label {
            font-size: 9px;
            color: #64748b;
            text-transform: uppercase;
            font-weight: 800;
          }
          .summary-card .value {
            font-size: 14px;
            font-weight: 900;
            color: #0f172a;
            margin-top: 2px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
            margin-bottom: 16px;
            font-size: 9.5px;
          }
          th {
            background: #f1f5f9;
            padding: 7px 8px;
            text-align: left;
            font-weight: 800;
            border-top: 1.5px solid #0f172a;
            border-bottom: 2px solid #94a3b8;
            color: #1e293b;
            font-size: 9px;
            text-transform: uppercase;
          }
          td {
            padding: 6px 8px;
            border-bottom: 1px solid #e2e8f0;
            color: #334155;
          }
          tr:nth-child(even) td {
            background: #fafafa;
          }
          .text-right {
            text-align: right;
          }
          .text-center {
            text-align: center;
          }
          .total-row td {
            background: #f1f5f9;
            font-weight: 900;
            border-top: 2px solid #0f172a;
            border-bottom: 2px solid #0f172a;
            color: #0f172a;
            font-size: 10px;
          }
          .sop-notice {
            background: #fffbeb;
            border: 1px solid #fef3c7;
            border-left: 4px solid #f59e0b;
            padding: 8px 12px;
            border-radius: 6px;
            margin-top: 12px;
            margin-bottom: 20px;
            font-size: 9px;
            color: #92400e;
            line-height: 1.5;
          }
          .footer {
            margin-top: 25px;
            display: flex;
            justify-content: space-between;
            page-break-inside: avoid;
          }
          .sig-box {
            text-align: center;
            width: 200px;
          }
          .sig-line {
            margin-top: 45px;
            border-top: 1px solid #0f172a;
            font-weight: 800;
            padding-top: 4px;
            font-size: 10px;
          }
          @media print {
            body { padding: 0; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <!-- Kop Surat Resmi Barokah Grup -->
        <div style="margin-bottom: 12px;">
          <img src="/kop-surat-barokah.jpg" style="width: 100%; height: auto; object-fit: contain; display: block; border-radius: 6px;" alt="Kop Surat Resmi Barokah Grup" />
        </div>

        <!-- Header -->
        <div class="header" style="margin-top: 8px;">
          <div class="header-left">
            <div>
              <h1 class="title">
                ${isAllOutlets ? 'LAPORAN REKAPITULASI PAYROLL KONSOLIDASI SELURUH CABANG' : `LAPORAN REKAPITULASI PAYROLL & KEHADIRAN:${activeOutletData?.outletName.toUpperCase()}`}
              </h1>
              <p class="subtitle">
                <strong>Unit:</strong> ${isAllOutlets ? 'Konsolidasi 4 Outlet Restoran (Senopati, Kelapa Gading, BSD, Bintaro)' : `${activeOutletData?.outletName} • ${activeOutletData?.address}`}
              </p>
              <p class="subtitle">
                <strong>Periode Cut-Off:</strong> 25 ${selectedMonth} • <strong>Penanggung Jawab:</strong> ${isAllOutlets ? 'Manajemen HQ Pusat' : activeOutletData?.leader}
              </p>
            </div>
          </div>
          <div style="text-align: right;">
            <span class="badge">STATUS: SIAP TRANSFER / SAH</span>
            <p class="subtitle" style="margin-top: 4px; font-size: 9px;">Dicetak: ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })} • Oleh Super Admin</p>
            <p class="subtitle" style="font-size: 8.5px; font-family: monospace;">DOC/BKN-PAY/${selectedMonth.replace(' ', '-').toUpperCase()}</p>
          </div>
        </div>

        <!-- KPI Summary Cards -->
        <div class="summary-grid">
          <div class="summary-card">
            <div class="label">Total Kru Terdaftar</div>
            <div class="value">${grandTotalCrew} Karyawan</div>
          </div>
          <div class="summary-card">
            <div class="label">Total Gaji Pokok</div>
            <div class="value">Rp ${grandTotalBaseSalary.toLocaleString('id-ID')}</div>
          </div>
          <div class="summary-card">
            <div class="label">Uang Makan (20k/hr)</div>
            <div class="value">Rp ${grandTotalMeal.toLocaleString('id-ID')}</div>
          </div>
          <div class="summary-card">
            <div class="label">Insentif Libur SOP</div>
            <div class="value" style="color: #059669;">+Rp ${grandTotalIncentive.toLocaleString('id-ID')}</div>
          </div>
          <div class="summary-card" style="background: #f0fdf4; border-color: #86efac;">
            <div class="label" style="color: #166534;">Total Gaji Bersih (THP)</div>
            <div class="value" style="color: #15803d;">Rp ${grandTotalTHP.toLocaleString('id-ID')}</div>
          </div>
        </div>

        ${isAllOutlets ? `
          <h3 style="font-size: 11px; font-weight: 800; margin: 12px 0 6px 0; color: #0f172a; text-transform: uppercase;">
            I. Rangkuman Beban Anggaran Payroll Konsolidasi Antar-Cabang Restoran
          </h3>
          <table>
            <thead>
              <tr>
                <th style="width: 25px;">No</th>
                <th>Nama Cabang Outlet</th>
                <th>Alamat Restoran</th>
                <th>Pimpinan Cabang</th>
                <th class="text-right">Kru</th>
                <th class="text-right">Gaji Pokok</th>
                <th class="text-right">Uang Makan</th>
                <th class="text-right">Insentif Libur</th>
                <th class="text-right">Pot. Kasbon</th>
                <th class="text-right" style="color: #b91c1c;">Pot. Denda Stok</th>
                <th class="text-right">Total Anggaran THP</th>
              </tr>
            </thead>
            <tbody>
              ${outletsToPrint.map((key, idx) => {
                const out = exportPayrollDirectoryByOutlet[key];
                const totalKru = out.employees.length;
                const gapok = out.employees.reduce((s, e) => s + e.baseSalary, 0);
                const makan = out.employees.reduce((s, e) => s + e.mealAllowance, 0);
                const insentif = out.employees.reduce((s, e) => s + e.leaveIncentive, 0);
                const kasbon = out.employees.reduce((s, e) => s + e.kasbonDeduction, 0);
                const dendaStok = out.employees.reduce((s, e) => s + (e.stockFineDeduction || 0), 0);
                const thp = gapok + makan + insentif - kasbon - dendaStok;
                return `
                  <tr>
                    <td class="text-center">${idx + 1}</td>
                    <td><b>${out.outletName}</b></td>
                    <td>${out.address}</td>
                    <td>${out.leader}</td>
                    <td class="text-right">${totalKru} Staf</td>
                    <td class="text-right">Rp ${gapok.toLocaleString('id-ID')}</td>
                    <td class="text-right">Rp ${makan.toLocaleString('id-ID')}</td>
                    <td class="text-right" style="color: #059669;">+Rp ${insentif.toLocaleString('id-ID')}</td>
                    <td class="text-right" style="color: #dc2626;">-Rp ${kasbon.toLocaleString('id-ID')}</td>
                    <td class="text-right" style="color: #b91c1c;">${dendaStok > 0 ? `-Rp ${dendaStok.toLocaleString('id-ID')}` : '-'}</td>
                    <td class="text-right" style="font-weight: 800; color: #047857;">Rp ${thp.toLocaleString('id-ID')}</td>
                  </tr>
                `;
              }).join('')}
              <tr class="total-row">
                <td colspan="4"><b>TOTAL KONSOLIDASI SELURUH 4 OUTLET RESTORAN</b></td>
                <td class="text-right"><b>${grandTotalCrew} Staf</b></td>
                <td class="text-right"><b>Rp ${grandTotalBaseSalary.toLocaleString('id-ID')}</b></td>
                <td class="text-right"><b>Rp ${grandTotalMeal.toLocaleString('id-ID')}</b></td>
                <td class="text-right" style="color: #059669;"><b>+Rp ${grandTotalIncentive.toLocaleString('id-ID')}</b></td>
                <td class="text-right" style="color: #dc2626;"><b>-Rp ${grandTotalKasbon.toLocaleString('id-ID')}</b></td>
                <td class="text-right" style="color: #b91c1c;"><b>${grandTotalStockFine > 0 ? `-Rp ${grandTotalStockFine.toLocaleString('id-ID')}` : '-'}</b></td>
                <td class="text-right" style="font-size: 11px; color: #047857;"><b>Rp ${grandTotalTHP.toLocaleString('id-ID')}</b></td>
              </tr>
            </tbody>
          </table>
        ` : ''}

        ${includeEmployeeDetails ? `
          <h3 style="font-size: 11px; font-weight: 800; margin: 16px 0 6px 0; color: #0f172a; text-transform: uppercase;">
            ${isAllOutlets ? 'II. Rincian Lengkap Daftar Nama-Nama Karyawan Seluruh Cabang' : 'Rincian Lengkap Daftar Nama-Nama Karyawan Cabang'}
          </h3>
          ${outletsToPrint.map((key) => {
            const out = exportPayrollDirectoryByOutlet[key];
            let subtotalGapok = 0;
            let subtotalMakan = 0;
            let subtotalInsentif = 0;
            let subtotalKasbon = 0;
            let subtotalStockFine = 0;
            let subtotalTHP = 0;

            return `
              <div style="margin-bottom: 20px; page-break-inside: avoid;">
                ${isAllOutlets ? `
                  <div style="background: #e2e8f0; padding: 6px 10px; font-weight: 800; font-size: 10px; border-radius: 4px; margin-top: 10px; display: flex; justify-content: space-between;">
                    <span>${out.outletName.toUpperCase()}:${out.address}</span>
                    <span>Pimpinan: ${out.leader} • ${out.employees.length} Kru</span>
                  </div>
                ` : ''}
                <table>
                  <thead>
                    <tr>
                      <th style="width: 22px;">No</th>
                      <th style="width: 55px;">NIK Staf</th>
                      <th style="width: 135px;">Nama Karyawan</th>
                      <th>Posisi / Station</th>
                      <th class="text-center" style="width: 42px;">Dinas</th>
                      <th class="text-right">Gaji Pokok</th>
                      <th class="text-right">Uang Makan</th>
                      <th class="text-right">Insentif Libur</th>
                      <th class="text-right">Pot. Kasbon</th>
                      <th class="text-right" style="color: #b91c1c;">Pot. Denda Stok</th>
                      <th class="text-right">Take Home Pay</th>
                      <th>Rekening / E-Wallet</th>
                      <th class="text-center" style="width: 55px;">Paraf</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${out.employees.map((emp, eIdx) => {
                      const fine = emp.stockFineDeduction || 0;
                      const empTHP = emp.baseSalary + emp.mealAllowance + emp.leaveIncentive - emp.kasbonDeduction - fine - emp.penaltyDeduction;
                      subtotalGapok += emp.baseSalary;
                      subtotalMakan += emp.mealAllowance;
                      subtotalInsentif += emp.leaveIncentive;
                      subtotalKasbon += emp.kasbonDeduction;
                      subtotalStockFine += fine;
                      subtotalTHP += empTHP;

                      return `
                        <tr>
                          <td class="text-center">${eIdx + 1}</td>
                          <td style="font-family: monospace; font-weight: bold;">${emp.nik}</td>
                          <td><b>${emp.name}</b></td>
                          <td>${emp.position}</td>
                          <td class="text-center">${emp.daysWorked} hr</td>
                          <td class="text-right">Rp ${emp.baseSalary.toLocaleString('id-ID')}</td>
                          <td class="text-right">Rp ${emp.mealAllowance.toLocaleString('id-ID')}</td>
                          <td class="text-right" style="color: ${emp.leaveIncentive > 0 ? '#059669' : '#64748b'}; font-weight: ${emp.leaveIncentive > 0 ? 'bold' : 'normal'};">
                            ${emp.leaveIncentive > 0 ? `+Rp ${emp.leaveIncentive.toLocaleString('id-ID')}` : '-'}
                          </td>
                          <td class="text-right" style="color: ${emp.kasbonDeduction > 0 ? '#dc2626' : '#64748b'}; font-weight: ${emp.kasbonDeduction > 0 ? 'bold' : 'normal'};">
                            ${emp.kasbonDeduction > 0 ? `-Rp ${emp.kasbonDeduction.toLocaleString('id-ID')}` : '-'}
                          </td>
                          <td class="text-right" style="color: ${fine > 0 ? '#b91c1c' : '#64748b'}; font-weight: ${fine > 0 ? 'bold' : 'normal'};">
                            ${fine > 0 ? `-Rp ${fine.toLocaleString('id-ID')}` : '-'}
                          </td>
                          <td class="text-right" style="font-weight: 800; color: #047857;">
                            Rp ${empTHP.toLocaleString('id-ID')}
                          </td>
                          <td style="font-size: 8.5px; font-family: monospace;">
                            ${emp.paymentMethod}: ${emp.bankAccount}
                          </td>
                          <td class="text-center" style="color: #94a3b8; font-size: 8px;">
                            [............]
                          </td>
                        </tr>
                      `;
                    }).join('')}
                    <tr class="total-row">
                      <td colspan="5"><b>SUBTOTAL ${out.outletName.toUpperCase()} (${out.employees.length} KRU)</b></td>
                      <td class="text-right"><b>Rp ${subtotalGapok.toLocaleString('id-ID')}</b></td>
                      <td class="text-right"><b>Rp ${subtotalMakan.toLocaleString('id-ID')}</b></td>
                      <td class="text-right" style="color: #059669;"><b>+Rp ${subtotalInsentif.toLocaleString('id-ID')}</b></td>
                      <td class="text-right" style="color: #dc2626;"><b>-Rp ${subtotalKasbon.toLocaleString('id-ID')}</b></td>
                      <td class="text-right" style="color: #b91c1c;"><b>${subtotalStockFine > 0 ? `-Rp ${subtotalStockFine.toLocaleString('id-ID')}` : '-'}</b></td>
                      <td class="text-right" style="color: #047857;"><b>Rp ${subtotalTHP.toLocaleString('id-ID')}</b></td>
                      <td colspan="2" style="font-size: 8.5px; color: #475569;">100% Rekening Valid</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            `;
          }).join('')}
        ` : ''}

        <!-- SOP Compliance Notice -->
        <div class="sop-notice">
          <strong>PENEGASAN KEPATUHAN SOP & REGULASI RESTORAN:</strong><br/>
          1. <strong>Insentif Hak Libur (SK No. 001/V/2025 Pasal 2.3):</strong> Staf yang memilih tidak mengambil jatah libur bulanan 2 hari diberikan kompensasi insentif tunai penuh Rp 75.000/hari (maks. Rp 150.000) yang telah digabungkan ke nominal THP di atas.<br/>
          2. <strong>Potongan Kasbon (SOP-HR-002):</strong> Potongan kasbon telah divalidasi tidak melebihi batas 50% gaji pokok dan diselaraskan dengan termin pencairan kasir outlet.<br/>
          3. <strong>Otoritas Approval:</strong> Dokumen ini merupakan bukti sah yang telah disetujui Direksi Finance & Owner Pusat untuk diteruskan ke proses kliring perbankan/e-wallet.
        </div>

        <!-- 3-Tier Official Signature Blocks -->
        <div class="footer">
          <div class="sig-box">
            <p style="font-size: 9.5px; margin-bottom: 2px; color: #64748b;">Dibuat & Dihitung Oleh:</p>
            <div class="sig-line">
              Petugas HRD &amp; Payroll HQ<br/>
              <span style="font-weight: normal; color: #64748b; font-size: 9px;">Pusat Administrasi Barokah Grup</span>
            </div>
          </div>
          <div class="sig-box">
            <p style="font-size: 9.5px; margin-bottom: 2px; color: #64748b;">Diketahui & Diverifikasi:</p>
            <div class="sig-line">
              ${isAllOutlets ? 'Para Kepala Cabang Resto' : activeOutletData?.leader}<br/>
              <span style="font-weight: normal; color: #64748b; font-size: 9px;">Pimpinan Operasional Cabang</span>
            </div>
          </div>
          <div class="sig-box">
            <p style="font-size: 9.5px; margin-bottom: 2px; color: #64748b;">Disetujui Sah (ACC Final):</p>
            <div class="sig-line">
              Owner / Direktur Utama<br/>
              <span style="font-weight: normal; color: #047857; font-size: 9px; font-weight: bold;">Super Admin (PT Barokah Kuliner)</span>
            </div>
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 500);
          };
        </script>
      </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(htmlContent);
    printWindow.document.close();
    showToast(`Dokumen Resmi Payroll ${isAllOutlets ? 'Semua Cabang' : activeOutletData?.outletName} (${selectedMonth}) siap dicetak / disimpan PDF!`);
  };



  // =========================================================================
  // SISTEM ALARM PENGINGAT WAKTU SHOLAT OTOMATIS BERBASIS LOKASI OUTLET
  // =========================================================================
  type PrayerKey = 'shubuh' | 'dzuhur' | 'ashar' | 'maghrib' | 'isya';

  interface OutletPrayerSchedule {
    shubuh: string;
    dzuhur: string;
    ashar: string;
    maghrib: string;
    isya: string;
    timezone: string;
  }

  interface PrayerAlarmInfo {
    active: boolean;
    type: 'PRE_10_MIN' | 'ADHAN';
    prayerKey: PrayerKey;
    prayerLabel: string;
    prayerTime: string;
    outletName: string;
    cityLabel: string;
    soundMuted: boolean;
  }

  const getPrayerTimesByOutlet = (outletNameOrCity: string): { schedule: OutletPrayerSchedule; cityLabel: string } => {
    const lower = (outletNameOrCity || '').toLowerCase();
    if (lower.includes('tebing') || lower.includes('medan') || lower.includes('sumut')) {
      return {
        schedule: { shubuh: '04:58', dzuhur: '12:18', ashar: '15:32', maghrib: '18:22', isya: '19:31', timezone: 'WIB' },
        cityLabel: 'Tebing Tinggi (Sumut)',
      };
    }
    if (lower.includes('surabaya') || lower.includes('jatim')) {
      return {
        schedule: { shubuh: '04:06', dzuhur: '11:27', ashar: '14:40', maghrib: '17:33', isya: '18:43', timezone: 'WIB' },
        cityLabel: 'Surabaya (Jawa Timur)',
      };
    }
    if (lower.includes('bali') || lower.includes('denpasar')) {
      return {
        schedule: { shubuh: '04:55', dzuhur: '12:15', ashar: '15:28', maghrib: '18:21', isya: '19:32', timezone: 'WITA' },
        cityLabel: 'Denpasar (Bali)',
      };
    }
    if (lower.includes('makassar') || lower.includes('sulsel')) {
      return {
        schedule: { shubuh: '04:38', dzuhur: '11:58', ashar: '15:12', maghrib: '18:04', isya: '19:14', timezone: 'WITA' },
        cityLabel: 'Makassar (Sulawesi Selatan)',
      };
    }
    if (lower.includes('bandung') || lower.includes('jabar')) {
      return {
        schedule: { shubuh: '04:30', dzuhur: '11:48', ashar: '15:02', maghrib: '17:54', isya: '19:04', timezone: 'WIB' },
        cityLabel: 'Bandung (Jawa Barat)',
      };
    }
    // Default DKI Jakarta / Jabodetabek (Senopati, PIK, dll)
    return {
      schedule: { shubuh: '04:32', dzuhur: '11:51', ashar: '15:04', maghrib: '17:56', isya: '19:06', timezone: 'WIB' },
      cityLabel: 'DKI Jakarta & Sekitarnya',
    };
  };

  const playPrayerChime = (type: 'PRE_10_MIN' | 'ADHAN') => {
    if (typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (type === 'PRE_10_MIN') {
        const notes = [659.25, 830.61, 987.77];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.28);
          gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.28);
          gain.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + idx * 0.28 + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.28 + 0.5);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.28);
          osc.stop(ctx.currentTime + idx * 0.28 + 0.6);
        });
      } else {
        const adhanNotes = [
          { f: 440.0, d: 0.5, t: 0.0 },
          { f: 554.37, d: 0.6, t: 0.5 },
          { f: 659.25, d: 1.1, t: 1.1 },
          { f: 554.37, d: 0.7, t: 2.2 },
          { f: 440.0, d: 1.3, t: 2.9 },
        ];
        adhanNotes.forEach((n) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(n.f, ctx.currentTime + n.t);
          gain.gain.setValueAtTime(0.001, ctx.currentTime + n.t);
          gain.gain.exponentialRampToValueAtTime(0.32, ctx.currentTime + n.t + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + n.t + n.d);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + n.t);
          osc.stop(ctx.currentTime + n.t + n.d + 0.1);
        });
      }
    } catch {
      // Audio might be silenced by browser policy
    }
  };

  const [prayerAlarmState, setPrayerAlarmState] = useState<PrayerAlarmInfo | null>(null);
  const [prayerSoundMuted, setPrayerSoundMuted] = useState<boolean>(false);
  const [kruPrayerTurnActive, setKruPrayerTurnActive] = useState<boolean>(false);
  const [, setKruPrayerTurnMinutesRemaining] = useState<number>(15);
  const [, setKruPrayerTurnCurrentName] = useState<string>('Dzuhur');
  const lastTriggeredPrayerRef = useRef<string>('');

  // Countdown Timer Giliran Sholat (15 Menit)
  useEffect(() => {
    let intv: NodeJS.Timeout | null = null;
    if (kruPrayerTurnActive) {
      intv = setInterval(() => {
        setKruPrayerTurnMinutesRemaining((prev) => {
          if (prev <= 1) {
            setKruPrayerTurnActive(false);
            showToast('Waktu giliran sholat selesai (15 Menit). Silakan kembali ke station dan infokan rekan berikutnya!');
            return 15;
          }
          return prev - 1;
        });
      }, 60000);
    }
    return () => {
      if (intv) clearInterval(intv);
    };
  }, [kruPrayerTurnActive]);

  const [survey360StaffResponses] = useState<Record<string, {
    completed: boolean;
    averageScore: number;
    respondentsCount: number;
    peerScore: number;
    supervisorScore: number;
    selfScore: number;
    scoresBreakdown: number[];
    anonymousNotes: string[];
  }>>({});

  // Staff Payroll Data (Terintegrasi SOP Libur 001/V/2025 & Struktur Gaji 2026)
  interface PayrollStaffItem {
    id: string;
    name: string;
    nik: string;
    outlet: string;
    positionKey: string;
    positionTitle: string;
    tenureStatus: 'MAGANG_3_HARI' | 'UNDER_3_MONTHS' | 'OVER_3_MONTHS' | 'SENIOR_6_MONTHS';
    monthsWorked?: number; // Total masa kerja dalam bulan untuk kalkulasi Tunjangan Lama Bekerja (SOP-HR-005)
    customBaseSalary?: number; // Input langsung/custom Gaji Pokok karyawan (jika kosong, pakai rumus otomatis)
    customMealAllowance?: number; // Input langsung/custom Uang Makan karyawan
    customOvertime?: number; // Input langsung/custom Lembur karyawan
    customPositionAllowance?: number; // Input langsung/custom Tunjangan Jabatan karyawan
    isMarried: boolean;
    daysWorked: number;
    unusedOffDays: number; // SOP Pasal 2.3: Rp 75.000/hari tidak diambil (maks. Rp 150.000/bln)
    offViolationPenalty: number; // SOP-HR-003: Weekend Rp 200rb, Libur Nas (Peak Season) Rp 250rb, Mendadak <H-3 Rp 50rb, Izin Habis Rp 15rb/25rb
    stockFineDeduction: number; // Potongan denda selisih stok / opname bahan baku resto (input manual)
    unpaidLeaveDays?: number; // SOP-HR-006: Jumlah hari cuti tidak dibayar (Melahirkan 27h, Keguguran 11h, Duka 4h, Nikah/Cerai 2h, Umroh 14h)
    annualLeaveDays?: number; // SOP-HR-007: Jumlah hari cuti tahunan berjenjang yang diambil (Upah Terhitung 100% Gaji Pokok)
    halfDayLeaveDays?: number; // SOP Bab 5: Jumlah hari izin pulang setengah hari (>50% weekday: uang makan & lembur ditiadakan)
    halfDayPenalties?: number; // SOP Bab 5: Denda izin 1/2 hari (Weekend 25%-50% = Rp 100k, Weekend <25% = Rp 200k)
    kasbonDeduction: number;
    penaltyDeduction: number;
    bonusAdjustment: number;
    kpiScore?: number;
    kpiGrade?: 'A' | 'B' | 'C' | 'D';
    kpiIncentive?: number; // Insentif KPI Grade A: Rp 100.000, Grade B/C/D = Rp 0
    paymentStatus: 'SIAP_TRANSFER' | 'SUDAH_DIBAYAR' | 'PENDING_REVIEW' | 'GAJI_TERTUNDA' | 'HANGUS_RESIGN_SEPIHAK';
  }

  const initialPayrollStaffList: PayrollStaffItem[] = [];

  const [payrollStaffList, setPayrollStaffList] = useState<PayrollStaffItem[]>(initialPayrollStaffList);
  const hasLoadedPayrollRef = useRef(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('hris_payroll_staff_list');
      if (saved) {
        setPayrollStaffList(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Error loading payrollStaffList:', e);
    }
    hasLoadedPayrollRef.current = true;
  }, []);

  useEffect(() => {
    if (!hasLoadedPayrollRef.current) return;
    try {
      localStorage.setItem('hris_payroll_staff_list', JSON.stringify(payrollStaffList));
    } catch (e) {
      console.error('Error saving payrollStaffList:', e);
    }
  }, [payrollStaffList]);

  interface KruDirectoryStaffItem {
    id: string;
    name: string;
    nik: string;
    role: string;
    department: string;
    outlet: string;
    shift: string;
    breakSlot: string;
    breakStatus: string;
    clockInTime: string;
    clockInStatus: string;
    positionKey: string;
    tenureStatus: 'MAGANG_3_HARI' | 'UNDER_3_MONTHS' | 'OVER_3_MONTHS' | 'SENIOR_6_MONTHS';
    isMarried: boolean;
    kasbonLimit: number;
    avatar: string;
    phone: string;
    device: string;
    joinDate: string;
  }

  // ==============================================================
  // MASTER DATA KARYAWAN & SINKRONISASI DATABASE POSTGRESQL
  // ==============================================================
  interface EmployeeMaster {
    id: string; // EMP-001
    nikKtp: string;
    fullName: string;
    nickname: string;
    birthPlace: string;
    birthDate: string; // YYYY-MM-DD
    gender: 'Laki-laki' | 'Perempuan';
    religion: string;
    phone: string;
    addressKtp: string;
    addressDomisili: string;

    // Penempatan Resto
    outlet: string;
    department: 'Produksi (Kitchen BOH)' | 'Layanan (Service FOH)' | 'Kasir & Billing';
    positionKey: 'koki' | 'kasir' | 'waiters' | 'helper' | 'kepalaProduksi' | 'kepalaCabang';
    positionTitle: string;
    stationKey: 'koki' | 'kasir' | 'waiters' | 'pic';
    joinDate: string; // YYYY-MM-DD
    mutationHistory?: Array<{
      date: string;
      fromOutlet: string;
      toOutlet: string;
      reason: string;
      skNumber: string;
      newRole?: string;
    }>;

    // Payroll & Keuangan
    isMarried: boolean;
    paymentMethod: 'BANK' | 'E_WALLET';
    bankOrWalletProvider: string;
    accountNumber: string;
    accountHolderName: string;

    // Kontak Darurat
    emergencyName: string;
    emergencyRelation: 'Orang Tua' | 'Pasangan' | 'Saudara Kandung' | 'Lainnya';
    emergencyPhone: string;

    // Dokumen & Status
    avatar: string;
    hasKtpFile: boolean;
    hasKkFile: boolean;
    hasContractFile: boolean;
    faceEnrolled: boolean;
    source: 'WEB_ADMIN' | 'EXCEL_IMPORT' | 'ANDROID_APP';
  }

  // Helper Menghitung Masa Kerja Otomatis & Kategori Gaji 2026
  // Helper Menghitung Masa Kerja Otomatis & Kategori Gaji 2026 (SOP-HR-005)
  const calculateTenure = (joinDateStr: string): {
    years: number;
    months: number;
    days: number;
    totalMonths: number;
    text: string;
    category: 'MAGANG_3_HARI' | 'UNDER_3_MONTHS' | 'OVER_3_MONTHS' | 'SENIOR_6_MONTHS';
    categoryLabel: string;
    tenureAllowance: number;
    tenureAllowanceLabel: string;
  } => {
    if (!joinDateStr) {
      return {
        years: 0,
        months: 0,
        days: 0,
        totalMonths: 0,
        text: '-',
        category: 'UNDER_3_MONTHS',
        categoryLabel: 'Probation (< 3 Bulan)',
        tenureAllowance: 0,
        tenureAllowanceLabel: 'Rp 0 (Masa Kerja ≤ 6 Bulan)',
      };
    }
    const joinDate = new Date(joinDateStr);
    const today = new Date('2026-10-17');
    if (isNaN(joinDate.getTime())) {
      return {
        years: 0,
        months: 0,
        days: 0,
        totalMonths: 0,
        text: '-',
        category: 'UNDER_3_MONTHS',
        categoryLabel: 'Probation (< 3 Bulan)',
        tenureAllowance: 0,
        tenureAllowanceLabel: 'Rp 0 (Masa Kerja ≤ 6 Bulan)',
      };
    }

    const diffTime = today.getTime() - joinDate.getTime();
    const diffDaysTotal = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    let years = today.getFullYear() - joinDate.getFullYear();
    let months = today.getMonth() - joinDate.getMonth();
    let days = today.getDate() - joinDate.getDate();

    if (days < 0) {
      months--;
      const prevMonthLastDay = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
      days += prevMonthLastDay;
    }
    if (months < 0) {
      years--;
      months += 12;
    }

    let text = '';
    if (years > 0) text += `${years} Thn `;
    if (months > 0) text += `${months} Bln `;
    text += `${Math.max(0, days)} Hari`;

    const totalMonths = Math.max(0, years * 12 + months);

    let category: 'MAGANG_3_HARI' | 'UNDER_3_MONTHS' | 'OVER_3_MONTHS' | 'SENIOR_6_MONTHS' = 'OVER_3_MONTHS';
    let categoryLabel = 'Karyawan Tetap (> 3 Bulan)';

    if (diffDaysTotal <= 3) {
      category = 'MAGANG_3_HARI';
      categoryLabel = 'Magang Training (1-3 Hari)';
    } else if (diffDaysTotal < 90) {
      category = 'UNDER_3_MONTHS';
      categoryLabel = 'Probation (< 3 Bulan)';
    } else if (diffDaysTotal < 180) {
      category = 'OVER_3_MONTHS';
      categoryLabel = 'Karyawan Tetap (> 3 Bulan)';
    } else {
      category = 'SENIOR_6_MONTHS';
      categoryLabel = 'Senior (> 6 Bulan) +Tunjangan';
    }

    // SOP-HR-005 Tunjangan Lama Bekerja
    let tenureAllowance = 0;
    let tenureAllowanceLabel = 'Rp 0 (Masa Kerja ≤ 6 Bulan)';

    if (totalMonths >= 7 && totalMonths <= 12) {
      tenureAllowance = 100000;
      tenureAllowanceLabel = '+Rp 100.000 / bln (SOP-HR-005: Bln 7-12)';
    } else if (totalMonths >= 13 && totalMonths <= 18) {
      tenureAllowance = 200000;
      tenureAllowanceLabel = '+Rp 200.000 / bln (SOP-HR-005: Bln 13-18)';
    } else if (totalMonths >= 19 && totalMonths <= 24) {
      tenureAllowance = 250000;
      tenureAllowanceLabel = '+Rp 250.000 / bln (SOP-HR-005: Bln 19-24)';
    } else if (totalMonths >= 25) {
      const extraSteps = Math.floor((totalMonths - 19) / 6) + 1;
      tenureAllowance = 200000 + (extraSteps * 50000);
      tenureAllowanceLabel = `+Rp ${tenureAllowance.toLocaleString('id-ID')} / bln (SOP-HR-005: Bln ${totalMonths})`;
    }

    return {
      years,
      months,
      days,
      totalMonths,
      text: text.trim(),
      category,
      categoryLabel,
      tenureAllowance,
      tenureAllowanceLabel,
    };
  };

  const initialEmployeesMaster: EmployeeMaster[] = [];
  const [employeesMasterList, setEmployeesMasterList] = useState<EmployeeMaster[]>(initialEmployeesMaster);

  // Integrasi Backend API (sesi dibuat di halaman login, dicek oleh AuthGuard)
  const [, setIsBackendConnected] = useState<boolean>(false);
  const [, setBackendToken] = useState<string>('');

  // Data karyawan hanya dari backend (tidak lagi disimpan di browser)
  const reloadEmployees = useCallback(async () => {
    const token = getToken() || '';
    setBackendToken(token);
    if (!token) return;
    try {
      const empRes = await fetch(`${BACKEND_API}/employees`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!empRes.ok) return;
      const empData = await empRes.json();
      setIsBackendConnected(true);
      // Karyawan nonaktif tidak ditampilkan di daftar aktif
      const mapped: EmployeeMaster[] = empData.filter((e: any) => e.user?.isActive !== false).map((e: any) => ({
        id: e.nik || e.id,
        nikKtp: e.nik || '',
        fullName: e.fullName || '',
        nickname: (e.fullName || '').split(' ')[0],
        birthPlace: 'Kota',
        birthDate: e.birthDate ? new Date(e.birthDate).toISOString().split('T')[0] : '2000-01-01',
        gender: (e.gender || 'Laki-laki') as any,
        religion: 'Islam',
        phone: e.phone || '',
        addressKtp: e.address || '',
        addressDomisili: e.address || '',
        outlet: e.outlet?.name || '-',
        department: (e.position?.department?.name || 'Produksi (Kitchen BOH)') as any,
        positionKey: (e.position?.title?.toLowerCase().includes('cook') ? 'koki' : 'waiters') as any,
        positionTitle: e.position?.title || 'Staf Resto',
        stationKey: 'koki',
        joinDate: e.joinDate ? new Date(e.joinDate).toISOString().split('T')[0] : '2026-01-01',
        isMarried: false,
        paymentMethod: 'BANK',
        bankOrWalletProvider: e.bankName || 'BCA',
        accountNumber: e.bankAccountNumber || '',
        accountHolderName: e.bankAccountHolder || e.fullName || '',
        emergencyName: 'Keluarga',
        emergencyRelation: 'Orang Tua',
        emergencyPhone: e.phone || '',
        avatar: (e.fullName || 'ST').slice(0, 2).toUpperCase(),
        hasKtpFile: true,
        hasKkFile: false,
        hasContractFile: true,
        faceEnrolled: true,
        source: 'WEB_ADMIN',
      }));
      setEmployeesMasterList(mapped);
    } catch (err) {
      console.warn('Backend tidak bisa dihubungi:', err);
    }
  }, []);

  useEffect(() => {
    reloadEmployees();
  }, [reloadEmployees]);

  // Kru Directory yang Diturunkan Secara Dinamis dari Data Riil Karyawan
  const kruStaffDirectory: KruDirectoryStaffItem[] = employeesMasterList.map((emp) => ({
    id: emp.id,
    name: emp.fullName,
    nik: emp.id,
    role: emp.positionTitle,
    department: emp.department,
    outlet: emp.outlet,
    shift: 'Shift Reguler Resto',
    breakSlot: 'Kloter Istirahat',
    breakStatus: 'Standby di Station',
    clockInTime: '-',
    clockInStatus: 'BELUM_ABSEN',
    positionKey: emp.positionKey,
    tenureStatus: 'OVER_3_MONTHS' as const,
    isMarried: emp.isMarried,
    kasbonLimit: 1500000,
    avatar: emp.avatar || emp.fullName.slice(0, 2).toUpperCase(),
    phone: emp.phone,
    device: 'Android Smartphone',
    joinDate: emp.joinDate,
  }));

  // Multi-Outlet Filter Data & Full Configuration (SOP Barokah Grup 2026)
  interface OutletConfig {
    id: string;
    name: string;
    unitBrand: 'Ayam Bakar Surabaya' | 'Pecel Lele Pak Haji' | 'Ayam Pecak 2001 Seafood' | 'Unit Lain';
    address: string;
    city: string;
    cutoffDate: number; // Tanggal Tutup Buku (Cut-off Payroll) - Input Manual
    paydayDate: number; // Tanggal Gajian (Payday) - Input Manual
    dailyKasbonMaxCashout: number; // Batas kas keluar kasbon harian per outlet (Rp 500.000)
    managerName: string;
    totalStaff: number;
    operatingHoursWeekday?: string; // Jam Operasional Weekday (Input Manual)
    operatingHoursWeekend?: string; // Jam Operasional Weekend & Libur Nasional (Input Manual)
    closingHours?: string; // Jam Selesai Closing & Pembersihan (Input Manual)
    operatingHours: string; // Teks ringkasan jam operasional
    workHours: string; // Jam Kerja Staf (Input Manual)
    breakHours: number; // Durasi Istirahat Resmi (Jam)
    overtimeScheme: string; // Skema Lembur Resmi Cabang
    maxDailyOffQuota: number; // SOP: <8 karyawan = 1 orang/hari, >=8 karyawan = 2 orang/hari
  }

  const initialOutletsConfig: OutletConfig[] = [];
  const [outletsConfigList, setOutletsConfigList] = useState<OutletConfig[]>(initialOutletsConfig);

  const hasLoadedOutletsRef = useRef(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem('hris_outlets_config');
      if (saved) {
        setOutletsConfigList(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Error loading outlets config:', e);
    }
    hasLoadedOutletsRef.current = true;
  }, []);

  useEffect(() => {
    if (hasLoadedOutletsRef.current) {
      try {
        localStorage.setItem('hris_outlets_config', JSON.stringify(outletsConfigList));
      } catch (e) {
        console.error('Error saving outlets config:', e);
      }
    }
  }, [outletsConfigList]);

  // Definisi Menu Sidebar & Sub-Tab Masing-Masing
  const menuConfig: Record<
    MainMenuId,
    {
      title: string;
      icon: React.ElementType;
      badge?: string;
      subTabs: { id: string; label: string; badge?: number }[];
    }
  > = {
    hub: {
      title: 'Dasbor',
      icon: LayoutGrid,
      subTabs: [
        { id: 'bento-cards', label: 'Ringkasan' },
      ],
    },
    employees: {
      title: 'Data Karyawan',
      icon: Users,
      subTabs: [
        { id: 'employee-list', label: 'Daftar Karyawan' },
        ...(canReviewBank
          ? [
              { id: 'registrations', label: 'Formulir Masuk', badge: registrationCount },
              { id: 'bank-changes', label: 'Perubahan Rekening', badge: bankChangeCount },
            ]
          : []),
        { id: 'resignation-exit', label: 'Karyawan Keluar' },
      ],
    },
    attendance: {
      title: 'Presensi & Shift',
      icon: Clock,
      subTabs: [
        { id: 'daily-timesheet', label: 'Presensi Harian' },
        { id: 'work-schedule', label: 'Jadwal Kerja' },
        { id: 'attendance-review', label: 'Perlu ditinjau', badge: reviewCount },
        { id: 'attendance-corrections', label: 'Koreksi Absen' },
      ],
    },
    payroll: {
      title: 'Penggajian',
      icon: Wallet,
      subTabs: [
        { id: 'payroll-calc', label: 'Hitung Gaji' },
        { id: 'salary-structure', label: 'Aturan Gaji' },
      ],
    },
    performance: {
      title: 'Penilaian Kinerja',
      icon: TrendingUp,
      subTabs: [
        { id: 'kpi-matrix', label: 'KPI Kru' },
        { id: 'spv-inspections', label: 'Sidak SPV' },
      ],
    },
    development: {
      title: 'Pelatihan',
      icon: GraduationCap,
      subTabs: [
        { id: 'training-lms', label: 'Materi' },
        { id: 'weekly-quizzes', label: 'Kuis Mingguan' },
        { id: 'certification-tracker', label: 'Sertifikasi' },
        { id: 'training-schedules', label: 'Jadwal Pelatihan' },
        { id: 'survey-360', label: 'Evaluasi 360°' },
      ],
    },
    career: {
      title: 'Jenjang Karier',
      icon: Briefcase,
      subTabs: [
        { id: 'career-ladder', label: 'Jenjang Karier' },
      ],
    },
    coaching: {
      title: 'Pendampingan',
      icon: Sparkles,
      subTabs: [
        { id: 'coaching-list', label: 'Sesi Pendampingan' },
      ],
    },
    sops: {
      title: 'SOP',
      icon: FileCheck2,
      subTabs: [
        { id: 'ai-sop-generator', label: 'Template SOP' },
        { id: 'sop-library', label: 'Resep & Standar Menu' },
        { id: 'daily-store-reports', label: 'Laporan Harian Cabang' },
        { id: 'hygiene-rules', label: 'Higiene & Sanitasi' },
        { id: 'signatures', label: 'Tanda Tangan SOP' },
      ],
    },
    sanctions: {
      title: 'Kedisiplinan & SP',
      icon: ShieldAlert,
      subTabs: [
        { id: 'active-sp', label: 'Surat Peringatan' },
      ],
    },
    requests: {
      title: 'Persetujuan',
      icon: CalendarDays,
      subTabs: [
        { id: 'leave-requests', label: 'Pengajuan Kru' },
      ],
    },
    'kru-portal': {
      title: 'Aplikasi Kru',
      icon: Smartphone,
      subTabs: [
        { id: 'kru-app', label: 'Aplikasi HP' },
      ],
    },
    permissions: {
      title: 'Hak Akses',
      icon: ShieldCheck,
      subTabs: [
        { id: 'matrix-roles', label: 'Matriks Peran' },
        { id: 'user-assignment', label: 'Penugasan Peran' },
      ],
    },
    'legal-docs': {
      title: 'Surat & Kontrak',
      icon: FileText,
      subTabs: [
        { id: 'sk-list', label: 'Surat Keputusan' },
        { id: 'contract-list', label: 'Kontrak Kerja' },
        { id: 'edaran-list', label: 'Surat Edaran' },
        { id: 'generate-doc', label: 'Buat Surat' },
        { id: 'template-library', label: 'Klausul Baku' },
      ],
    },
    outlets: {
      title: 'Cabang',
      icon: Building2,
      subTabs: [
        { id: 'outlet-master', label: 'Daftar Cabang' },
      ],
    },
  };

  const handleMenuChange = (menuId: MainMenuId) => {
    setActiveMenu(menuId);
    setActiveSubTab(menuConfig[menuId].subTabs[0].id);
  };

  // Menu samping di halaman lain dan tautan notifikasi membuka /?menu=<id>[&tab=<sub-tab>]
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const menu = params.get('menu');
    if (menu && menu in menuConfig) {
      handleMenuChange(menu as MainMenuId);
      const tab = params.get('tab');
      if (tab && menuConfig[menu as MainMenuId].subTabs.some((t) => t.id === tab)) setActiveSubTab(tab);
      window.history.replaceState(null, '', '/');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Master Data Dokumen SOP Resmi Barokah Grup (SOP-001 s/d SOP-008)
  // Naskah SOP resmi yang sedang dibuka (dari menu SOP atau Persetujuan)
  const [openSopDoc, setOpenSopDoc] = useState<SopDocId | null>(null);
  const [isAiSopModalOpen, setIsAiSopModalOpen] = useState<boolean>(false);


  // =========================================================
  // MODUL DATA KARYAWAN RESTO (MASTER SDM)
  // Perhitungan Otomatis: Usia & Lama Bekerja
  // Pembayaran: Bank & E-Wallet (GoPay, OVO, DANA, ShopeePay, LinkAja)
  // =========================================================

  // Master Data Karyawan (EmployeeMaster & State) telah didefinisikan di level teratas komponen.

  // =========================================================
  // SISTEM RAPOR KARYAWAN BERKALA (PERFORMANCE SCORECARD)
  // =========================================================
  interface EmployeeReportCard {
    employeeId: string;
    employeeName: string;
    positionTitle: string;
    outlet: string;
    period: string;
    evaluatorName: string;
    evaluationDate: string;
    docNumber: string;

    // 1. Kedisiplinan & Presensi (Bobot 20%)
    attendanceScore: number;
    attendanceNotes: string;
    attendanceDetails: {
      presenceRate: string;
      lateMinutes: number;
      alphaDays: number;
      breakCompliance: string;
    };

    // 2. Kepatuhan SOP & Kebersihan (Bobot 20%)
    sopScore: number;
    sopNotes: string;
    sopDetails: {
      grooming: string;
      haccpSanitation: string;
      foodWasteEfficiency: string;
    };

    // 3. Pelayanan & Hospitality (Bobot 15%)
    hospitalityScore: number;
    hospitalityNotes: string;
    hospitalityDetails: {
      guestRating: string;
      discProfile: string;
      teamCooperation: string;
    };

    // 4. Inisiatif & Kecepatan Output (Bobot 15%)
    competencyScore: number;
    competencyNotes: string;
    competencyDetails: {
      speedOfService: string;
      upsellTarget: string;
      recipeConsistency: string;
    };

    // 5. Knowledge, Training & Hasil Kuis LMS (Bobot 15%)
    knowledgeScore: number;
    knowledgeNotes: string;
    knowledgeDetails: {
      trainingCompletionRate: string;
      quizAverageScore: number;
      completedModulesCount: number;
      totalAssignedModules: number;
      latestQuizPassed: string;
    };

    // 6. Rekam Jejak Disiplin (Bobot 15%)
    disciplineScore: number;
    disciplineNotes: string;
    disciplineDetails: {
      spCount: number;
      penaltyCount: number;
      awardsCount: number;
    };

    // Nilai Akhir & Rekomendasi
    totalScore: number;
    grade: 'A' | 'B+' | 'B' | 'C' | 'D';
    gradeLabel: string;
    recommendation: 'PROMOSI_LEADER' | 'PERPANJANG_PKWT' | 'PEMBINAAN_RETRAINING' | 'TIDAK_DIPERPANJANG';
    recommendationLabel: string;
    evaluatorFeedback: string;
    developmentPlan: string;
  }

  const initialEmployeesReportCards: Record<string, EmployeeReportCard> = {};

  const [employeesReportCards, setEmployeesReportCards] = useState<Record<string, EmployeeReportCard>>(initialEmployeesReportCards);
  const [selectedReportCardEmp, setSelectedReportCardEmp] = useState<EmployeeMaster | null>(null);
  const [isEditReportCardModalOpen, setIsEditReportCardModalOpen] = useState<boolean>(false);
  const [editingReportCardData, setEditingReportCardData] = useState<EmployeeReportCard | null>(null);

  const calculateReportCardFinal = (
    att: number,
    sop: number,
    hosp: number,
    comp: number,
    disc: number,
    know: number = 90
  ): { totalScore: number; grade: 'A' | 'B+' | 'B' | 'C' | 'D'; gradeLabel: string } => {
    // 6 Pilar Terpadu Rapor (Total Bobot 100%):
    // 1. Presensi (20%) + 2. SOP (20%) + 3. Hospitality (15%) + 4. Output (15%) + 5. Knowledge (15%) + 6. Disiplin (15%) = 100%
    const total = Math.round((att * 0.20 + sop * 0.20 + hosp * 0.15 + comp * 0.15 + know * 0.15 + disc * 0.15) * 10) / 10;
    let grade: 'A' | 'B+' | 'B' | 'C' | 'D' = 'B';
    let gradeLabel = 'Baik (Good)';

    if (total >= 92) {
      grade = 'A';
      gradeLabel = 'Sangat Memuaskan (Exemplary)';
    } else if (total >= 85) {
      grade = 'B+';
      gradeLabel = 'Memuaskan (Superior)';
    } else if (total >= 75) {
      grade = 'B';
      gradeLabel = 'Baik (Competent)';
    } else if (total >= 65) {
      grade = 'C';
      gradeLabel = 'Cukup / Perlu Pembinaan';
    } else {
      grade = 'D';
      gradeLabel = 'Kurang / Di Bawah Standar';
    }

    return { totalScore: total, grade, gradeLabel };
  };

  const getEmployeeReportCard = (emp: EmployeeMaster): EmployeeReportCard => {
    if (employeesReportCards[emp.id]) {
      return employeesReportCards[emp.id];
    }
    const tenureData = calculateTenure(emp.joinDate);
    const isSenior = tenureData.category === 'SENIOR_6_MONTHS';
    const score = isSenior ? 91.5 : 85.0;
    const grade = isSenior ? 'A' : 'B+';
    const gradeLabel = isSenior ? 'Sangat Memuaskan (Exemplary)' : 'Memuaskan (Superior)';

    return {
      employeeId: emp.id,
      employeeName: emp.fullName,
      positionTitle: emp.positionTitle,
      outlet: emp.outlet,
      period: 'Semester II / 2026 (Juli - Des 2026)',
      evaluatorName: 'Store Manager & Bima Satria (HRD)',
      evaluationDate: '18 Oktober 2026',
      docNumber: `RAPOR/BKN/2026/X/${emp.id.replace('EMP-', '')}`,
      attendanceScore: isSenior ? 94 : 88,
      attendanceNotes: 'Catatan presensi terpantau tertib dan disiplin.',
      attendanceDetails: {
        presenceRate: '96.5%',
        lateMinutes: 20,
        alphaDays: 0,
        breakCompliance: '97% Patuh',
      },
      sopScore: isSenior ? 92 : 86,
      sopNotes: 'Menjalankan SOP kebersihan dan operasional sesuai panduan standar.',
      sopDetails: {
        grooming: 'Standar Seragam Bersih & Rapi',
        haccpSanitation: 'Kepatuhan 92%',
        foodWasteEfficiency: 'Efisien Sesuai Standar',
      },
      hospitalityScore: isSenior ? 90 : 85,
      hospitalityNotes: 'Komunikasi antar rekan kerja terjalin dengan baik.',
      hospitalityDetails: {
        guestRating: '4.7 / 5.0',
        discProfile: 'Steadiness & Conscientiousness',
        teamCooperation: 'Komunikatif & Sigap',
      },
      competencyScore: isSenior ? 90 : 84,
      competencyNotes: 'Menyelesaikan beban kerja harian secara konsisten.',
      competencyDetails: {
        speedOfService: 'Sesuai Standar Waktu Outlet',
        upsellTarget: '90% Capaian Target',
        recipeConsistency: '100% Standar Resep',
      },
      knowledgeScore: isSenior ? 94 : 88,
      knowledgeNotes: 'Tuntas menyelesaikan seluruh kurikulum modul pelatihan wajib LMS dan lulus kuis evaluasi berkala.',
      knowledgeDetails: {
        trainingCompletionRate: isSenior ? '100% (5/5 Modul Selesai)' : '80% (4/5 Modul Selesai)',
        quizAverageScore: isSenior ? 92.0 : 86.0,
        completedModulesCount: isSenior ? 5 : 4,
        totalAssignedModules: 5,
        latestQuizPassed: 'LMS-GEN-01: Standar Sanitasi & Etika Kerja (Skor 92)',
      },
      disciplineScore: 100,
      disciplineNotes: 'Zero surat peringatan disiplin.',
      disciplineDetails: {
        spCount: 0,
        penaltyCount: 0,
        awardsCount: 0,
      },
      totalScore: score,
      grade: grade as any,
      gradeLabel: gradeLabel,
      recommendation: 'PERPANJANG_PKWT',
      recommendationLabel: 'Direkomendasikan Perpanjang PKWT Periode Berikutnya',
      evaluatorFeedback: `Karyawan ${emp.fullName} menunjukkan komitmen yang konsisten pada posisinya di ${emp.outlet}. Pertahankan kinerja positif ini.`,
      developmentPlan: 'Pelatihan sertifikasi kompetensi keahlian stasiun lanjutan.',
    };
  };
  const [employeeListKey, setEmployeeListKey] = useState(0);

  const [isAddEmployeeModalOpen, setIsAddEmployeeModalOpen] = useState<boolean>(false);



  // =========================================================
  // STATE PENERAPAN SOP-HR-001 (001/V/2025/ADM-APS)
  // 1. Approval Table Pengajuan Libur & Validasi SOP
  // 2. Kalender Roster Cerdas (Smart Scheduling & Quota Lock)
  // 3. WhatsApp Broadcast Bot Simulator
  // =========================================================


  // Pengajuan cuti/izin/kasbon kru: sumbernya backend, bukan penyimpanan browser
  const adminRequests = useAdminRequests();


  // Modal State: Koreksi Presensi Admin


  const fallbackKruStaff: KruDirectoryStaffItem = {
    id: '-',
    name: 'Belum Ada Kru Terdaftar',
    nik: '-',
    role: 'Staf Restoran',
    department: 'Operasional',
    outlet: 'Semua Cabang',
    shift: 'Belum Ada Shift',
    breakSlot: '-',
    breakStatus: 'Standby',
    clockInTime: '-',
    clockInStatus: 'BELUM_ABSEN',
    positionKey: 'waiters',
    tenureStatus: 'UNDER_3_MONTHS',
    isMarried: false,
    kasbonLimit: 0,
    avatar: 'HR',
    phone: '-',
    device: '-',
    joinDate: '2026-01-01',
  };
  const currentKruStaff = kruStaffDirectory.find((s) => s.id === kruActiveStaffId) || kruStaffDirectory[0] || fallbackKruStaff;

  // Otomatis Pengecekan Waktu Sholat Berdasarkan Lokasi Outlet
  useEffect(() => {
    const checkSchedule = () => {
      const now = new Date();
      const currentH = now.getHours();
      const currentM = now.getMinutes();
      const dateKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}_${currentH}:${currentM}`;

      const { schedule, cityLabel } = getPrayerTimesByOutlet(currentKruStaff.outlet);

      const prayerConfigs: { key: PrayerKey; label: string; time: string; hasPreAlarm: boolean }[] = [
        { key: 'shubuh', label: 'Shubuh', time: schedule.shubuh, hasPreAlarm: false },
        { key: 'dzuhur', label: 'Dzuhur', time: schedule.dzuhur, hasPreAlarm: true },
        { key: 'ashar', label: 'Ashar', time: schedule.ashar, hasPreAlarm: true },
        { key: 'maghrib', label: 'Maghrib', time: schedule.maghrib, hasPreAlarm: true },
        { key: 'isya', label: 'Isya', time: schedule.isya, hasPreAlarm: false },
      ];

      for (const p of prayerConfigs) {
        const [pH, pM] = p.time.split(':').map(Number);
        const diffMinutes = (pH * 60 + pM) - (currentH * 60 + currentM);

        // KONDISI 1: 10 Menit Sebelum Sholat Masuk (Khusus Dzuhur, Ashar, Maghrib)
        if (diffMinutes === 10 && p.hasPreAlarm) {
          const triggerKey = `${dateKey}_${p.key}_PRE_10`;
          if (lastTriggeredPrayerRef.current !== triggerKey) {
            lastTriggeredPrayerRef.current = triggerKey;
            setPrayerAlarmState({
              active: true,
              type: 'PRE_10_MIN',
              prayerKey: p.key,
              prayerLabel: p.label,
              prayerTime: `${p.time} ${schedule.timezone}`,
              outletName: currentKruStaff.outlet,
              cityLabel,
              soundMuted: prayerSoundMuted,
            });
            if (!prayerSoundMuted) playPrayerChime('PRE_10_MIN');
          }
          break;
        }

        // KONDISI 2: Tepat Masuk Waktu Sholat (0 Menit) -> Kumandang Azan
        // Dzuhur, Ashar, Maghrib + Azan; Isya & Shubuh Azan Saja
        if (diffMinutes === 0) {
          const triggerKey = `${dateKey}_${p.key}_ADHAN`;
          if (lastTriggeredPrayerRef.current !== triggerKey) {
            lastTriggeredPrayerRef.current = triggerKey;
            setPrayerAlarmState({
              active: true,
              type: 'ADHAN',
              prayerKey: p.key,
              prayerLabel: p.label,
              prayerTime: `${p.time} ${schedule.timezone}`,
              outletName: currentKruStaff.outlet,
              cityLabel,
              soundMuted: prayerSoundMuted,
            });
            if (!prayerSoundMuted) playPrayerChime('ADHAN');
          }
          break;
        }
      }
    };

    checkSchedule();
    const intv = setInterval(checkSchedule, 20000);
    return () => clearInterval(intv);
  }, [currentKruStaff.outlet, prayerSoundMuted]);

  // Peran tampilan mengikuti akun yang login; hak akses sebenarnya tetap dicek backend
  const sessionRole = getSessionUser()?.role;
  const requestsAwaitingMe = adminRequests.requests.filter((r) => actionFor(r, sessionRole)).length;

  const btnPrimary = 'btn btn-primary';
  const btnSecondary = 'btn btn-secondary';

  const moduleActions =
    activeMenu === 'employees' ? (
      <button type="button" onClick={() => setIsAddEmployeeModalOpen(true)} className={btnPrimary}>
        <UserPlus className="h-4 w-4" aria-hidden /> Tambah Karyawan
      </button>
    ) : activeMenu === 'performance' ? (
      <button type="button" onClick={() => setActiveSubTab('spv-inspections')} className={btnSecondary}>
        <Calendar className="h-4 w-4" aria-hidden /> Jadwal Sidak
      </button>
    ) : activeMenu === 'requests' ? (
      <button type="button" onClick={() => setOpenSopDoc('SOP-HR-001')} className={btnSecondary}>
        <FileText className="h-4 w-4" aria-hidden /> Naskah SK Libur
      </button>
    ) : activeMenu === 'sops' ? (
      <button type="button" onClick={() => setIsAiSopModalOpen(true)} className={btnPrimary}>
        <Plus className="h-4 w-4" aria-hidden /> Buat dari Template
      </button>
    ) : null;

  return (
    <AppShell
      activeId={activeMenu}
      onSelect={(id) => handleMenuChange(id as MainMenuId)}
      title={menuConfig[activeMenu].title}
      counts={{ requests: requestsAwaitingMe }}
    >
      {/* Notifikasi singkat; satu-satunya elemen melayang, jadi satu-satunya yang berbayang */}
      <div role="status" aria-live="polite" className="pointer-events-none fixed right-4 top-4 z-50 max-w-sm">
        {toastMessage && (
          <div className="flex items-start gap-2 rounded-lg bg-ink-800 px-4 py-3 text-sm text-white shadow-lg">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>


        {activeMenu !== 'hub' && (
          <div className="shrink-0 border-b border-slate-200 bg-white px-4 sm:px-6">
            {moduleActions && <div className="flex flex-wrap items-center justify-end gap-2 pt-3">{moduleActions}</div>}
            <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label={`Bagian ${menuConfig[activeMenu].title}`}>
              {menuConfig[activeMenu].subTabs.map((sub) => {
                const isSubActive = activeSubTab === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setActiveSubTab(sub.id)}
                    aria-current={isSubActive ? 'page' : undefined}
                    className={`shrink-0 whitespace-nowrap border-b-2 px-3 py-3 text-sm transition-colors ${
                      isSubActive
                        ? 'border-brand-500 font-medium text-slate-900'
                        : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {sub.label}
                    {sub.badge ? (
                      <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-brand-100 px-1.5 text-xs font-medium tabular-nums text-slate-900">
                        <span className="sr-only">, </span>{sub.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
          </div>
        )}

        {/* Content Body */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* ========================================================= */}
          {/* TAB 0: EXECUTIVE BENTO CARD HUB (CARD-BASED NAVIGATION)   */}
          {/* ========================================================= */}
          {activeMenu === 'hub' && (
            <DashboardHome
              requests={adminRequests}
              onOpen={(menu, subTab) => {
                handleMenuChange(menu as MainMenuId);
                if (subTab) setActiveSubTab(subTab);
              }}
            />
          )}

          {/* ========================================================= */}
          {/* BERLIAN MODULE 1: ORGANIZATION                           */}
          {/* ========================================================= */}

          {/* ========================================================= */}
          {/* BERLIAN MODULE 2: PERFORMANCE & SPV MONITORING            */}
          {/* ========================================================= */}
          {activeMenu === 'performance' && (
            <div className="space-y-6">
              {activeSubTab === 'spv-inspections' ? (
                <InspectionsModule showToast={showToast} />
              ) : (
                <KpiModule />
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* BERLIAN MODULE 3: CAREER                                 */}
          {/* ========================================================= */}
          {activeMenu === 'career' && <CareerPathView showToast={showToast} />}

          {/* ========================================================= */}
          {/* BERLIAN MODULE 4: PENDAMPINGAN (SHARING EXCELLENT COACH) */}
          {/* ========================================================= */}
          {activeMenu === 'coaching' && <CoachingModule />}

          {/* ========================================================= */}
          {/* TAB 1: KEHADIRAN & FLOOR OPS                             */}
          {/* ========================================================= */}
          {activeMenu === 'attendance' && (
            <div className="space-y-5">
              {activeSubTab === 'work-schedule' ? (
                <WorkScheduleModule />
              ) : activeSubTab === 'attendance-review' ? (
                <AttendanceReviewModule onChanged={refreshReviewCount} />
              ) : activeSubTab === 'attendance-corrections' ? (
                <CorrectionsModule showToast={showToast} />
              ) : (
                <DailyAttendanceModule requests={adminRequests.requests} />
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* MENU KHUSUS: APLIKASI KRU RESTO (PORTAL MOBILE DI WEB)     */}
          {/* ========================================================= */}
          {activeMenu === 'kru-portal' && <CrewAppPreview />}

          {/* ========================================================= */}
          {/* TAB 2: PAYROLL & KASBON                                   */}
          {/* ========================================================= */}
          {activeMenu === 'payroll' && (
            <div className="space-y-5">
              {/* =================================================== */}
              {/* SUB-TAB 1: STRUKTUR GAJI MASTER 2026 (EDITABLE)     */}
              {/* =================================================== */}
              {activeSubTab === 'salary-structure' && <PayrollSettingsModule />}

              {/* =================================================== */}
              {/* SUB-TAB 2: KALKULASI GAJI KARYAWAN CABANG           */}
              {/* =================================================== */}
              {activeSubTab === 'payroll-calc' && <PayrollModule />}



            </div>
          )}

          {/* ========================================================= */}
          {/* TAB 3: STANDAR SOP RESTO                                  */}
          {/* ========================================================= */}
          {activeMenu === 'sops' && (
            <SopModule
              subTab={activeSubTab}
              onSubTab={setActiveSubTab}
              showToast={showToast}
              employeesCount={employeesMasterList.length}
              onOpenDoc={setOpenSopDoc}
              onShowDetail={setReviewModalData}
              aiModalOpen={isAiSopModalOpen}
              onCloseAiModal={() => setIsAiSopModalOpen(false)}
            />
          )}

          {/* ========================================================= */}
          {/* TAB 4: SANKSI, SURAT PERINGATAN (SP) & BERITA ACARA (BAP) */}
          {/* ========================================================= */}
          {activeMenu === 'sanctions' && <SanctionsModule showToast={showToast} />}

          {/* ========================================================= */}
          {/* TAB 5: MATERI TRAINING & LMS KNOWLEDGE BASE               */}
          {/* ========================================================= */}
          {activeMenu === 'development' &&
            (activeSubTab === 'survey-360' ? (
              <Survey360Module />
            ) : (
              <TrainingModule
                tab={(['training-lms', 'weekly-quizzes', 'certification-tracker', 'training-schedules'] as const).find((t) => t === activeSubTab) ?? 'training-lms'}
              />
            ))}

          {activeMenu === 'permissions' && (
            <AccessRightsModule tab={activeSubTab === 'user-assignment' ? 'user-assignment' : 'matrix-roles'} />
          )}

          {/* ========================================================= */}
          {/* TAB: CUTI, ROSTER & APPROVAL SOP (SK 001/V/2025/ADM-APS) */}
          {/* ========================================================= */}
          {activeMenu === 'requests' && (
            <div className="space-y-5">
              {/* =================================================== */}
              {/* SUB-TAB 1: APPROVAL PENGAJUAN LIBUR (SOP 001)       */}
              {/* =================================================== */}
              {activeSubTab === 'leave-requests' && (
                <RequestsApprovalModule
                    key="requests-all"
                  store={adminRequests}
                  title="Semua Pengajuan Kru"
                  description="Cuti, izin, sakit, lembur, tukar shift dan kasbon dari aplikasi HP kru. Kepala Cabang menyetujui lebih dulu, lalu HR atau Finance memberi keputusan akhir."
                />
              )}





            </div>
          )}

          {/* ========================================================= */}
          {/* TAB: DATA KARYAWAN RESTO (MASTER SDM BAROKAH GRUP)        */}
          {/* ========================================================= */}
          {activeMenu === 'employees' && (
            activeSubTab === 'registrations' && canReviewBank ? (
              <RegistrationsModule
                showToast={showToast}
                onChanged={() => {
                  refreshRegistrationCount();
                  setEmployeeListKey((k) => k + 1);
                  reloadEmployees();
                }}
              />
            ) : activeSubTab === 'bank-changes' && canReviewBank ? (
              <BankChangesModule
                showToast={showToast}
                onChanged={() => {
                  refreshBankChangeCount();
                  setEmployeeListKey((k) => k + 1);
                }}
              />
            ) : activeSubTab === 'resignation-exit' ? (
              <ExitsModule
                showToast={showToast}
                onChanged={() => {
                  setEmployeeListKey((k) => k + 1);
                  reloadEmployees();
                }}
              />
            ) : (
              <EmployeeListModule
                reloadKey={employeeListKey}
                onChanged={reloadEmployees}
                showToast={showToast}
                onOpenReport={(nik) => {
                  const emp = employeesMasterList.find((e) => e.nikKtp === nik);
                  if (emp) setSelectedReportCardEmp(emp);
                }}
              />
            )
          )}

          {activeMenu === 'legal-docs' && (
            <LegalDocsModule
              tab={(['sk-list', 'contract-list', 'edaran-list', 'generate-doc', 'template-library'] as const).find((t) => t === activeSubTab) ?? 'sk-list'}
              onNavigate={setActiveSubTab}
            />
          )}

          {/* ========================================================= */}
          {/* TAB: PENGELOLAAN DATA OUTLET & SIKLUS PAYROLL/KASBON      */}
          {/* ========================================================= */}
          {activeMenu === 'outlets' && activeSubTab === 'outlet-master' && <OutletMasterModule />}

        </main>

      {/* ========================================================= */}
      {/* 3. MODAL REVIEW / DETAIL                                  */}
      {/* ========================================================= */}
      {reviewModalData && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <div className="p-2 bg-sky-50 text-sky-600 rounded-xl">
                  <Eye className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">{reviewModalData.title}</h3>
                  <p className="text-xs text-slate-500 font-medium">{reviewModalData.category}</p>
                </div>
              </div>
              <button
                onClick={() => setReviewModalData(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 space-y-2 text-xs">
              {Object.entries(reviewModalData.data).map(([key, val]) => (
                <div key={key} className="flex justify-between py-1 border-b border-slate-200/50 last:border-b-0">
                  <span className="font-medium text-slate-600 text-xs">{key}</span>
                  <span className="font-bold text-slate-800 text-right">{String(val)}</span>
                </div>
              ))}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setReviewModalData(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800"
              >
                Tutup Review
              </button>
            </div>
          </div>
        </div>
      )}





      {/* ========================================================= */}
      {/* MODAL 8: DOKUMEN RESMI SOP 001/V/2025 (BAROKAH GRUP)      */}
      {/* ========================================================= */}

      {/* ========================================================= */}
      {/* MODAL 9: DOKUMEN RESMI SOP JAM KERJA & KEHADIRAN 2026     */}
      {/* BERLAKU 01 APRIL 2026 - BAROKAH GRUP (8 HALAMAN LENGKAP)  */}
      {/* ========================================================= */}

      {/* ========================================================= */}
      {/* MODAL 10: DOKUMEN RESMI SOP ONBOARDING PAYROLL KRU BARU  */}
      {/* SK: 004/HR-PAY/2026/BAROKAH - BERLAKU 21 OKTOBER 2026     */}
      {/* ========================================================= */}

      {/* ========================================================= */}
      {/* MODAL 11: DOKUMEN RESMI SOP GAJI POKOK & TUNJANGAN MASA   */}
      {/* KERJA (TENURE ALLOWANCE) - SK: 005/HR-PAY/2026/BAROKAH    */}
      {/* ========================================================= */}

      {/* ========================================================= */}
      {/* MODAL NASKAH RESMI: SOP-HR-007 (CUTI TAHUNAN BERJENJANG)   */}
      {/* ========================================================= */}

      {/* ========================================================= */}
      {/* MODAL NASKAH RESMI: SOP-HR-006 (LIBUR, CUTI KHUSUS & UPAH) */}
      {/* ========================================================= */}

      {openSopDoc && (
        <SopDocument
          doc={openSopDoc}
          onClose={() => setOpenSopDoc(null)}
          onNavigate={(menu) => {
            setOpenSopDoc(null);
            handleMenuChange(menu as MainMenuId);
          }}
          showToast={showToast}
        />
      )}

      {/* ========================================================= */}
      {/* AI SOP GENERATOR WORKBENCH MODAL                          */}
      {/* ========================================================= */}

      {/* ========================================================= */}
      {/* MODAL PENOLAKAN PENGAJUAN LIBUR SESUAI ALASAN SOP 001     */}
      {/* ========================================================= */}

      {/* ========================================================= */}
      {/* MODAL 1: FORM PENERBITAN IZIN RESMI OLEH ADMIN           */}
      {/* ========================================================= */}

      {/* ========================================================= */}
      {/* MODAL 2: DOSSIER SURAT IZIN / DISPENSASI SIAP CETAK        */}
      {/* ========================================================= */}





      {/* ========================================================= */}
      {/* MODAL 3: NASKAH RESMI SK DIREKSI SOP-HR-008                */}
      {/* ========================================================= */}




      {/* ========================================================= */}
      {/* 1. MODAL TAMBAH KARYAWAN BARU (+ LIVE USIA & MASA KERJA)  */}
      {/* ========================================================= */}
      {/* ========================================================= */}
      {/* MODAL UNDUH PDF LAPORAN PAYROLL PER OUTLET & FILTER BULAN */}
      {/* ========================================================= */}
      {isExportPdfModalOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-lg max-w-2xl w-full p-6 shadow-xl space-y-5 my-8 max-h-[92vh] overflow-y-auto border border-slate-200">
            {/* Header */}
            <div className="flex justify-between items-start border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-brand-400 text-slate-950 rounded-xl font-bold shadow-sm">
                  <FileDown className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 text-base flex items-center gap-2">
                    <span>Pusat Cetak &amp; Unduh PDF Laporan Payroll</span>
                    <span className="text-xs bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">
                      Print-Ready
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Pilih cabang outlet spesifik dan filter bulan periode cut-off untuk mengunduh rekap gaji resmi lengkap dengan daftar nama seluruh karyawan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsExportPdfModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Selection Form */}
            <div className="space-y-4">
              {/* Filter 1: Outlet Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-amber-600" />
                  <span>1. Pilih Cabang Outlet Restoran:</span>
                </label>
                <select
                  value={exportPdfOutlet}
                  onChange={(e) => setExportPdfOutlet(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                >
                  <option value="SEMUA">Semua Cabang (Konsolidasi Multi-Outlet - {employeesMasterList.length} Kru)</option>
                  {outletsConfigList.map((out) => {
                    const cnt = employeesMasterList.filter(e => e.outlet.toLowerCase().includes(out.name.toLowerCase()) || out.name.toLowerCase().includes(e.outlet.toLowerCase()) || e.outlet.toLowerCase().includes(out.city.toLowerCase())).length;
                    return (
                      <option key={out.id} value={out.name}>{out.name} • {cnt} Kru (Leader: {out.managerName})</option>
                    );
                  })}
                </select>
                <span className="text-xs text-slate-400">
                  {exportPdfOutlet === 'SEMUA'
                    ? 'Menghasilkan laporan konsolidasi seluruh cabang lengkap dengan subtotal per unit outlet.'
                    : `Menghasilkan laporan khusus unit ${exportPdfOutlet} lengkap dengan alamat dan kepala cabang.`}
                </span>
              </div>

              {/* Filter 2: Month Filter */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-emerald-600" />
                  <span>2. Pilih Filter Bulan Periode Payroll:</span>
                </label>
                <select
                  value={exportPdfMonth}
                  onChange={(e) => setExportPdfMonth(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                >
                  <option value="Oktober 2026">Oktober 2026 (Periode Aktif • Cut-Off 25 Okt 2026)</option>
                  <option value="September 2026">September 2026 (Cut-Off 25 Sep 2026 • Arsip)</option>
                  <option value="Agustus 2026">Agustus 2026 (Cut-Off 25 Agu 2026 • Arsip)</option>
                  <option value="Juli 2026">Juli 2026 (Cut-Off 25 Jul 2026 • Arsip)</option>
                  <option value="Juni 2026">Juni 2026 (Cut-Off 25 Jun 2026 • Arsip)</option>
                </select>
              </div>

              {/* Filter 3: Checkbox Include Employee Names */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label className="flex items-center space-x-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exportPdfIncludeEmployeeDetails}
                    onChange={(e) => setExportPdfIncludeEmployeeDetails(e.target.checked)}
                    className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <span className="text-xs font-semibold text-slate-900">
                    Sertakan Rincian Tabel Nama-Nama Seluruh Karyawan
                  </span>
                </label>
                <p className="text-xs text-slate-500 pl-6 leading-relaxed">
                  Mencantumkan nama lengkap setiap kru, jabatan stasiun kerja (Cook, Kasir, Waiter), rincian Gaji Pokok, Uang Makan (20k/hr), Insentif Libur SOP 001 (+75k/hr), potongan kasbon/denda, dan Take Home Pay (THP) siap transfer.
                </p>
              </div>

              {/* Dynamic Preview Summary Box */}
              <div className="p-4 bg-amber-50 rounded-lg border border-amber-200/80 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-amber-600" />
                    Preview Ringkasan Dokumen PDF:
                  </span>
                  <span className="text-xs font-mono bg-amber-200 text-amber-950 px-2 py-0.5 rounded font-semibold">
                    Cut-Off: 25 {exportPdfMonth.split(' ')[0]}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2 bg-white rounded-lg border border-slate-200">
                    <span className="text-xs text-slate-500 block font-medium">Outlet:</span>
                    <span className="font-semibold text-slate-900 truncate block">
                      {exportPdfOutlet === 'SEMUA' ? 'Semua Cabang (4)' : exportPdfOutlet.split(',')[0]}
                    </span>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-slate-200">
                    <span className="text-xs text-slate-500 block font-medium">Bulan:</span>
                    <span className="font-semibold text-slate-900">{exportPdfMonth}</span>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-slate-200">
                    <span className="text-xs text-slate-500 block font-medium">Total Kru:</span>
                    <span className="font-semibold text-emerald-700">
                      {exportPdfOutlet === 'SEMUA'
                        ? `${employeesMasterList.length} Karyawan`
                        : `${employeesMasterList.filter(e => e.outlet.toLowerCase().includes(exportPdfOutlet.toLowerCase()) || exportPdfOutlet.toLowerCase().includes(e.outlet.toLowerCase())).length} Karyawan`}
                    </span>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-slate-200">
                    <span className="text-xs text-slate-500 block font-medium">Estimasi THP:</span>
                    <span className="font-semibold text-amber-700">
                      {exportPdfOutlet === 'SEMUA'
                        ? `Rp ${employeesMasterList.reduce((acc, curr) => acc + (curr.positionKey === 'koki' ? 3000000 : curr.positionKey === 'kasir' ? 2600000 : 2400000), 0).toLocaleString('id-ID')}`
                        : `Rp ${employeesMasterList.filter(e => e.outlet.toLowerCase().includes(exportPdfOutlet.toLowerCase()) || exportPdfOutlet.toLowerCase().includes(e.outlet.toLowerCase())).reduce((acc, curr) => acc + (curr.positionKey === 'koki' ? 3000000 : curr.positionKey === 'kasir' ? 2600000 : 2400000), 0).toLocaleString('id-ID')}`}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsExportPdfModalOpen(false)}
                className="w-full sm:w-auto px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDownloadPayrollBudgetPdfFiltered(
                    exportPdfOutlet,
                    exportPdfMonth,
                    exportPdfIncludeEmployeeDetails
                  );
                  setIsExportPdfModalOpen(false);
                }}
                className="w-full sm:w-auto px-5 py-2.5 bg-brand-400 hover:bg-brand-300 text-slate-950 font-semibold text-xs rounded-xl shadow-sm shadow-amber-500/20 transition flex items-center justify-center space-x-2"
              >
                <Printer className="h-4 w-4" />
                <span>Cetak &amp; Unduh PDF Resmi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isAddEmployeeModalOpen && (
        <EmployeeDialog
          onClose={() => setIsAddEmployeeModalOpen(false)}
          onSaved={(fullName) => {
            setIsAddEmployeeModalOpen(false);
            showToast(`Karyawan ${fullName} tersimpan.`);
            setEmployeeListKey((k) => k + 1);
            reloadEmployees();
          }}
        />
      )}

      {/* ========================================================= */}
      {/* 2. MODAL IMPORT EXCEL KARYAWAN (.XLSX / .CSV)              */}
      {/* ========================================================= */}
















      {/* ========================================================= */}
      {/* MODAL ALARM PENGINGAT WAKTU SHOLAT & ADZAN OTOMATIS OUTLET */}
      {/* ========================================================= */}
      {prayerAlarmState && prayerAlarmState.active && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border-2 border-amber-500/80 rounded-lg max-w-md w-full p-6 text-white shadow-xl relative overflow-hidden space-y-4">
            {/* Background glowing circle */}
            <div className="absolute -top-12 -right-12 w-40 h-40 bg-amber-500/20 rounded-full blur-2xl pointer-events-none"></div>

            {/* Header Alarm */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <span className={`w-3 h-3 rounded-full ${prayerAlarmState.type === 'ADHAN' ? 'bg-emerald-400 animate-ping' : 'bg-amber-400 animate-bounce'}`}></span>
                <span className="text-xs font-semibold  text-amber-400">
                  {prayerAlarmState.type === 'PRE_10_MIN' ? 'Peringatan T-10 Menit Pra-Sholat' : 'Kumandang Azan Waktu Sholat'}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPrayerSoundMuted(!prayerSoundMuted)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white transition"
                  title={prayerSoundMuted ? 'Nyalakan Audio' : 'Heningkan Audio'}
                >
                  {prayerSoundMuted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-emerald-400 animate-pulse" />}
                </button>
                <button
                  type="button"
                  onClick={() => setPrayerAlarmState(null)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Content Body */}
            <div className="text-center space-y-2 py-2">
              <div className="w-16 h-16 mx-auto rounded-lg bg-ink flex items-center justify-center text-3xl shadow-sm ring-4 ring-amber-500/30">
                🕌
              </div>
              <h3 className="text-xl font-semibold text-white">
                {prayerAlarmState.type === 'PRE_10_MIN'
                  ? `Waktu Sholat ${prayerAlarmState.prayerLabel} Masuk 10 Menit Lagi`
                  : `Waktu Sholat ${prayerAlarmState.prayerLabel} Telah Masuk!`}
              </h3>
              <div className="inline-block px-3 py-1 bg-amber-500/20 border border-amber-400/40 rounded-full text-xs font-semibold text-amber-300 font-mono">
                {prayerAlarmState.cityLabel} • {prayerAlarmState.prayerTime}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed max-w-sm mx-auto">
                {prayerAlarmState.type === 'PRE_10_MIN'
                  ? `Segera bersiap-siap, ambil wudhu, dan atur rolling giliran sholat dengan rekan tim station agar operasional resto tetap tertib terjaga.`
                  : `Hayya 'alas-Shalah, mari tunaikan sholat ${prayerAlarmState.prayerLabel}. Lakukan pergantian station dengan tertib.`}
              </p>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setKruPrayerTurnActive(true);
                  setKruPrayerTurnMinutesRemaining(15);
                  setKruPrayerTurnCurrentName(prayerAlarmState.prayerLabel);
                  setPrayerAlarmState(null);
                  showToast(`Giliran sholat ${prayerAlarmState.prayerLabel} dimulai! Timer 15 menit berjalan.`);
                }}
                className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs rounded-xl shadow-sm transition flex items-center justify-center gap-2"
              >
                <span>Ambil Wudhu &amp; Mulai Giliran Sholat (Timer 15 Menit)</span>
              </button>
              <button
                type="button"
                onClick={() => setPrayerAlarmState(null)}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl transition"
              >
                Tutup &amp; Heningkan Alarm
              </button>
            </div>
          </div>
        </div>
      )}












      {/* ========================================================= */}
      {/* MODAL 1: LEMBAR DOKUMEN RAPOR KARYAWAN RESMI (SCORECARD)  */}
      {/* ========================================================= */}
      {selectedReportCardEmp && (() => {
        const report = getEmployeeReportCard(selectedReportCardEmp);
        const tenureData = calculateTenure(selectedReportCardEmp.joinDate);
        const isGradeA = report.grade === 'A';
        const isGradeB = report.grade === 'B+' || report.grade === 'B';
        const emp360 = survey360StaffResponses[selectedReportCardEmp.id] || {
          completed: false,
          averageScore: 0,
          respondentsCount: 0,
          peerScore: 0,
          supervisorScore: 0,
          selfScore: 0,
          scoresBreakdown: [],
          anonymousNotes: [],
        };

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-3 sm:p-5 overflow-y-auto print:p-0 print:bg-white print:static">
            <div className="bg-white rounded-lg max-w-4xl w-full shadow-xl border border-slate-200 overflow-hidden flex flex-col my-auto max-h-[92vh] print:max-h-none print:border-none print:shadow-none duration-150">
              
              {/* Header Modal Bar (Non-Printable) */}
              <div className="p-4 bg-slate-900 text-white flex items-center justify-between print:hidden border-b border-slate-800">
                <div className="flex items-center space-x-2.5">
                  <div className="p-2 bg-white/10 text-slate-200 rounded-lg border border-white/15">
                    <Award className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                      <span>Rapor Penilaian Kinerja Karyawan</span>
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700">
                        {report.docNumber}
                      </span>
                    </h4>
                    <p className="text-xs text-slate-300">
                      Evaluasi berkala SDM Barokah Grup • {report.period}
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingReportCardData({ ...report });
                      setIsEditReportCardModalOpen(true);
                    }}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    <span>Edit Nilai Rapor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-1.5 bg-ink-800 hover:bg-ink-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Cetak Rapor (PDF)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedReportCardEmp(null)}
                    className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {/* Rapor Document Body (Printable) */}
              <div className="p-6 sm:p-8 space-y-6 overflow-y-auto flex-1 bg-white text-slate-900 print:p-0">
                
                {/* Kop Surat Resmi Barokah Grup */}
                <div className="rounded-xl overflow-hidden shadow-xs border border-amber-200/60 mb-4 bg-white">
                  <img
                    src="/kop-surat-barokah.jpg"
                    alt="Kop Surat Resmi Barokah Grup"
                    className="w-full h-auto object-contain block"
                  />
                </div>

                {/* Sub-Header Metadata Rapor */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b-2 border-slate-900 gap-2">
                  <div>
                    <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900 uppercase flex items-center gap-2">
                      <span>LEMBAR EVALUASI RAPOR KINERJA KRU RESTORAN</span>
                      <span className="text-xs font-semibold  bg-amber-100 text-amber-900 px-2 py-0.5 rounded border border-amber-300 font-mono">
                        DOKUMEN RESMI
                      </span>
                    </h2>
                    <p className="text-xs text-slate-500">
                      Standar Operasional Penilaian 360° &amp; Manajemen Mutu PT Barokah Kuliner Nusantara
                    </p>
                  </div>
                  <div className="sm:text-right text-xs">
                    <p className="font-mono text-slate-800 font-bold text-xs">No: {report.docNumber}</p>
                    <p className="text-slate-500 text-xs">Tgl Evaluasi: {report.evaluationDate}</p>
                  </div>
                </div>

                {/* Info Biodata Karyawan */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-lg border border-slate-200 text-xs">
                  <div>
                    <span className="text-xs font-medium text-slate-500 block">Nama Karyawan</span>
                    <p className="font-semibold text-slate-900 text-sm">{selectedReportCardEmp.fullName}</p>
                    <p className="text-xs font-mono text-slate-500 font-bold">{selectedReportCardEmp.id} • NIK: {selectedReportCardEmp.nikKtp}</p>
                  </div>
                  <div>
                    <span className="text-xs font-medium text-slate-500 block">Posisi &amp; Stasiun</span>
                    <p className="font-semibold text-sky-800">{selectedReportCardEmp.positionTitle}</p>
                    <p className="text-xs text-slate-500">Stasiun: {selectedReportCardEmp.stationKey.toUpperCase()}</p>
                  </div>
                  <div>
                    <span className="text-xs font-medium text-slate-500 block">Outlet Penempatan</span>
                    <p className="font-semibold text-slate-900">{selectedReportCardEmp.outlet}</p>
                    <p className="text-xs text-slate-500">Masa Kerja: {tenureData.text}</p>
                  </div>
                  <div>
                    <span className="text-xs font-medium text-slate-500 block">Periode Evaluasi</span>
                    <p className="font-semibold text-slate-800">{report.period}</p>
                    <p className="text-xs text-slate-500">Evaluator: {report.evaluatorName.split('&')[0]}</p>
                  </div>
                </div>

                {/* Hero Summary Nilai & Rekomendasi */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Card Skor Akhir */}
                  <div className={`p-5 rounded-lg border-2 flex items-center space-x-4 ${
                    isGradeA
                      ? 'bg-emerald-50/70 border-emerald-300'
                      : isGradeB
                      ? 'bg-sky-50/70 border-sky-300'
                      : 'bg-amber-50/70 border-amber-300'
                  }`}>
                    <div className={`w-16 h-16 rounded-lg flex flex-col items-center justify-center font-semibold shrink-0 shadow-sm ${
                      isGradeA
                        ? 'bg-emerald-600 text-white'
                        : isGradeB
                        ? 'bg-ink-800 text-white'
                        : 'bg-amber-500 text-slate-950'
                    }`}>
                      <span className="text-xl leading-none">{report.grade}</span>
                      <span className="text-xs font-mono opacity-80 mt-0.5">{report.totalScore}</span>
                    </div>
                    <div>
                      <span className="text-xs font-bold  text-slate-500">
                        Predikat Nilai Akhir
                      </span>
                      <h4 className="text-base font-semibold text-slate-900 mt-0.5">
                        {report.gradeLabel}
                      </h4>
                      <p className="text-xs text-slate-600">
                        Akumulasi 6 pilar kinerja berbobot 100%
                      </p>
                    </div>
                  </div>

                  {/* Card Rekomendasi Manajemen */}
                  <div className="md:col-span-2 p-5 rounded-lg border-2 border-slate-200 bg-slate-50 flex flex-col justify-center space-y-1.5">
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-medium bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                        REKOMENDASI MANAJEMEN HRD
                      </span>
                      <span className="text-xs font-bold text-slate-700">
                        Keputusan Evaluasi Berkala
                      </span>
                    </div>
                    <h4 className="text-sm sm:text-base font-semibold text-slate-950">
                      {report.recommendationLabel}
                    </h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Berdasarkan data performa presensi, sanitasi HACCP, kepatuhan resep, kelulusan kuis materi training LMS, dan kepuasan pelanggan periode {report.period}.
                    </p>
                  </div>
                </div>

                {/* 6 Komponen Rincian Evaluasi */}
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold  text-slate-500 flex items-center gap-1.5">
                    <Activity className="h-4 w-4 text-slate-600" />
                    <span>Rincian Nilai 6 Aspek Kinerja &amp; Pembelajaran F&amp;B</span>
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {/* 1. Kedisiplinan & Presensi */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <Clock className="h-4 w-4 text-sky-600" />
                          <span>1. Kedisiplinan &amp; Presensi</span>
                          <span className="text-xs font-normal text-slate-500">(Bobot 20%)</span>
                        </span>
                        <span className="font-mono font-semibold text-sm text-sky-700 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                          {report.attendanceScore} / 100
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-emerald-600 h-full rounded-full" style={{ width: `${report.attendanceScore}%` }}></div>
                      </div>
                      <div className="text-xs text-slate-600 space-y-0.5 pt-1">
                        <div className="flex justify-between">
                          <span>Tingkat Presensi:</span>
                          <span className="font-bold text-slate-800">{report.attendanceDetails.presenceRate}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Akumulasi Keterlambatan:</span>
                          <span className="font-bold text-slate-800">{report.attendanceDetails.lateMinutes} Menit</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Kepatuhan Timer Break:</span>
                          <span className="font-bold text-slate-800">{report.attendanceDetails.breakCompliance}</span>
                        </div>
                        <p className="text-xs text-slate-500 italic pt-1 border-t border-slate-100">
                          &quot;{report.attendanceNotes}&quot;
                        </p>
                      </div>
                    </div>

                    {/* 2. Standar SOP & Kebersihan */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <ShieldCheck className="h-4 w-4 text-emerald-600" />
                          <span>2. Standar SOP &amp; Higienitas</span>
                          <span className="text-xs font-normal text-slate-500">(Bobot 20%)</span>
                        </span>
                        <span className="font-mono font-semibold text-sm text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          {report.sopScore} / 100
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-emerald-600 h-full rounded-full" style={{ width: `${report.sopScore}%` }}></div>
                      </div>
                      <div className="text-xs text-slate-600 space-y-0.5 pt-1">
                        <div className="flex justify-between">
                          <span>Standar Grooming &amp; Seragam:</span>
                          <span className="font-bold text-slate-800">{report.sopDetails.grooming}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Sanitasi Meja/Station HACCP:</span>
                          <span className="font-bold text-slate-800">{report.sopDetails.haccpSanitation}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Efisiensi / Food Waste:</span>
                          <span className="font-bold text-slate-800">{report.sopDetails.foodWasteEfficiency}</span>
                        </div>
                        <p className="text-xs text-slate-500 italic pt-1 border-t border-slate-100">
                          &quot;{report.sopNotes}&quot;
                        </p>
                      </div>
                    </div>

                    {/* 3. Pelayanan & Hospitality */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <Users className="h-4 w-4 text-slate-600" />
                          <span>3. Pelayanan &amp; Hospitality</span>
                          <span className="text-xs font-normal text-slate-500">(Bobot 15%)</span>
                        </span>
                        <span className="font-mono font-semibold text-sm text-slate-700 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                          {report.hospitalityScore} / 100
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-emerald-600 h-full rounded-full" style={{ width: `${report.hospitalityScore}%` }}></div>
                      </div>
                      <div className="text-xs text-slate-600 space-y-0.5 pt-1">
                        <div className="flex justify-between">
                          <span>Rating Ulasan Tamu / Meja:</span>
                          <span className="font-bold text-slate-800">{report.hospitalityDetails.guestRating}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Karakter Kerja (DISC):</span>
                          <span className="font-bold text-slate-800">{report.hospitalityDetails.discProfile}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Kekompakan Tim Shift:</span>
                          <span className="font-bold text-slate-800">{report.hospitalityDetails.teamCooperation}</span>
                        </div>
                        <p className="text-xs text-slate-500 italic pt-1 border-t border-slate-100">
                          &quot;{report.hospitalityNotes}&quot;
                        </p>
                      </div>
                    </div>

                    {/* 4. Kompetensi & Kecepatan Output */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <TrendingUp className="h-4 w-4 text-amber-600" />
                          <span>4. Kompetensi &amp; Output</span>
                          <span className="text-xs font-normal text-slate-500">(Bobot 15%)</span>
                        </span>
                        <span className="font-mono font-semibold text-sm text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          {report.competencyScore} / 100
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-amber-600 h-full rounded-full" style={{ width: `${report.competencyScore}%` }}></div>
                      </div>
                      <div className="text-xs text-slate-600 space-y-0.5 pt-1">
                        <div className="flex justify-between">
                          <span>Kecepatan Saji / Transaksi:</span>
                          <span className="font-bold text-slate-800">{report.competencyDetails.speedOfService}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Capaian Target Upsell:</span>
                          <span className="font-bold text-slate-800">{report.competencyDetails.upsellTarget}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Konsistensi Standar Resep:</span>
                          <span className="font-bold text-slate-800">{report.competencyDetails.recipeConsistency}</span>
                        </div>
                        <p className="text-xs text-slate-500 italic pt-1 border-t border-slate-100">
                          &quot;{report.competencyNotes}&quot;
                        </p>
                      </div>
                    </div>

                    {/* 5. Knowledge, Training & Hasil Kuis LMS */}
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/20 space-y-2 md:col-span-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <GraduationCap className="h-4 w-4 text-slate-600" />
                          <span>5. Knowledge &amp; Training LMS (Kirkpatrick Level 2 Learning)</span>
                          <span className="text-xs font-normal text-slate-500">(Bobot 15%)</span>
                        </span>
                        <span className="font-mono font-semibold text-sm text-slate-700 bg-slate-50 px-2.5 py-0.5 rounded border border-slate-200">
                          {report.knowledgeScore} / 100
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-emerald-600 h-full rounded-full" style={{ width: `${report.knowledgeScore}%` }}></div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600 pt-1">
                        <div>
                          <span className="text-xs text-slate-500 block font-medium">Ketuntasan Modul Training:</span>
                          <span className="font-bold text-slate-800">{report.knowledgeDetails.trainingCompletionRate}</span>
                        </div>
                        <div>
                          <span className="text-xs text-slate-500 block font-medium">Rata-rata Skor Kuis:</span>
                          <span className="font-bold text-slate-700 font-mono">{report.knowledgeDetails.quizAverageScore} / 100</span>
                        </div>
                        <div>
                          <span className="text-xs text-slate-500 block font-medium">Ujian Terakhir Lulus:</span>
                          <span className="font-bold text-slate-800 truncate block">{report.knowledgeDetails.latestQuizPassed}</span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 italic pt-1 border-t border-slate-200">
                        &quot;{report.knowledgeNotes}&quot;
                      </p>
                    </div>
                  </div>

                  {/* 6. Catatan Disiplin & Penghargaan (Bobot 15%) */}
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="flex items-center space-x-3">
                      <div className="p-2 bg-slate-900 text-amber-400 rounded-lg">
                        <Award className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="font-semibold text-slate-900">6. Rekam Jejak Disiplin &amp; Penghargaan (Bobot 15%)</span>
                        <p className="text-xs text-slate-500">
                          Riwayat Surat Peringatan (SP): <strong>{report.disciplineDetails.spCount} SP</strong> • Sanksi Denda: <strong>{report.disciplineDetails.penaltyCount}x</strong> • Piagam Penghargaan: <strong>{report.disciplineDetails.awardsCount} Piagam</strong>
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono font-semibold text-sm text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                        Skor: {report.disciplineScore} / 100
                      </span>
                    </div>
                  </div>
                </div>

                {/* 7. Hasil Evaluasi Review Multi-Sumber 360° Bulanan (SOP-HR-003) */}
                <div className="p-4 rounded-lg border-2 border-slate-200 bg-slate-50 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                    <div className="flex items-center space-x-2.5">
                      <div className="p-2 bg-slate-100 text-slate-700 rounded-lg shrink-0">
                        <Users className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 text-xs ">
                            7. Evaluasi Multi-Sumber 360° Bulanan (SOP-HR-003)
                          </span>
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                            emp360.completed 
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300' 
                              : 'bg-rose-100 text-rose-800 border-rose-300'
                          }`}>
                            {emp360.completed ? '✓ Selesai & Terverifikasi' : 'Belum Mengisi (Gaji Tertunda)'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          Penilaian tertutup &amp; 100% anonim (Blind Tokenization) dari atasan, rekan selevel, &amp; penilaian mandiri
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="inline-flex items-center gap-1.5 bg-ink-800 text-white px-3 py-1.5 rounded-xl shadow-xs">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        <span className="font-mono font-semibold text-xs">
                          {emp360.averageScore.toFixed(2)} / 5.00
                        </span>
                        <span className="text-xs text-slate-300 font-bold">
                          ({Math.round((emp360.averageScore / 5) * 100)}%)
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Tri-Angle Breakdown Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-2xs">
                      <span className="text-xs font-bold text-slate-400  block">
                        Rekan Selevel (Peers)
                      </span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-base font-semibold text-slate-950 font-mono">
                          {emp360.peerScore.toFixed(1)}
                        </span>
                        <span className="text-xs text-slate-500 font-bold">/ 5.0</span>
                      </div>
                      <span className="text-xs text-emerald-700 font-semibold block">
                        Relasi &amp; Teamwork
                      </span>
                    </div>

                    <div className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-2xs">
                      <span className="text-xs font-bold text-slate-400  block">
                        Atasan (SPV / SM)
                      </span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-base font-semibold text-slate-950 font-mono">
                          {emp360.supervisorScore.toFixed(1)}
                        </span>
                        <span className="text-xs text-slate-500 font-bold">/ 5.0</span>
                      </div>
                      <span className="text-xs text-sky-700 font-semibold block">
                        Kepatuhan &amp; Eksekusi
                      </span>
                    </div>

                    <div className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-2xs">
                      <span className="text-xs font-bold text-slate-400  block">
                        Mandiri (Self-Review)
                      </span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-base font-semibold text-slate-950 font-mono">
                          {emp360.selfScore.toFixed(1)}
                        </span>
                        <span className="text-xs text-slate-500 font-bold">/ 5.0</span>
                      </div>
                      <span className="text-xs text-slate-700 font-semibold block">
                        Refleksi Diri
                      </span>
                    </div>

                    <div className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-2xs">
                      <span className="text-xs font-bold text-slate-400  block">
                        Panel Penilai
                      </span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-base font-semibold text-slate-950 font-mono">
                          {emp360.respondentsCount}
                        </span>
                        <span className="text-xs text-slate-500 font-bold">Responden</span>
                      </div>
                      <span className="text-xs text-slate-700 font-semibold block">
                        Blind Tokenized
                      </span>
                    </div>
                  </div>

                  {/* Catatan Ulasan Kualitatif Anonim Rekan Kerja */}
                  {emp360.anonymousNotes && emp360.anonymousNotes.length > 0 && (
                    <div className="bg-white/90 p-3 rounded-xl border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-950  flex items-center gap-1.5">
                          <CheckCircle2 className="h-3 w-3 text-slate-600" />
                          <span>Ulasan Kualitatif Anonim Rekan Shift (Tercatat Resmi):</span>
                        </span>
                        <span className="text-xs text-slate-400 font-mono">
                          Identitas Penilai Dirahasiakan Mutlak
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {emp360.anonymousNotes.map((note, idx) => (
                          <div key={idx} className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 italic text-slate-700 text-xs leading-relaxed flex items-start space-x-1.5">
                            <span className="text-slate-500 font-bold text-xs shrink-0">&ldquo;</span>
                            <span className="flex-1">{note}</span>
                            <span className="text-slate-500 font-bold text-xs shrink-0">&rdquo;</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Feedback Evaluator & Rencana Pengembangan */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-1.5">
                    <span className="text-xs font-bold  text-slate-500 block">
                      Catatan &amp; Umpan Balik Store Manager / HRD:
                    </span>
                    <p className="text-slate-800 leading-relaxed italic bg-white p-3 rounded-xl border border-slate-200/80">
                      &quot;{report.evaluatorFeedback}&quot;
                    </p>
                  </div>

                  <div className="p-4 bg-slate-50/60 rounded-lg border border-slate-200 space-y-1.5">
                    <span className="text-xs font-bold  text-slate-700 block">
                      Rencana Pengembangan Karir (Development Plan):
                    </span>
                    <p className="text-slate-950 leading-relaxed bg-white p-3 rounded-xl border border-slate-200">
                      {report.developmentPlan}
                    </p>
                  </div>
                </div>

                {/* Lembar Tanda Tangan Digital Bipartit */}
                <div className="pt-4 border-t border-slate-200 grid grid-cols-2 gap-8 text-center text-xs">
                  <div className="space-y-12">
                    <span className="text-xs text-slate-600 font-medium block">
                      Evaluator Penilai (Store Manager / HRD)
                    </span>
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-900 underline">{report.evaluatorName}</p>
                      <p className="text-xs text-slate-500 font-mono">Tanda Tangan Digital Resmi Terverifikasi</p>
                    </div>
                  </div>

                  <div className="space-y-12">
                    <span className="text-xs text-slate-600 font-medium block">
                      Karyawan yang Dinilai (Pihak Kedua)
                    </span>
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-900 underline">{selectedReportCardEmp.fullName}</p>
                      <p className="text-xs text-slate-500 font-mono">NIK: {selectedReportCardEmp.nikKtp}</p>
                    </div>
                  </div>
                </div>

              </div>

              {/* Modal Footer Toolbar */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 print:hidden">
                <span className="text-xs text-slate-500">
                  Dokumen evaluasi berkala tersimpan secara aman di database HRIS Barokah Grup.
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingReportCardData({ ...report });
                      setIsEditReportCardModalOpen(true);
                    }}
                    className="px-3.5 py-2 border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    <span>Sesuaikan Nilai</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2 bg-ink-800 hover:bg-ink-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Cetak PDF Resmi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedReportCardEmp(null)}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition"
                  >
                    Tutup Rapor
                  </button>
                </div>
              </div>

            </div>
          </div>
        );
      })()}

      {/* ========================================================= */}
      {/* MODAL 2: FORM EDIT / PENYESUAIAN NILAI RAPOR KARYAWAN      */}
      {/* ========================================================= */}
      {isEditReportCardModalOpen && editingReportCardData && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-lg max-w-xl w-full shadow-xl border border-slate-200 overflow-hidden flex flex-col my-auto max-h-[90vh] duration-150">
            {/* Header */}
            <div className="p-5 bg-ink text-white flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-white/10 text-slate-200 rounded-lg border border-white/15">
                  <Edit2 className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-white">
                    Edit &amp; Evaluasi Nilai Rapor Karyawan
                  </h4>
                  <p className="text-xs text-slate-200">
                    {editingReportCardData.employeeName} ({editingReportCardData.employeeId}) • {editingReportCardData.positionTitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditReportCardModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              {/* Live Preview Skor */}
              <div className="p-4 bg-slate-50/80 rounded-lg border border-slate-200 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold  text-slate-700">
                    Kalkulasi Skor Otomatis
                  </span>
                  <h5 className="text-lg font-semibold text-slate-900">
                    {editingReportCardData.gradeLabel}
                  </h5>
                </div>
                <div className="text-right">
                  <span className="text-2xl font-semibold text-slate-700 font-mono">
                    {editingReportCardData.totalScore}
                  </span>
                  <span className="block text-xs font-bold text-slate-500">Grade: {editingReportCardData.grade}</span>
                </div>
              </div>

              {/* 6 Input Skor Slider/Number */}
              <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-200">
                <span className="text-xs font-semibold  text-slate-600 block">
                  Penilaian 6 Komponen Kinerja &amp; Pembelajaran (Skor 0 - 100):
                </span>

                {/* 1. Presensi */}
                <div className="space-y-1">
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>1. Kedisiplinan &amp; Presensi (Bobot 20%)</span>
                    <span className="font-mono text-sky-700">{editingReportCardData.attendanceScore}</span>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="100"
                    value={editingReportCardData.attendanceScore}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const res = calculateReportCardFinal(
                        val,
                        editingReportCardData.sopScore,
                        editingReportCardData.hospitalityScore,
                        editingReportCardData.competencyScore,
                        editingReportCardData.disciplineScore,
                        editingReportCardData.knowledgeScore
                      );
                      setEditingReportCardData({
                        ...editingReportCardData,
                        attendanceScore: val,
                        totalScore: res.totalScore,
                        grade: res.grade,
                        gradeLabel: res.gradeLabel,
                      });
                    }}
                    className="w-full accent-blue-600"
                  />
                </div>

                {/* 2. SOP & Kebersihan */}
                <div className="space-y-1">
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>2. Standar SOP &amp; Higienitas (Bobot 20%)</span>
                    <span className="font-mono text-emerald-700">{editingReportCardData.sopScore}</span>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="100"
                    value={editingReportCardData.sopScore}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const res = calculateReportCardFinal(
                        editingReportCardData.attendanceScore,
                        val,
                        editingReportCardData.hospitalityScore,
                        editingReportCardData.competencyScore,
                        editingReportCardData.disciplineScore,
                        editingReportCardData.knowledgeScore
                      );
                      setEditingReportCardData({
                        ...editingReportCardData,
                        sopScore: val,
                        totalScore: res.totalScore,
                        grade: res.grade,
                        gradeLabel: res.gradeLabel,
                      });
                    }}
                    className="w-full accent-emerald-600"
                  />
                </div>

                {/* 3. Hospitality */}
                <div className="space-y-1">
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>3. Pelayanan &amp; Hospitality (Bobot 15%)</span>
                    <span className="font-mono text-slate-700">{editingReportCardData.hospitalityScore}</span>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="100"
                    value={editingReportCardData.hospitalityScore}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const res = calculateReportCardFinal(
                        editingReportCardData.attendanceScore,
                        editingReportCardData.sopScore,
                        val,
                        editingReportCardData.competencyScore,
                        editingReportCardData.disciplineScore,
                        editingReportCardData.knowledgeScore
                      );
                      setEditingReportCardData({
                        ...editingReportCardData,
                        hospitalityScore: val,
                        totalScore: res.totalScore,
                        grade: res.grade,
                        gradeLabel: res.gradeLabel,
                      });
                    }}
                    className="w-full accent-purple-600"
                  />
                </div>

                {/* 4. Kompetensi Output */}
                <div className="space-y-1">
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>4. Kompetensi &amp; Kecepatan Output (Bobot 15%)</span>
                    <span className="font-mono text-amber-700">{editingReportCardData.competencyScore}</span>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="100"
                    value={editingReportCardData.competencyScore}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const res = calculateReportCardFinal(
                        editingReportCardData.attendanceScore,
                        editingReportCardData.sopScore,
                        editingReportCardData.hospitalityScore,
                        val,
                        editingReportCardData.disciplineScore,
                        editingReportCardData.knowledgeScore
                      );
                      setEditingReportCardData({
                        ...editingReportCardData,
                        competencyScore: val,
                        totalScore: res.totalScore,
                        grade: res.grade,
                        gradeLabel: res.gradeLabel,
                      });
                    }}
                    className="w-full accent-amber-600"
                  />
                </div>

                {/* 5. Knowledge, Training & Kuis LMS */}
                <div className="space-y-1">
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>5. Knowledge &amp; Kuis LMS (Bobot 15%)</span>
                    <span className="font-mono text-slate-700">{editingReportCardData.knowledgeScore}</span>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="100"
                    value={editingReportCardData.knowledgeScore}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const res = calculateReportCardFinal(
                        editingReportCardData.attendanceScore,
                        editingReportCardData.sopScore,
                        editingReportCardData.hospitalityScore,
                        editingReportCardData.competencyScore,
                        editingReportCardData.disciplineScore,
                        val
                      );
                      setEditingReportCardData({
                        ...editingReportCardData,
                        knowledgeScore: val,
                        totalScore: res.totalScore,
                        grade: res.grade,
                        gradeLabel: res.gradeLabel,
                      });
                    }}
                    className="w-full accent-indigo-600"
                  />
                </div>

                {/* 6. Disiplin */}
                <div className="space-y-1">
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>6. Rekam Jejak Disiplin (Bobot 15%)</span>
                    <span className="font-mono text-slate-900">{editingReportCardData.disciplineScore}</span>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="100"
                    value={editingReportCardData.disciplineScore}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const res = calculateReportCardFinal(
                        editingReportCardData.attendanceScore,
                        editingReportCardData.sopScore,
                        editingReportCardData.hospitalityScore,
                        editingReportCardData.competencyScore,
                        val,
                        editingReportCardData.knowledgeScore
                      );
                      setEditingReportCardData({
                        ...editingReportCardData,
                        disciplineScore: val,
                        totalScore: res.totalScore,
                        grade: res.grade,
                        gradeLabel: res.gradeLabel,
                      });
                    }}
                    className="w-full accent-slate-800"
                  />
                </div>
              </div>

              {/* Pilihan Rekomendasi Manajemen */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">
                  Rekomendasi Keputusan Manajemen:
                </label>
                <select
                  value={editingReportCardData.recommendation}
                  onChange={(e) => {
                    const rec = e.target.value as any;
                    let label = 'Direkomendasikan Perpanjang PKWT Periode Berikutnya';
                    if (rec === 'PROMOSI_LEADER') {
                      label = 'Direkomendasikan Promosi Level: Senior Kru / PIC Stasiun';
                    } else if (rec === 'PEMBINAAN_RETRAINING') {
                      label = 'Program Pembinaan & Pelatihan Ulang (Retraining 1 Bulan Evaluasi)';
                    } else if (rec === 'TIDAK_DIPERPANJANG') {
                      label = 'Tidak Direkomendasikan Perpanjangan Kontrak (Selesai Masa PKWT)';
                    }
                    setEditingReportCardData({
                      ...editingReportCardData,
                      recommendation: rec,
                      recommendationLabel: label,
                    });
                  }}
                  className="w-full p-2.5 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  <option value="PROMOSI_LEADER">Rekomendasi Promosi ke Senior / Leader Stasiun</option>
                  <option value="PERPANJANG_PKWT">Rekomendasi Perpanjang Kontrak Kerja (PKWT)</option>
                  <option value="PEMBINAAN_RETRAINING">Program Pembinaan &amp; Pelatihan Ulang (Retraining)</option>
                  <option value="TIDAK_DIPERPANJANG">Tidak Direkomendasikan Perpanjang Kontrak</option>
                </select>
              </div>

              {/* Catatan Evaluator */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">
                  Catatan &amp; Umpan Balik Evaluator (Store Manager / HRD):
                </label>
                <textarea
                  rows={2}
                  value={editingReportCardData.evaluatorFeedback}
                  onChange={(e) => setEditingReportCardData({ ...editingReportCardData, evaluatorFeedback: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              {/* Development Action Plan */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">
                  Rencana Pengembangan Karir (Development Plan):
                </label>
                <textarea
                  rows={2}
                  value={editingReportCardData.developmentPlan}
                  onChange={(e) => setEditingReportCardData({ ...editingReportCardData, developmentPlan: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end space-x-2">
              <button
                type="button"
                onClick={() => setIsEditReportCardModalOpen(false)}
                className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-100 transition"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmployeesReportCards((prev) => ({
                    ...prev,
                    [editingReportCardData.employeeId]: editingReportCardData,
                  }));
                  setIsEditReportCardModalOpen(false);
                  showToast(`Rapor performa staf ${editingReportCardData.employeeName} berhasil diperbarui!`);
                }}
                className="px-4 py-2 bg-ink-800 hover:bg-ink-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Simpan Perubahan Rapor</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: TAMBAH & EDIT MASTER DATA OUTLET CABANG            */}
      {/* ========================================================= */}

    </AppShell>
  );
}
