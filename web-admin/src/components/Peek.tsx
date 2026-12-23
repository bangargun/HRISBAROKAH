'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

interface PeekAt {
  id: string;
  left: number;
  top: number;
  width: number;
  /** Tepi atas baris; diisi bila kartu dibuka di bawah baris, supaya bisa pindah ke atasnya saat layar habis */
  rowTop?: number;
}

/**
 * Pratinjau saat nama disorot tetikus. Jeda singkat: kursor yang hanya lewat tidak memunculkan kartu,
 * dan kursor sempat pindah ke kartunya. `below` membuka kartu di bawah baris agar isi baris tetap terlihat;
 * `beside` di samping kartu outlet, di sisi yang lebih lapang.
 */
export function usePeek({ width: max, min, below = false, beside = false }: { width: number; min: number; below?: boolean; beside?: boolean }) {
  const [peek, setPeek] = useState<PeekAt | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const keep = () => clearTimeout(timer.current);
  const close = useCallback(() => {
    clearTimeout(timer.current);
    setPeek(null);
  }, []);
  const leave = () => {
    keep();
    timer.current = setTimeout(() => setPeek(null), 200);
  };
  const enter = (e: React.PointerEvent<HTMLElement>, id: string) => {
    if (e.pointerType !== 'mouse') return;
    const name = e.currentTarget.getBoundingClientRect();
    // Berhenti sebelum kolom aksi supaya tombolnya tetap bisa ditekan
    const rowEl = e.currentTarget.closest('tr, li')!;
    const row = rowEl.getBoundingClientRect();
    const edge = rowEl.querySelector('[data-actions]')?.getBoundingClientRect().left ?? row.right;
    let left = name.right + 12;
    let width = Math.min(max, edge - left - 8);
    if (beside) {
      const room = window.innerWidth - row.right;
      width = Math.min(max, Math.max(room, row.left) - 16);
      left = room >= row.left ? row.right + 8 : row.left - 8 - width;
    }
    keep();
    if (width < min) return;
    const at: PeekAt = { id, left, width, top: below ? row.bottom + 4 : name.top, rowTop: below ? row.top : undefined };
    timer.current = setTimeout(() => setPeek(at), peek ? 80 : 250);
  };

  useEffect(() => {
    if (!peek) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPeek(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [peek]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return { peek, enter, leave, keep, close };
}

/** Kartu pratinjau. Isi yang sama terbuka lewat klik atau Enter, jadi disembunyikan dari pembaca layar. */
export function PeekCard({ api, className = '', children }: { api: ReturnType<typeof usePeek>; className?: string; children: React.ReactNode }) {
  const at = api.peek;
  if (!at) return null;
  return (
    <div
      key={at.id}
      aria-hidden
      ref={(el) => {
        if (!el) return;
        const lowest = window.innerHeight - el.offsetHeight - 8;
        const top = at.top > lowest && at.rowTop !== undefined && at.rowTop - el.offsetHeight - 4 >= 8 ? at.rowTop - el.offsetHeight - 4 : Math.min(at.top, lowest);
        el.style.top = `${Math.max(8, top)}px`;
      }}
      onPointerEnter={api.keep}
      onPointerLeave={api.leave}
      style={{ left: at.left, width: at.width }}
      className={`fixed z-40 max-h-[calc(100vh-1rem)] overflow-y-auto overscroll-contain rounded-lg border border-slate-300 bg-white text-sm shadow-xl ${className}`}
    >
      {children}
    </div>
  );
}
