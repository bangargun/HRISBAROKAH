'use client';

import React, { useState } from 'react';
import {
  ChevronRight,
} from 'lucide-react';
import { AiSopStudio, AiSopModal, AiSopOfficialViewerModal, GeneratedSopDocument } from '@/components/AiSopGenerator';
import DailyReportsModule from '@/components/DailyReportsModule';
import type { SopDocId } from './SopDocument';

/** Menu SOP: pustaka SOP, template SOP dan laporan harian cabang. */
export default function SopModule({
  subTab,
  onSubTab,
  showToast,
  employeesCount,
  onOpenDoc,
  onShowDetail,
  aiModalOpen,
  onCloseAiModal,
}: {
  subTab: string;
  onSubTab: (tab: string) => void;
  showToast: (msg: string) => void;
  employeesCount: number;
  onOpenDoc: (doc: SopDocId) => void;
  onShowDetail: (detail: { title: string; category: string; data: Record<string, any> }) => void;
  aiModalOpen: boolean;
  onCloseAiModal: () => void;
}) {
  const [sopList, setSopList] = useState<any[]>([
    {
      id: 'SOP-HR-008',
      skNumber: '008/HR-ATT/2026/BAROKAH',
      title: 'SOP Prosedur Pengajuan & Verifikasi Koreksi Presensi (Kelupaan Clock-In / Clock-Out) Serta Batas Toleransi Kelalaian',
      category: 'SDM & OPERASIONAL RESTO (BAROKAH GRUP)',
      compliance: 100,
      signedCount: `${employeesCount}/${employeesCount} Staf`,
      updatedAt: '25 Oktober 2026',
      author: 'Direksi & Manajemen Barokah Grup',
      isOfficialDocument: true,
      summary: 'Mengatur mekanisme penyelamatan hak upah staf resto yang lupa melakukan absensi biometrik (lupa masuk, lupa pulang, atau lupa keduanya). Guardrails ketat: (1) Wajib diajukan maksimal H+1 (1x24 jam) dan sebelum tanggal cut-off payroll (tgl 5). (2) Wajib ada saksi kehadiran fisik dari Store Leader / rekan stasiun kerja atau rekaman CCTV resto. (3) Otoritas persetujuan 100% di Admin HR / Store Manager via Web Admin. (4) Batas toleransi wajar maksimal 2x sebulan bebas denda (gaji & uang makan utuh). Ke-3 kali dan seterusnya dalam bulan berjalan: kehadiran fisik diakui (gaji pokok cair), namun uang makan harian Rp 20.000 ditiadakan (hangus) sebagai sanksi kelalaian berulang.',
    },
    {
      id: 'SOP-HR-007',
      skNumber: '007/HR-LEAVE/2026/BAROKAH',
      title: 'SOP Cuti Tahunan Berjenjang Berdasarkan Masa Kerja & Ketentuan Upah Terhitung',
      category: 'SDM & PENGGAJIAN (BAROKAH GRUP)',
      compliance: 100,
      signedCount: `${employeesCount}/${employeesCount} Staf`,
      updatedAt: '22 Oktober 2026',
      author: 'Direksi & Manajemen Barokah Grup',
      isOfficialDocument: true,
      summary: 'Mengatur hak cuti tahunan berjenjang dengan upah terhitung (dibayar penuh) berdasarkan loyalitas masa kerja: 1 tahun dapat 1 hari, 2 tahun dapat 2 hari, dan bertambah 1 hari per tahun masa kerja berikutnya. Guardrails ketat: Dilarang digabung dengan libur reguler, dilarang diambil di weekend atau libur nasional, dan dilarang menyambung sebelum/sesudah libur Lebaran (Idul Fitri). Menjadi rujukan klausul PKWT.',
    },
    {
      id: 'SOP-HR-006',
      skNumber: '006/HR-LEAVE/2026/BAROKAH',
      title: 'SOP Hak Libur Operasional, Cuti Khusus, Izin Musibah & Ketentuan Upah Prorata',
      category: 'SDM & PENGGAJIAN (BAROKAH GRUP)',
      compliance: 100,
      signedCount: `${employeesCount}/${employeesCount} Staf`,
      updatedAt: '22 Oktober 2026',
      author: 'Direksi & Manajemen Barokah Grup',
      isOfficialDocument: true,
      summary: 'Pedoman baku hak libur resto: Libur reguler 2 hari/bln (tanpa libur nasional/tanggal merah). Cuti dibayar penuh: Menikah (3 hari), duka cita keluarga inti (3 hari pertama dari 7 hari), duka serumah (1 hari), istri melahirkan/keguguran (2 hari), kebakaran (3 hari), kebanjiran (2 hari). Sakit rawat inap RS: maks 3 hari gaji pokok (tanpa uang makan & lembur). Cuti unpaid (potong prorata Gaji Pokok/30 hari, tanpa uang makan & lembur): Urus nikah/cerai (2 hari), sisa duka inti (4 hari), melahirkan karyawati 30 hari (27 hari unpaid), keguguran 14 hari (11 hari unpaid), umroh 14 hari. Menjadi rujukan klausul PKWT & payroll.',
    },
    {
      id: 'SOP-HR-005',
      skNumber: '005/HR-PAY/2026/BAROKAH',
      title: 'SOP Ketentuan Gaji Pokok & Tunjangan Lama Bekerja Berdasarkan Masa Kerja',
      category: 'SDM & PENGGAJIAN (BAROKAH GRUP)',
      compliance: 100,
      signedCount: `${employeesCount}/${employeesCount} Staf`,
      updatedAt: '21 Oktober 2026',
      author: 'Direksi & Manajemen Barokah Grup',
      isOfficialDocument: true,
      summary: 'Mengatur skema gaji pokok berdasarkan masa kerja (< 3 bulan Rp 1jt, >= 3 bulan Rp 1.2jt untuk staf operasional) dan tunjangan lama bekerja dalam blok 6 bulanan: Bulan 1-6 Rp 0; Bulan 7-12 Rp 100.000; Bulan 13-18 Rp 200.000; Bulan 19-24 Rp 250.000; dan bertambah Rp 50.000 setiap kelipatan 6 bulan seterusnya. Hak tunjangan mulai dicairkan pada periode +1 bulan setelah masa kerja terpenuhi.',
    },
    {
      id: 'SOP-HR-004',
      skNumber: '004/HR-PAY/2026/BAROKAH',
      title: 'SOP Skema Penggajian Karyawan Baru (Onboarding Payroll 3 Bulan Pertama)',
      category: 'SDM & PENGGAJIAN (BAROKAH GRUP)',
      compliance: 100,
      signedCount: `${employeesCount}/${employeesCount} Staf`,
      updatedAt: '21 Oktober 2026',
      author: 'Direksi & Manajemen Barokah Grup',
      isOfficialDocument: true,
      summary: 'Mengatur skema cut-off tgl 6 s/d tgl 5 & payday tgl 10 (mengikuti SOP sebelumnya). Khusus staf baru: Bulan 1 menerima gaji penuh setelah genap 1 bulan bekerja (cth: masuk 10 Mei, gajian 10 Juni full); Bulan 2 penyesuaian prorata tgl 10 Juni s/d 5 Juli (cair tgl 10 Juli); Bulan 3 dan seterusnya full normal (siklus tgl 6 s/d tgl 5, cair tgl 10). Pasal 4.2: Karyawan baru belum genap 3 bulan bekerja dilarang kasbon.',
    },
    {
      id: 'SOP-HR-003',
      skNumber: '003/IV/2026/SOP-BAROKAH',
      title: 'SOP Jam Kerja, Jam Operasional, Kehadiran, Libur & Sanksi (01 April 2026)',
      category: 'OPERASIONAL & SDM (BAROKAH GRUP)',
      compliance: 100,
      signedCount: `${employeesCount}/${employeesCount} Staf`,
      updatedAt: '01 April 2026',
      author: 'Direksi & Manajemen Barokah Grup',
      isOfficialDocument: true,
      summary: 'Mengatur jam operasional & lembur resto, kuota harian (< 8 staf maks 1, >= 8 staf maks 2), denda off weekend Rp 200rb, denda off libur nasional Rp 250rb (dengan konfirmasi SK/edaran Peak Season), sakit rawat inap RS <= 3 hari upah pokok dapat (uang makan & lembur tidak dapat), pengajuan mendadak < H-3 weekday denda Rp 50rb, dan jatah off habis denda Rp 15k (staf) / Rp 25k (leader).',
    },
    {
      id: 'SOP-HR-001',
      skNumber: '001/V/2025/ADM-APS',
      title: 'Petunjuk Teknis Pengajuan Jatah Libur (Off) & Kompensasi Insentif',
      category: 'SDM & OPERASIONAL (AYAM PECAK 2001 SEAFOOD)',
      compliance: 96,
      signedCount: `${employeesCount}/${employeesCount} Staf`,
      updatedAt: '25 Mei 2025',
      author: 'Arif Gunawan Panggabean (Manajemen)',
      isOfficialDocument: true,
      summary: 'Dokumen historis unit Ayam Pecak 2001: Mengatur hak 2 hari off/bln, insentif tidak ambil off Rp 75.000/hari, dan kuota. Catatan: Ketentuan denda tanggal merah, denda off mendadak, dan kuota cabang telah diselaraskan mengikuti SOP-HR-003 & SOP-HR-006 tahun 2026.',
    },
    {
      id: 'SOP-HR-002',
      skNumber: '002/HR-FIN/2026/APS',
      title: 'Pedoman, Batas Plafon & Prosedur Pinjaman Kasbon Karyawan',
      category: 'SDM & KEUANGAN (BAROKAH GRUP)',
      compliance: 98,
      signedCount: `${employeesCount}/${employeesCount} Staf`,
      updatedAt: '18 Okt 2026',
      author: 'Arif Gunawan Panggabean (Manajemen HRD)',
      isOfficialDocument: true,
      summary: 'Pedoman kasbon darurat: Syarat masa kerja minimal 3 bulan (genap onboarding sesuai SOP-HR-004 Pasal 4.2), batas maksimal 50% gaji pokok, jendela pengajuan H+10 s.d. H-10 gajian, pencairan kas harian outlet maks Rp 500.000/hari bertahap, dan pelunasan saat resign.',
    },
    {
      id: 'SOP-KITCHEN-01',
      skNumber: '002/KITCHEN/2025',
      title: 'Standar Hygiene Dapur, Grooming & Cuci Tangan 6 Langkah',
      category: 'KITCHEN (BOH)',
      compliance: 94,
      signedCount: `${employeesCount}/${employeesCount} Staf`,
      updatedAt: '01 Okt 2026',
      author: 'Head Kitchen',
      isOfficialDocument: false,
      summary: 'Seragam bersih disetrika, celemek higienis, penutup kepala/hairnet wajib di area dapur, kuku rapi dan mencuci tangan setiap 30 menit.',
    },
    {
      id: 'SOP-KITCHEN-02',
      skNumber: '003/RECIPE/2025',
      title: 'Gramatur Baku Marinasi & Porsi Ayam Bakar Taliwang',
      category: 'KITCHEN (BOH)',
      compliance: 100,
      signedCount: '24/24 Cook',
      updatedAt: '28 Sep 2026',
      author: 'Executive Chef',
      isOfficialDocument: false,
      summary: 'Standar gramatur marinasi bumbu ayam bakar dan takaran porsi baku penyajian.',
    },
    {
      id: 'SOP-SERVICE-01',
      skNumber: '004/SERVICE/2025',
      title: 'Standar Table Service, Greeting & Penanganan Keluhan Tamu',
      category: 'SERVICE (FOH)',
      compliance: 88,
      signedCount: '35/40 Waiter',
      updatedAt: '15 Sep 2026',
      author: 'Floor Manager',
      isOfficialDocument: false,
      summary: 'Standar pelayanan meja, 3S (Senyum, Salam, Sapa), dan SOP penyajian minuman maks 5 menit, makanan maks 15 menit.',
    },
  ]);

  const [viewingAiCustomSop, setViewingAiCustomSop] = useState<GeneratedSopDocument | null>(null);

  const handleSaveGeneratedSop = (newSop: GeneratedSopDocument) => {
    const newEntry = {
      id: newSop.id,
      skNumber: newSop.skNumber,
      title: newSop.title,
      category: newSop.category,
      compliance: 100,
      signedCount: `${employeesCount}/${employeesCount} Staf`,
      updatedAt: newSop.effectiveDate,
      author: newSop.author,
      isOfficialDocument: true,
      summary: newSop.summary,
      rawGeneratedDoc: newSop,
    };
    setSopList((prev: any) => [newEntry, ...prev]);
    showToast(`Berhasil! "${newSop.title}" telah didaftarkan ke Pustaka Master SOP Barokah Grup.`);
  };

  return (
    <>
            <div className="space-y-5">
              {subTab === 'ai-sop-generator' ? (
                <AiSopStudio
                  onSaveSop={handleSaveGeneratedSop}
                  showToast={showToast}
                  employeesCount={employeesCount}
                />
              ) : subTab === 'daily-store-reports' ? (
                <DailyReportsModule />
              ) : (
                <div className="space-y-5">
                  {/* Official SOP Banner */}
                  <section className="card space-y-4 p-4" aria-labelledby="sop-library-heading">
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                      <div className="space-y-1">
                        <h2 id="sop-library-heading" className="text-base font-semibold text-slate-900">
                          Pustaka SOP
                        </h2>
                        <p className="max-w-2xl text-sm text-slate-600">
                          Pedoman resmi Barokah Grup &amp; Ayam Pecak 2001 Seafood untuk seluruh staf FOH dan BOH. Aturan di sini dipakai
                          untuk validasi presensi, pengajuan cuti/libur, dan komponen denda pada payroll.
                        </p>
                      </div>
                      <button type="button" onClick={() => onSubTab('ai-sop-generator')} className="btn btn-secondary shrink-0">
                        Buka Template SOP
                      </button>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-medium text-slate-600">Naskah SOP resmi</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => onOpenDoc('SOP-HR-008')} className="btn btn-sm btn-secondary">
                          SOP Lupa Absen (008)
                        </button>
                        <button type="button" onClick={() => onOpenDoc('SOP-HR-007')} className="btn btn-sm btn-secondary">
                          SOP Cuti Tahunan (007)
                        </button>
                        <button type="button" onClick={() => onOpenDoc('SOP-HR-006')} className="btn btn-sm btn-secondary">
                          SOP Cuti &amp; Sakit (006)
                        </button>
                        <button type="button" onClick={() => onOpenDoc('SOP-HR-005')} className="btn btn-sm btn-secondary">
                          SOP Tunjangan Lama Bekerja
                        </button>
                        <button type="button" onClick={() => onOpenDoc('SOP-HR-004')} className="btn btn-sm btn-secondary">
                          SOP Gaji Kru Baru (Onboarding)
                        </button>
                        <button type="button" onClick={() => onOpenDoc('SOP-HR-003')} className="btn btn-sm btn-secondary">
                          SOP Jam Kerja 2026
                        </button>
                        <button type="button" onClick={() => onOpenDoc('SOP-HR-001')} className="btn btn-sm btn-secondary">
                          Juknis Libur No. 001/V/2025
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Grid SOP Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {sopList.map((sop: any) => {
                      const isOfficialAttendanceCorrection = sop.id === 'SOP-HR-008';
                      const isOfficialAnnualLeave = sop.id === 'SOP-HR-007';
                      const isOfficialUnpaid = sop.id === 'SOP-HR-006';
                      const isOfficialTenure = sop.id === 'SOP-HR-005';
                      const isOfficialOnboarding = sop.id === 'SOP-HR-004';
                      const isOfficial2026 = sop.id === 'SOP-HR-003';
                      const isOfficial2025 = sop.id === 'SOP-HR-001';
                      const isAiGenerated = !!sop.rawGeneratedDoc;
                      const isOfficial = isOfficialAttendanceCorrection || isOfficialAnnualLeave || isOfficialUnpaid || isOfficialTenure || isOfficialOnboarding || isOfficial2026 || isOfficial2025 || isAiGenerated;
                      return (
                        <div
                          key={sop.id}
                          className={`rounded-lg border bg-white p-4 space-y-3 ${
                            isOfficial ? 'border-slate-300' : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex justify-between items-start gap-2">
                            <span className={`badge ${isOfficial ? 'badge-success' : 'badge-neutral'}`}>
                              {isAiGenerated ? 'Dari template' : sop.category.split('(')[0]}
                            </span>
                            <span className="text-xs font-mono font-bold text-slate-500">{sop.id}</span>
                          </div>

                          <div>
                            {sop.skNumber && (
                              <span className="text-xs font-mono text-amber-700 font-bold block mb-0.5">
                                SK: {sop.skNumber}
                              </span>
                            )}
                            <h4 className="font-semibold text-xs text-slate-900 leading-snug">
                              {sop.title}
                            </h4>
                          </div>

                          <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                            {sop.summary}
                          </p>

                          <div className="space-y-1 pt-1 border-t border-slate-100">
                            <div className="flex justify-between text-xs">
                              <span className="text-slate-500">Tanda Tangan Staf:</span>
                              <span className="font-bold text-emerald-700">{sop.signedCount} ({sop.compliance}%)</span>
                            </div>
                            <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                              <div
                                className={`h-2 rounded-full ${isAiGenerated ? 'bg-ink-800' : isOfficialAnnualLeave ? 'bg-ink-800' : isOfficialUnpaid ? 'bg-sky-500' : isOfficial ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                style={{ width: `${sop.compliance}%` }}
                              ></div>
                            </div>
                          </div>

                          <div className="flex justify-between items-center pt-2 text-xs text-slate-500 border-t border-slate-100">
                            <span>Disahkan: {sop.updatedAt}</span>
                            <button
                              onClick={() => {
                                if (isAiGenerated && sop.rawGeneratedDoc) {
                                  setViewingAiCustomSop(sop.rawGeneratedDoc);
                                } else if (isOfficialAttendanceCorrection) {
                                  onOpenDoc('SOP-HR-008');
                                } else if (isOfficialAnnualLeave) {
                                  onOpenDoc('SOP-HR-007');
                                } else if (isOfficialUnpaid) {
                                  onOpenDoc('SOP-HR-006');
                                } else if (isOfficialTenure) {
                                  onOpenDoc('SOP-HR-005');
                                } else if (isOfficialOnboarding) {
                                  onOpenDoc('SOP-HR-004');
                                } else if (isOfficial2026) {
                                  onOpenDoc('SOP-HR-003');
                                } else if (isOfficial2025) {
                                  onOpenDoc('SOP-HR-001');
                                } else {
                                  onShowDetail({
                                    title: `SOP: ${sop.title}`,
                                    category: sop.category,
                                    data: {
                                      'Kode Dokumen': sop.id,
                                      'Nomor SK': sop.skNumber || '-',
                                      'Judul SOP': sop.title,
                                      'Divisi Terkait': sop.category,
                                      'Pejabat Pengesah': sop.author || 'Manajemen',
                                      'Persentase Dibaca': `${sop.compliance}%`,
                                      'Jumlah Staf TTD': sop.signedCount,
                                      'Ringkasan Regulasi': sop.summary || '-',
                                      'Terakhir Diperbarui': sop.updatedAt,
                                    },
                                  });
                                }
                              }}
                              className={`font-semibold text-xs flex items-center space-x-1 ${
                                isAiGenerated
                                  ? 'text-slate-700 hover:text-slate-900 bg-slate-50 px-2 py-1 rounded-lg'
                                  : isOfficial
                                  ? 'text-amber-700 hover:text-amber-900 bg-amber-100 px-2 py-1 rounded-lg'
                                  : 'text-sky-600 hover:text-sky-800'
                              }`}
                            >
                              <span>{isOfficial ? 'Buka Naskah SOP' : 'Lihat Dokumen'}</span>
                              <ChevronRight className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
      <AiSopModal
        isOpen={aiModalOpen}
        onClose={() => onCloseAiModal()}
        onSaveSop={handleSaveGeneratedSop}
        showToast={showToast}
        employeesCount={employeesCount}
      />

      {/* ========================================================= */}
      {/* AI GENERATED OFFICIAL SOP VIEWER MODAL                    */}
      {/* ========================================================= */}
      <AiSopOfficialViewerModal
        sop={viewingAiCustomSop}
        onClose={() => setViewingAiCustomSop(null)}
        showToast={showToast}
      />
    </>
  );
}
