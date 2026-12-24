import React from 'react';

/** Baris saringan di pita, tepat di bawah sub-menu. */
export const BAR = 'pita flex shrink-0 flex-wrap gap-2 bg-ink px-4 pb-4 pt-3 text-white sm:px-8';

type Figures = [string, React.ReactNode][];

/** Angka kecil di kepala halaman: keterangan di atas, nilainya di bawah. */
export function HeadFigures({ figures }: { figures: Figures }) {
  return (
    <dl className="flex flex-wrap gap-x-9 gap-y-3">
      {figures.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm">{label}</dt>
          <dd className="font-judul text-lg font-bold tabular-nums tracking-tight sm:text-xl">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Kepala halaman: judul dan satu angka besar di kiri, tombol dan angka pendukung di kanan. */
export function PageHead({ tint = 'bg-ink text-white', title, subtitle, total, figures = [], stats, actions, className = '' }: {
  /** Warna merek cabang; tanpa ini kepala menyambung dengan pita menu */
  tint?: string;
  title: string;
  subtitle?: React.ReactNode;
  total?: [string, React.ReactNode];
  figures?: Figures;
  /** Pengganti `figures` bila isinya bukan sekadar angka */
  stats?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  const band = tint.includes('bg-ink');
  return (
    <header className={`${band ? 'pita pb-7 pt-2' : 'py-6'} ${tint} flex flex-wrap items-end justify-between gap-x-12 gap-y-5 px-4 sm:px-8 ${className}`}>
      <div className="min-w-0 max-w-full">
        <h2 className={`text-balance font-bold tracking-tight ${total ? 'text-xl' : 'text-3xl'}`}>{title}</h2>
        {total && (
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3" aria-live="polite">
            <span className="font-judul text-4xl font-bold tabular-nums leading-none tracking-tight sm:text-5xl">{total[1]}</span>
            <span className="text-base font-semibold">{total[0]}</span>
          </p>
        )}
        {subtitle && <div className="mt-2 text-sm">{subtitle}</div>}
      </div>
      {(figures.length > 0 || stats || actions) && (
        <div className="flex flex-col gap-4 lg:items-end">
          {actions && <div className="flex flex-wrap gap-2 lg:justify-end">{actions}</div>}
          {stats ?? (figures.length > 0 && <HeadFigures figures={figures} />)}
        </div>
      )}
    </header>
  );
}

/** Kerangka layar bersusunan Gaji/Cabang: baris saringan, kepala berwarna dengan angka besar, lalu isi selebar layar. */
export default function ModulePage({ bar, onScroll, children, ...head }: Omit<React.ComponentProps<typeof PageHead>, 'stats' | 'className'> & {
  bar?: React.ReactNode;
  onScroll?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="-m-4 text-sm sm:-m-6 lg:flex lg:h-[calc(100%+3rem)] lg:flex-col">
      {bar && <div className={BAR}>{bar}</div>}
      <article key={head.title} aria-label={head.title} onScroll={onScroll} className="min-w-0 bg-canvas lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <PageHead {...head} className={bar ? '' : '!pt-5'} />
        {children}
      </article>
    </div>
  );
}
