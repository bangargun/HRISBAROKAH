'use client';

import React, { useState } from 'react';
import { AiSopStudio, AiSopModal, AiSopOfficialViewerModal, GeneratedSopDocument } from '@/components/AiSopGenerator';
import DailyReportsModule from '@/components/DailyReportsModule';
import { ClauseLibrary } from '@/components/LegalDocsModule';
import PayrollSettingsModule from '@/components/PayrollSettingsModule';
import SopLibrary from './SopLibrary';
import type { SopDocId } from './SopDocument';

/** Menu SOP: pustaka SOP, template, laporan harian cabang, klausul baku dan aturan gaji standar. */
export default function SopModule({
  subTab,
  onSubTab,
  showToast,
  employeesCount,
  onOpenDoc,
  onUseClause,
  aiModalOpen,
  onCloseAiModal,
}: {
  subTab: string;
  onSubTab: (tab: string) => void;
  showToast: (msg: string) => void;
  employeesCount: number;
  onOpenDoc: (doc: SopDocId) => void;
  onUseClause: (text: string) => void;
  aiModalOpen: boolean;
  onCloseAiModal: () => void;
}) {
  const [viewingAiCustomSop, setViewingAiCustomSop] = useState<GeneratedSopDocument | null>(null);

  // Hasil template dibuka sebagai naskah; HR mencetaknya ke PDF lalu mengunggahnya di "SOP untuk kru"
  const handleSaveGeneratedSop = (newSop: GeneratedSopDocument) => {
    setViewingAiCustomSop(newSop);
    showToast('Naskah siap. Simpan sebagai PDF lewat tombol cetak, lalu unggah di Pustaka SOP → SOP untuk kru.');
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
              ) : subTab === 'clause-library' ? (
                <ClauseLibrary onUse={onUseClause} />
              ) : subTab === 'outlet-standard' ? (
                <PayrollSettingsModule />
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

                  <SopLibrary showToast={showToast} />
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
