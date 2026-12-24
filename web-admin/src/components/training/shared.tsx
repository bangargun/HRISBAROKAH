'use client';

import { todayYmd } from '@/lib/ymd';
import React, { useEffect, useState } from 'react';
import { ClipboardPaste, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { PASTE_EXAMPLE, parseQuestions } from '@/lib/parseQuestions';

export interface Department { id: string; name: string; positions: { id: string; title: string }[] }
export interface OutletOption { id: string; name: string }
export interface QuestionInput { prompt: string; options: string[]; correctIndex: number }

export const CATEGORY_LABEL: Record<string, string> = {
  ONBOARDING: 'Onboarding',
  RESEP_BOH: 'Resep & dapur',
  SERVICE_FOH: 'Layanan tamu',
  HYGIENE_HACCP: 'Higiene & keamanan pangan',
  LEADERSHIP: 'Kepemimpinan',
};

export { todayYmd };
export const longDate = (ymd: string) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(ymd.slice(0, 10)));

/** Tombol muat ulang di ujung baris saringan, sama dengan layar Cabang. */
export const Reload = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} aria-label="Muat ulang" title="Muat ulang" className="btn btn-secondary ml-auto w-11 shrink-0 px-0 sm:w-10">
    <RefreshCw className="h-4 w-4" aria-hidden />
  </button>
);

/** Isi layar saat memuat, kosong, atau gagal; anaknya tampil hanya bila ada data. */
export function ListBody({ error, rows, shown, empty, children }: { error: string | null; rows: unknown[] | null; shown: number; empty: string; children: React.ReactNode }) {
  return (
    <>
      {error && <p role="alert" className="alert-error m-4 sm:mx-8">{error}</p>}
      {rows === null ? (
        !error && <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat…</p>
      ) : shown === 0 ? (
        <p className="p-10 text-center text-slate-600">{rows.length === 0 ? empty : 'Tidak ada yang cocok dengan saringan ini.'}</p>
      ) : (
        children
      )}
    </>
  );
}

/** Batang kemajuan di kartu: berapa dari sasaran yang sudah selesai. */
export const Progress = ({ done, total }: { done: number; total: number }) => (
  <span aria-hidden className="mb-2 block h-2.5 overflow-hidden rounded-sm bg-slate-200">
    <span className="block h-full bg-emerald-700" style={{ width: `${total ? Math.min(100, (done / total) * 100) : 0}%` }} />
  </span>
);

export const CARD_ACTIONS = 'flex flex-wrap justify-end gap-1 border-t border-slate-200 px-2 py-1.5';
/** Kepala kartu: gelap = sudah jalan, abu-abu = draf atau selesai. Warna terang disimpan untuk merek outlet. */
export const LIVE = 'bg-ink-700 text-white';
export const QUIET = 'bg-slate-300 text-ink';

/** Data master yang dipakai beberapa tab: departemen + jabatan, dan cabang. */
export function useMasterData() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  useEffect(() => {
    apiFetch<Department[]>('/departments').then(setDepartments).catch(() => setDepartments([]));
    apiFetch<OutletOption[]>('/outlets').then(setOutlets).catch(() => setOutlets([]));
  }, []);
  return { departments, outlets };
}

/** Ringkasan sasaran jabatan untuk tabel. */
export function targetLabel(ids: string[], departments: Department[]): string {
  if (ids.length === 0) return 'Semua jabatan';
  const titles = departments.flatMap((d) => d.positions).filter((p) => ids.includes(p.id)).map((p) => p.title);
  return titles.length <= 2 ? titles.join(', ') : `${titles.slice(0, 2).join(', ')} +${titles.length - 2}`;
}

/** Pilih jabatan sasaran per departemen; tidak ada yang dicentang = semua jabatan. */
export function PositionPicker({ value, onChange, departments }: { value: string[]; onChange: (v: string[]) => void; departments: Department[] }) {
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <fieldset className="space-y-2">
      <legend className="field-label">Divisi dan jabatan sasaran</legend>
      <p className="text-xs text-slate-500">Tidak ada yang dicentang berarti untuk semua jabatan.</p>
      <div className="grid max-h-48 gap-3 overflow-y-auto rounded-md border border-slate-200 p-3 sm:grid-cols-2">
        {departments.map((d) => (
          <div key={d.id}>
            {/* Centang nama divisi = semua jabatan di dalamnya */}
            <label className="flex items-center gap-2 py-0.5 text-sm font-semibold text-slate-900">
              <input
                type="checkbox"
                disabled={d.positions.length === 0}
                checked={d.positions.length > 0 && d.positions.every((p) => value.includes(p.id))}
                onChange={(e) => {
                  const ids = d.positions.map((p) => p.id);
                  onChange([...value.filter((x) => !ids.includes(x)), ...(e.target.checked ? ids : [])]);
                }}
              />
              {d.name}
            </label>
            {d.positions.map((p) => (
              <label key={p.id} className="flex items-center gap-2 py-0.5 pl-6 text-sm text-slate-800">
                <input type="checkbox" checked={value.includes(p.id)} onChange={() => toggle(p.id)} />
                {p.title}
              </label>
            ))}
          </div>
        ))}
      </div>
    </fieldset>
  );
}

