import React from 'react';

const BRAND_TINT: [RegExp, string][] = [
  [/surabaya/i, 'bg-red-700 text-white'],
  [/pecel\s*lele/i, 'bg-yellow-300 text-ink'],
  [/pecak/i, 'bg-sky-300 text-ink'],
  [/barokah|kantor/i, 'bg-emerald-700 text-white'],
];
/** Warna satu outlet mengikuti mereknya, dibaca dari nama (dan merek bila ada). */
export const outletTint = (name: string, active = true) =>
  !active ? 'bg-slate-700 text-white' : (BRAND_TINT.find(([re]) => re.test(name))?.[1] ?? 'bg-violet-800 text-white');

export const OutletCards = ({ children }: { children: React.ReactNode }) => (
  <ul className="grid gap-4 bg-canvas p-4 text-sm sm:grid-cols-2 sm:px-8 sm:py-6 xl:grid-cols-3">{children}</ul>
);

/** Angka kecil di badan kartu: label kiri, isi kanan. */
export const CardFact = ({ label, tone = 'text-slate-900', children }: { label: string; tone?: string; children: React.ReactNode }) => (
  <span className="flex justify-between gap-4 py-1">
    <span className="shrink-0 text-slate-600">{label}</span>
    <span className={`text-right font-medium tabular-nums ${tone}`}>{children}</span>
  </span>
);

/** Kartu satu outlet (atau satu materi/kuis/sesi di Pelatihan); warna kepalanya sama dengan kepala halaman yang dibukanya. */
export default function OutletCard({
  tint,
  name,
  nameHover,
  sub,
  total,
  stacked = false,
  footer,
  due = false,
  actions,
  onOpen,
  children,
}: {
  tint: string;
  name: string;
  nameHover?: Pick<React.HTMLAttributes<HTMLElement>, 'onPointerEnter' | 'onPointerLeave'>;
  sub?: string;
  total: [React.ReactNode, string];
  /** Angka panjang (rupiah) ditaruh di bawah nama, bukan di sampingnya */
  stacked?: boolean;
  footer?: React.ReactNode;
  /** Kaki kartu hitam: ada yang harus dikerjakan. Bukan kuning, karena kuning warna merek Pecel Lele */
  due?: boolean;
  actions?: React.ReactNode;
  /** Kosong = kartu tidak membuka apa pun */
  onOpen?: () => void;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-lg">
      <button type="button" disabled={!onOpen} onClick={onOpen} className="group flex w-full flex-1 flex-col text-left focus-visible:!-outline-offset-2">
        <span className={`flex min-h-[6.25rem] w-full justify-between gap-x-4 gap-y-3 p-4 ${stacked ? 'flex-col' : 'items-start'} ${tint}`}>
          <span className="min-w-0">
            <span {...nameHover} className="block text-balance font-judul text-base font-bold leading-snug underline-offset-4 group-enabled:group-hover:underline">{name}</span>
            {sub && <span className="mt-0.5 block text-xs">{sub}</span>}
          </span>
          <span className={stacked ? 'block' : 'shrink-0 text-right'}>
            <span className={`block font-judul font-bold leading-none tabular-nums ${stacked ? 'text-2xl' : 'text-4xl'}`}>{total[0]}</span>
            <span className="mt-1 block text-xs">{total[1]}</span>
          </span>
        </span>
        <span className="block w-full flex-1 p-4">{children}</span>
        {footer && <span className={`block w-full px-4 py-2.5 ${due ? 'bg-ink font-semibold text-white' : 'border-t border-slate-200 text-slate-600'}`}>{footer}</span>}
      </button>
      {actions}
    </li>
  );
}
