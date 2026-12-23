import React from 'react';

/** Kerangka layar bersusunan Gaji/Cabang: baris saringan, kepala berwarna dengan angka besar, lalu isi selebar layar. */
export default function ModulePage({
  bar,
  tint = 'bg-ink text-white',
  title,
  subtitle,
  total,
  figures = [],
  actions,
  onScroll,
  children,
}: {
  bar?: React.ReactNode;
  tint?: string;
  title: string;
  subtitle?: React.ReactNode;
  total?: [string, React.ReactNode];
  figures?: [string, React.ReactNode][];
  actions?: React.ReactNode;
  onScroll?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="-m-4 text-sm sm:-m-6 lg:flex lg:h-[calc(100%+3rem)] lg:flex-col">
      {bar && <div className="flex shrink-0 flex-wrap gap-2 border-b border-slate-200 bg-canvas px-4 py-4 sm:px-8">{bar}</div>}
      <article key={title} aria-label={title} onScroll={onScroll} className="min-w-0 bg-canvas lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <header className={`${tint} px-4 py-5 sm:px-8 sm:py-6`}>
          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="text-balance text-2xl font-bold tracking-tight">{title}</h2>
              {subtitle && <p className="mt-1">{subtitle}</p>}
            </div>
            {total && (
              <div className="sm:text-right">
                <p>{total[0]}</p>
                <p className="text-3xl font-bold tabular-nums tracking-tight">{total[1]}</p>
              </div>
            )}
          </div>
          {(figures.length > 0 || actions) && (
            <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
              <dl className="flex flex-wrap gap-x-8 gap-y-3">
                {figures.map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs">{label}</dt>
                    <dd className="text-base font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
            </div>
          )}
        </header>
        {children}
      </article>
    </div>
  );
}
