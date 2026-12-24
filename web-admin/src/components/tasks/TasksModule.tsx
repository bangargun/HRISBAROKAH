'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { todayYmd } from '@/lib/ymd';
import Dialog from '@/components/Dialog';
import ModulePage from '@/components/ModulePage';
import { outletTint } from '@/components/OutletCard';
import PlanForm from './PlanForm';
import RatePanel from './RatePanel';
import { type Audience, type LoadRow, type OutletOption, type Task, type TaskState, DAYS, clock, dayTime, guideLines, photoSrc } from './shared';

interface Board { date: string; canManage: boolean; tasks: Task[]; waiting: Task[] }
interface Plan {
  id: string; title: string; photoGuide: string; outlet: { id: string; name: string }; employees: string[]; rotate: boolean; weekdays: number[];
  due: 'TIME' | 'OPEN' | 'CLOSE' | 'REPORT'; dueTime: string | null; startDate: string; endDate: string | null; createdByName: string;
}

const STATE: Record<TaskState, [string, string]> = {
  OPEN: ['Belum', 'bg-slate-200 text-slate-800'],
  RETAKE: ['Foto ulang', 'bg-yellow-300 text-ink'],
  WAITING: ['Menunggu nilai', 'bg-yellow-300 text-ink'],
  RATED: ['Sudah dinilai', 'bg-emerald-100 text-emerald-900'],
  MISSED: ['Tidak dilaporkan', 'bg-rose-700 text-white'],
  CANCELLED: ['Dibatalkan', 'bg-slate-200 text-slate-800'],
};
const DUE_LABEL = { TIME: '', OPEN: 'jam buka', CLOSE: '90 menit setelah tutup', REPORT: 'batas Laporan Harian' };
const longDay = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const TH = 'px-2 py-3 font-medium';

const repeatText = (p: Plan) =>
  `${p.endDate ? longDay.format(new Date(p.startDate)) : p.weekdays.length ? p.weekdays.map((d) => DAYS[d]).join(', ') : 'Setiap hari'}, ${p.due === 'TIME' ? p.dueTime?.replace(':', '.') : DUE_LABEL[p.due]}`;

