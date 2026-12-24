'use client';

import React, { useEffect, useRef } from 'react';

/**
 * Dialog modal standar: judul berlabel, Escape dan klik latar menutup,
 * fokus ke kontrol pertama saat dibuka (tidak berpindah saat mengetik).
 */
export default function Dialog({
  title,
  onClose,
  children,
  wide = false,
  bar,
  anchor,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Form panjang (mis. data cabang) memakai dialog lebih lebar; `full` untuk tabel */
  wide?: boolean | 'full';
  /** Pengganti judul, memenuhi tepi atas dialog; `null` bila isinya sudah membawa kepala sendiri */
  bar?: React.ReactNode;
  /** Kotak yang diklik: di layar lebar dialog terbuka di sampingnya, bukan di tengah */
  anchor?: DOMRect | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current
      ?.querySelector<HTMLElement>('textarea, input:not([disabled]), select:not([disabled]), button')
      ?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Ada dialog lain di atasnya: biarkan dialog itu yang menangani
      if (ref.current?.querySelector('[role="dialog"]')) return;
      if (e.key === 'Escape') {
        closeRef.current();
        return;
      }
      // Tab berputar di dalam dialog, tidak lari ke halaman di belakangnya
      if (e.key !== 'Tab' || !ref.current) return;
      const items = Array.prototype.slice.call(
        ref.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ) as HTMLElement[];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, []);

  const floating = !!anchor && window.innerWidth >= 1024;
  useEffect(() => {
    const el = ref.current;
    if (!floating || !anchor || !el) return;
    // Isi bisa memanjang (rincian dibuka), jadi letaknya dihitung ulang
    const place = () => {
      const right = anchor.right + 8;
      const left = right + el.offsetWidth <= window.innerWidth - 8 ? right : anchor.left - el.offsetWidth - 8;
      el.style.left = `${Math.max(8, left)}px`;
      el.style.top = `${Math.max(8, Math.min(anchor.top - 40, window.innerHeight - el.offsetHeight - 8))}px`;
    };
    place();
    const seen = new ResizeObserver(place);
    seen.observe(el);
    return () => seen.disconnect();
  }, [floating, anchor]);

  return (
    <div className={`fixed inset-0 z-50 !m-0 ${floating ? '' : 'flex items-center justify-center bg-black/50 p-4'}`} onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[90vh] w-full ${wide === 'full' ? 'max-w-6xl' : wide ? 'max-w-2xl' : 'max-w-md'} space-y-3 overflow-y-auto rounded-lg bg-white p-5 text-sm ${floating ? 'absolute border border-slate-400 shadow-2xl' : 'shadow-xl'}`}
      >
        {bar === null ? null : bar ? <div className="-mx-5 -mt-5 bg-ink px-5 py-3 text-white">{bar}</div> : <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
        {children}
      </div>
    </div>
  );
}
