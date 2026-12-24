'use client';

import React from 'react';
import { Inbox as InboxIcon, X } from 'lucide-react';
import { AdminRequest, REQUEST_TYPE_LABEL } from '@/lib/requests';

/** Pemberitahuan di pojok layar saat pengajuan baru masuk; bertahan sampai dibuka atau ditutup. */
export default function InboxNotice({ arrivals, onOpen, onDismiss }: { arrivals: AdminRequest[]; onOpen: (id: string | null) => void; onDismiss: () => void }) {
  const first = arrivals[0];
  return (
    <div role="status" aria-live="polite" className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm empty:hidden">
      {first && (
        <div className="pita flex items-start gap-3 rounded-lg border-l-4 border-brand-400 bg-ink-800 p-4 text-sm text-white shadow-lg">
          <InboxIcon className="mt-0.5 h-5 w-5 shrink-0 text-brand-300" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{arrivals.length === 1 ? 'Pengajuan baru masuk' : `${arrivals.length} pengajuan baru masuk`}</p>
            <p className="mt-0.5 text-slate-300">
              {first.employee.fullName}, {REQUEST_TYPE_LABEL[first.type]}
              {arrivals.length > 1 && ` dan ${arrivals.length - 1} lainnya`}
            </p>
            <button type="button" onClick={() => onOpen(arrivals.length === 1 ? first.id : null)} className="btn btn-primary btn-sm mt-3 min-h-11 sm:min-h-8">
              Buka Persetujuan
            </button>
          </div>
          <button type="button" onClick={onDismiss} aria-label="Tutup pemberitahuan" className="-m-2 rounded p-2 text-slate-300 hover:text-white">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