/** Memberi, memeriksa, dan menilai tugas berfoto: kru oleh Kepala Cabang, Kepala Cabang oleh SPV. */
export default function TasksModule({ audience }: { audience: Audience }) {
  const head = audience === 'HEAD';
  const [outlets, setOutlets] = useState<OutletOption[] | null>(null);
  const [outletId, setOutletId] = useState('');
  const [date, setDate] = useState(todayYmd());
  const [board, setBoard] = useState<Board | null>(null);
  const [load, setLoad] = useState<LoadRow[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [giving, setGiving] = useState(false);
  const [viewing, setViewing] = useState<Task | null>(null);
  const [stopping, setStopping] = useState<Plan | null>(null);

  useEffect(() => {
    apiFetch<OutletOption[]>('/outlets')
      .then((list) => {
        const resto = list.filter((o) => o.kind !== 'KANTOR');
        setOutlets(resto);
        if (resto.length === 1) setOutletId(resto[0].id);
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    const q = `audience=${audience}${outletId ? `&outletId=${outletId}` : ''}`;
    try {
      const [b, l, p] = await Promise.all([
        apiFetch<Board>(`/tasks/board?${q}&date=${date}`), apiFetch<LoadRow[]>(`/tasks/load?${q}`), apiFetch<Plan[]>(`/tasks/plans?${q}`),
      ]);
      setBoard(b);
      setLoad(l);
      setPlans(p);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [audience, outletId, date]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  async function act(path: string, init: RequestInit, done: string) {
    try {
      await apiFetch(path, init);
      setNotice(done);
      setViewing(null);
      setStopping(null);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const outlet = outlets?.find((o) => o.id === outletId);
  const tasks = board?.tasks ?? [];
  const count = (...s: TaskState[]) => (board ? tasks.filter((t) => s.includes(t.state)).length : '–');
  const many = !outletId && (outlets?.length ?? 0) > 1;
  const opened = tasks.filter((t) => t.title === 'Outlet buka tepat waktu');
  const canManage = board?.canManage ?? false;

  return (
    <>
      <ModulePage
        bar={
          <>
            {outlets && outlets.length > 1 && (
              <select aria-label="Outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)} className="input font-medium sm:w-auto sm:min-w-[20rem]">
                <option value="">Semua outlet</option>
                {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            )}
            <input aria-label="Tanggal tugas" type="date" value={date} max={todayYmd()} onChange={(e) => e.target.value && setDate(e.target.value)} className="input w-auto" />
            <button type="button" onClick={refresh} disabled={loading} aria-label="Muat ulang" title="Muat ulang" className="btn btn-secondary ml-auto w-11 shrink-0 px-0 sm:w-10">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
            </button>
          </>
        }
        tint={outlet && outletTint(outlet.name)}
        title={head ? 'Tugas kepala cabang, dinilai SPV' : `Tugas kru${outlet ? `, ${outlet.name}` : ''}`}
        subtitle={longDay.format(new Date(date))}
        total={['Menunggu dinilai', board ? board.waiting.length : '–']}
        figures={[
          ...(head && opened.length ? [['Outlet buka tepat waktu', `${opened.filter((t) => t.submittedAt && !t.late).length} dari ${opened.length}`] as [string, React.ReactNode]] : []),
          ['Diberikan', board ? tasks.length : '–'],
          ['Sudah dinilai', count('RATED')],
          ['Belum dikerjakan', count('OPEN', 'RETAKE')],
          ['Tidak dilaporkan', count('MISSED')],
        ]}
        actions={canManage && <button type="button" onClick={() => setGiving(true)} className="btn btn-primary"><Plus className="h-4 w-4" aria-hidden /> Beri tugas</button>}
      >
        {error && <p role="alert" className="alert-error m-4 sm:mx-8">{error}</p>}
        {notice && !error && <p role="status" className="alert-success m-4 sm:mx-8">{notice}</p>}
        {!board ? (
          !error && <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat tugas</p>
        ) : (
          <div className="space-y-10 px-4 py-6 sm:px-8">
            {board.waiting.length > 0 && canManage && (
              <RatePanel key={board.waiting[0].id} task={board.waiting[0]} left={board.waiting.length - 1} onDone={(text) => { setNotice(text); refresh(); }} />
            )}

            <section aria-labelledby="task-day">
              <h3 id="task-day" className="border-b-2 border-ink pb-2 text-base font-semibold text-slate-900">Tugas {date === todayYmd() ? 'hari ini' : longDay.format(new Date(date))}</h3>
              {tasks.length === 0 ? (
                <p className="py-6 text-slate-600">Belum ada tugas untuk tanggal ini.{canManage && ' Tekan "Beri tugas" untuk memulai.'}</p>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {tasks.map((t) => (
                    <li key={t.id}>
                      <button type="button" onClick={() => setViewing(t)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 py-3 text-left hover:bg-slate-50">
                        <span className="min-w-0 flex-1 basis-48">
                          <span className="block font-semibold text-slate-900">{t.title}</span>
                          <span className="block text-xs text-slate-600">{t.assignee.fullName}{many ? `, ${t.outlet.name}` : ''}</span>
                        </span>
                        <span className="text-xs text-slate-700">batas {clock(t.dueAt)}{t.submittedAt ? `, dikirim ${clock(t.submittedAt)}` : ''}</span>
                        <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATE[t.state][1]}`}>{t.state === 'RATED' ? `Nilai ${t.score}` : STATE[t.state][0]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="task-load">
              <h3 id="task-load" className="text-base font-semibold text-slate-900">Beban tugas periode gaji ini</h3>
              <p className="mb-2 text-slate-600">Dibagi seimbang supaya nilainya adil. Yang menunggu nilai belum dihitung.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-left tabular-nums">
                  <thead>
                    <tr className="border-b-2 border-ink text-xs text-slate-700">
                      <th scope="col" className="py-3 pr-2 font-medium">{head ? 'Kepala cabang' : 'Kru'}</th>
                      <th scope="col" className={`${TH} text-right`}>Diberikan</th>
                      <th scope="col" className={`${TH} text-right`}>Dinilai</th>
                      <th scope="col" className={`${TH} text-right`}>Menunggu</th>
                      <th scope="col" className={`${TH} text-right`}>Tidak dilaporkan</th>
                      <th scope="col" className="py-3 pl-2 text-right font-medium">Rata-rata</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {load.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-2"><span className="font-semibold text-slate-900">{r.fullName}</span>{(many || head) && <span className="block text-xs text-slate-600">{r.outlet}</span>}</td>
                        <td className="px-2 text-right">{r.given}</td>
                        <td className="px-2 text-right">{r.rated}</td>
                        <td className="px-2 text-right">{r.waiting}</td>
                        <td className={`px-2 text-right ${r.missed ? 'font-semibold text-rose-700' : ''}`}>{r.missed}</td>
                        <td className="pl-2 text-right font-semibold">{r.average === null ? '–' : r.average.toLocaleString('id-ID')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section aria-labelledby="task-plans">
              <h3 id="task-plans" className="border-b-2 border-ink pb-2 text-base font-semibold text-slate-900">Tugas yang sedang berjalan</h3>
              {plans.length === 0 ? (
                <p className="py-6 text-slate-600">Belum ada tugas berulang atau terjadwal.</p>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {plans.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                      <div className="min-w-0 flex-1 basis-60">
                        <p className="font-semibold text-slate-900">{p.title}</p>
                        <p className="text-xs text-slate-600">
                          {head ? p.outlet.name : `${many ? `${p.outlet.name}: ` : ''}${p.employees.join(', ')}${p.rotate ? ' (bergantian)' : ''}`}
                        </p>
                      </div>
                      <p className="text-slate-700">{repeatText(p)}</p>
                      {canManage && <button type="button" onClick={() => setStopping(p)} aria-label={`Hentikan ${p.title}`} className="btn btn-sm btn-danger-outline">Hentikan</button>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </ModulePage>

      {giving && outlets && (
        <PlanForm
          audience={audience}
          outlets={outlets}
          outletId={outletId}
          onClose={() => setGiving(false)}
          onSaved={(text) => {
            setGiving(false);
            setNotice(text);
            refresh();
          }}
        />
      )}
      {stopping && (
        <Dialog title={`Hentikan ${stopping.title}?`} onClose={() => setStopping(null)}>
          <p>Mulai besok tugas ini tidak dibuat lagi. Tugas yang sudah dibuat dan nilainya tetap ada.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStopping(null)} className="btn btn-ghost">Batal</button>
            <button type="button" onClick={() => act(`/tasks/plans/${stopping.id}`, { method: 'DELETE' }, `${stopping.title} dihentikan`)} className="btn btn-danger">Hentikan</button>
          </div>
        </Dialog>
      )}
      {viewing && (
        <Dialog wide title={viewing.title} onClose={() => setViewing(null)}>
          {viewing.state === 'WAITING' && canManage ? (
            <RatePanel task={viewing} left={0} onDone={(text) => { setViewing(null); setNotice(text); refresh(); }} />
          ) : (
            <>
              <p>{viewing.assignee.fullName}, {viewing.outlet.name}. Batas {dayTime(viewing.dueAt)}.</p>
              {(viewing.report?.photos ?? [viewing.beforePhotoUrl, viewing.photoUrl].filter((u): u is string => !!u)).map((u) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={u} src={photoSrc(u)} alt={`Foto ${viewing.title}`} className="max-h-[50vh] w-full rounded-md object-contain" />
              ))}
              {viewing.photosDeleted && <p className="text-slate-600">Foto sudah dihapus setelah 3 bulan. Nilainya tetap tersimpan.</p>}
              {viewing.score !== null && <p><strong>Nilai {viewing.score}</strong> dari {viewing.ratedByName}.{viewing.reviewNote ? ` ${viewing.reviewNote}` : ''}</p>}
              {viewing.state === 'MISSED' && <p>Tidak dilaporkan sampai batas waktu. Dihitung 0 bila yang ditugaskan masuk kerja hari itu.</p>}
              {viewing.state === 'RETAKE' && <p>Menunggu foto ulang: {viewing.retakeNote}</p>}
              <div>
                <p className="font-semibold">Yang harus terlihat di foto</p>
                <ul className="list-disc pl-5">{guideLines(viewing.photoGuide).map((g) => <li key={g}>{g}</li>)}</ul>
              </div>
              {viewing.state === 'OPEN' && canManage && (
                <button type="button" onClick={() => act(`/tasks/${viewing.id}`, { method: 'DELETE' }, 'Tugas dibatalkan')} className="btn btn-danger-outline self-start">Batalkan tugas ini</button>
              )}
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
