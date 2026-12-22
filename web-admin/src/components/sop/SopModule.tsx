'use client';

import React, { useState } from 'react';
import { AiSopStudio, AiSopOfficialViewerModal, GeneratedSopDocument } from '@/components/AiSopGenerator';
import DailyReportsModule from '@/components/DailyReportsModule';
import { ClauseLibrary } from '@/components/LegalDocsModule';
import SopLibrary from './SopLibrary';
import StandardRules from './StandardRules';
import type { SopDocId } from './SopDocument';

/** Menu SOP: pustaka SOP, template, laporan harian cabang, klausul baku dan aturan gaji standar. */
export default function SopModule({
  subTab,
  onSubTab,
  showToast,
  employeesCount,
  onOpenDoc,
  onUseClause,
}: {
  subTab: string;
  onSubTab: (tab: string) => void;
  showToast: (msg: string) => void;
  employeesCount: number;
  onOpenDoc: (doc: SopDocId) => void;
  onUseClause: (text: string) => void;
}) {
  const [viewingAiCustomSop, setViewingAiCustomSop] = useState<GeneratedSopDocument | null>(null);

  // Hasil template dibuka sebagai naskah; HR mencetaknya ke PDF lalu mengunggahnya di Pustaka SOP
  const handleSaveGeneratedSop = (newSop: GeneratedSopDocument) => {
    setViewingAiCustomSop(newSop);
    showToast('Naskah siap. Simpan sebagai PDF lewat tombol cetak, lalu unggah di Pustaka SOP.');
  };

  return (
    <>
      {subTab === 'ai-sop-generator' ? (
        <AiSopStudio onSaveSop={handleSaveGeneratedSop} showToast={showToast} employeesCount={employeesCount} />
      ) : subTab === 'daily-store-reports' ? (
        <DailyReportsModule />
      ) : subTab === 'clause-library' ? (
        <ClauseLibrary onUse={onUseClause} />
      ) : subTab === 'outlet-standard' ? (
        <StandardRules />
      ) : (
        <SopLibrary showToast={showToast} onOpenDoc={onOpenDoc} onTemplate={() => onSubTab('ai-sop-generator')} />
      )}
      <AiSopOfficialViewerModal sop={viewingAiCustomSop} onClose={() => setViewingAiCustomSop(null)} showToast={showToast} />
    </>
  );
}