/** Editor soal pilihan ganda; bisa dikunci (baca saja). */
export function QuestionsEditor({ value, onChange, locked }: { value: QuestionInput[]; onChange: (v: QuestionInput[]) => void; locked: boolean }) {
  const [pasting, setPasting] = useState(false);
  const update = (i: number, q: QuestionInput) => onChange(value.map((x, j) => (j === i ? q : x)));
  return (
    <fieldset className="space-y-3">
      <legend className="field-label">Soal ({value.length})</legend>
      {locked && <p className="text-xs text-slate-500">Soal terkunci karena sudah ada yang mengerjakan.</p>}
      {value.map((q, i) => (
        <div key={i} className="space-y-2 rounded-md border border-slate-200 p-3">
          <div className="flex items-start gap-2">
            <span className="mt-2 text-sm font-semibold text-slate-500">{i + 1}.</span>
            <input
              required
              disabled={locked}
              maxLength={500}
              aria-label={`Teks soal ${i + 1}`}
              value={q.prompt}
              onChange={(e) => update(i, { ...q, prompt: e.target.value })}
              className="input"
              placeholder="Tulis pertanyaan"
            />
            {!locked && (
              <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="btn btn-sm btn-ghost" aria-label={`Hapus soal ${i + 1}`}>
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
          <div className="space-y-1.5 pl-6">
            {q.options.map((o, k) => (
              <div key={k} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`correct-${i}`}
                  disabled={locked}
                  checked={q.correctIndex === k}
                  onChange={() => update(i, { ...q, correctIndex: k })}
                  aria-label={`Pilihan ${k + 1} benar`}
                />
                <input
                  required
                  disabled={locked}
                  maxLength={300}
                  aria-label={`Pilihan ${k + 1} soal ${i + 1}`}
                  value={o}
                  onChange={(e) => update(i, { ...q, options: q.options.map((x, j) => (j === k ? e.target.value : x)) })}
                  className="input py-1.5"
                />
                {!locked && q.options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => update(i, { ...q, options: q.options.filter((_, j) => j !== k), correctIndex: q.correctIndex >= k && q.correctIndex > 0 ? q.correctIndex - 1 : q.correctIndex })}
                    className="btn btn-sm btn-ghost"
                    aria-label={`Hapus pilihan ${k + 1}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
            ))}
            {!locked && q.options.length < 5 && (
              <button type="button" onClick={() => update(i, { ...q, options: [...q.options, ''] })} className="btn btn-sm btn-ghost">
                <Plus className="h-4 w-4" aria-hidden /> Tambah pilihan
              </button>
            )}
            <p className="text-xs text-slate-500">Tandai bulatan pada jawaban yang benar.</p>
          </div>
        </div>
      ))}
      {!locked && value.length < 50 && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onChange([...value, { prompt: '', options: ['', ''], correctIndex: 0 }])} className="btn btn-secondary">
            <Plus className="h-4 w-4" aria-hidden /> Tambah soal
          </button>
          {!pasting && (
            <button type="button" onClick={() => setPasting(true)} className="btn btn-secondary">
              <ClipboardPaste className="h-4 w-4" aria-hidden /> Tempel soal
            </button>
          )}
        </div>
      )}
      {!locked && pasting && (
        <PasteQuestions
          room={50 - value.length}
          onClose={() => setPasting(false)}
          onAdd={(added) => {
            onChange([...value, ...added]);
            setPasting(false);
          }}
        />
      )}
    </fieldset>
  );
}

/** Tempel banyak soal sekaligus. Tidak ada yang masuk bila satu soal saja tidak terbaca. */
function PasteQuestions({ room, onAdd, onClose }: { room: number; onAdd: (q: QuestionInput[]) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  function add() {
    const r = parseQuestions(text);
    const problems = r.questions.length > room ? [...r.errors, `Hanya muat ${room} soal lagi, yang ditempel ${r.questions.length}`] : r.errors;
    if (problems.length) setErrors(problems);
    else onAdd(r.questions);
  }

  return (
    <div className="space-y-3 rounded-md border border-slate-300 p-3">
      <label className="block space-y-1">
        <span className="field-label">Tempel semua soal di sini</span>
        <textarea autoFocus rows={10} value={text} onChange={(e) => { setText(e.target.value); setErrors([]); }} placeholder={PASTE_EXAMPLE} className="input" />
      </label>
      <p className="text-xs text-slate-500">Tiap soal: nomor dan pertanyaan, pilihan A sampai E di baris sendiri, lalu baris &quot;Kunci: B&quot;. Periksa lagi hasilnya sebelum disimpan.</p>
      {errors.length > 0 && (
        <ul role="alert" className="alert-error max-h-40 list-none space-y-1 overflow-y-auto">
          {errors.map((e, i) => <li key={i}>{e}</li>)}
        </ul>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="btn btn-ghost">Batal</button>
        <button type="button" onClick={add} className="btn btn-secondary">Masukkan soal</button>
      </div>
    </div>
  );
}
