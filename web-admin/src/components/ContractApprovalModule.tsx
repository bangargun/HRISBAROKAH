'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { longDate, monthsWorked, tenureText } from '@/lib/contract';
import { contractKind, stageLabel, type LegalDoc, type Stage } from '@/lib/legalDoc';
import { todayYmd } from '@/lib/ymd';
import ContractDialog from '@/components/ContractDialog';
import { IssueForm } from '@/components/LegalDocsModule';
import ModulePage from '@/components/ModulePage';

const ACTION: Record<Stage, string> = { OBJECTION: 'Jawab keberatan', READY: 'Cetak dan unggah', DRAFT: 'Kirim ke kru', READING: 'Lihat dan ingatkan', DONE: 'Lihat kontrak' };
// Yang menunggu HR di atas
const ORDER = Object.keys(ACTION) as Stage[];
const CELL = 'px-2 py-3 xl:px-3';
const noop = () => {};

/** Semua kontrak kerja menurut tahapnya: dibaca kru, keberatan, siap dicetak, selesai. Hanya HR dan Super Admin. */
export default function ContractApprovalModule() {
  const [docs, setDocs] = useState<LegalDoc[] | null>(null);
  const [stage, setStage] = useState<'' | Stage>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [opened, setOpened] = useState<LegalDoc | null>(null);
  const [editing, setEditing] = useState<LegalDoc | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    return apiFetch<LegalDoc[]>('/legal-docs?category=PKWT')
      // Kontrak lama yang diterapkan sebelum ada persetujuan di HP tetap di Surat & Kontrak
      .then((d) => {
        setDocs(d.filter((x) => x.approval && x.status === 'ISSUED' && (x.signedAt || !x.appliedAt)));
        setError(null);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (editing) {
    return (
      <IssueForm
        editing={editing}
        pendingClause={null}
        onClauseUsed={noop}
        onClose={() => setEditing(null)}
        onIssued={(doc) => {
          setEditing(null);
          setNotice(`Kontrak ${doc.docNumber} diubah.`);
          setOpened(doc);
          load();
        }}
      />
    );
  }

  const count = (s: Stage) => (docs ? docs.filter((d) => d.approval!.stage === s).length : '–');
  const shown = (docs ?? []).filter((d) => !stage || d.approval!.stage === stage).sort((x, y) => ORDER.indexOf(x.approval!.stage) - ORDER.indexOf(y.approval!.stage));
  const today = todayYmd();
  const reason = (d: LegalDoc) => d.approval!.objections?.find((o) => !o.reply)?.reason;
  const action = (d: LegalDoc) => (
    <button
      type="button"
      onClick={() => {
        setNotice(null);
        setOpened(d);
      }}
      aria-label={`${ACTION[d.approval!.stage]}: ${d.employeeName}`}
      className={`btn whitespace-nowrap ${['OBJECTION', 'READY', 'DRAFT'].includes(d.approval!.stage) ? 'btn-primary' : 'btn-secondary'}`}
    >
      {ACTION[d.approval!.stage]}
    </button>
  );
  const tag = (d: LegalDoc) => {
    const { text, tint } = stageLabel(d);
    return (
      <>
        <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${tint}`}>{text}</span>
        {reason(d) && <span className="mt-1 block max-w-[18rem] text-xs text-slate-700">&ldquo;{reason(d)}&rdquo;</span>}
      </>
    );
  };
  const worked = (d: LegalDoc) => (d.party?.joinDate ? tenureText(monthsWorked(d.party.joinDate, today)) : '-');

  return (
    <>
      <ModulePage
        bar={
          <>
            <select aria-label="Tahap" value={stage} onChange={(e) => setStage(e.target.value as '' | Stage)} className="input font-medium sm:w-auto">
              <option value="">Semua tahap</option>
              <option value="DRAFT">Belum dikirim</option>
              <option value="READING">Sedang dibaca kru</option>
              <option value="OBJECTION">Ada keberatan</option>
              <option value="READY">Menunggu tanda tangan</option>
              <option value="DONE">Selesai</option>
            </select>
            <button type="button" onClick={load} disabled={loading} aria-label="Muat ulang" title="Muat ulang" className="btn btn-secondary w-11 shrink-0 px-0 sm:w-10">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
            </button>
          </>
        }
        title="Persetujuan kontrak"
        subtitle="Kontrak baru dibuat di Surat & Kontrak"
        total={['kontrak', docs ? docs.length : '–']}
        figures={[['Sedang dibaca kru', count('READING')], ['Ada keberatan', count('OBJECTION')], ['Menunggu tanda tangan', count('READY')], ['Selesai', count('DONE')]]}
      >
        {error && <p role="alert" className="alert-error mx-4 mt-4 sm:mx-8">{error}</p>}
        {notice && <p role="status" className="alert-success mx-4 mt-4 sm:mx-8">{notice}</p>}
        {docs === null ? (
          loading && (
            <p className="flex items-center justify-center gap-2 p-10 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Memuat kontrak…</p>
          )
        ) : shown.length === 0 ? (
          <p className="p-10 text-center text-slate-600">{docs.length === 0 ? 'Belum ada kontrak. Buat dari Surat & Kontrak, tombol Buat surat.' : 'Tidak ada kontrak di tahap ini.'}</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b-2 border-ink text-xs text-slate-700">
                <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-8">Karyawan</th>
                <th scope="col" className={`${CELL} hidden font-medium lg:table-cell`}>Masa kerja</th>
                <th scope="col" className={`${CELL} hidden font-medium lg:table-cell`}>Kontrak</th>
                <th scope="col" className={`${CELL} hidden font-medium md:table-cell`}>Tahap</th>
                <th scope="col" className="hidden py-3 pl-2 pr-8 font-medium md:table-cell">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {shown.map((d) => (
                <tr key={d.id} className="align-top hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-4 sm:pl-8 md:pr-2">
                    <span className="block font-semibold text-slate-900">{d.employeeName}</span>
                    <span className="block text-xs text-slate-600">{d.outletName}</span>
                    <div className="mt-2 space-y-1 text-slate-700 lg:hidden">
                      <p>{worked(d)}</p>
                      <p>{contractKind(d, d.party?.joinDate)}</p>
                    </div>
                    <div className="mt-2 space-y-3 md:hidden">
                      <div>{tag(d)}</div>
                      {action(d)}
                    </div>
                  </td>
                  <td className={`${CELL} hidden whitespace-nowrap lg:table-cell`}>{worked(d)}</td>
                  <td className={`${CELL} hidden lg:table-cell`}>
                    {contractKind(d, d.party?.joinDate)}
                    <span className="block text-xs text-slate-600">Mulai {longDate(d.effectiveDate)}</span>
                  </td>
                  <td className={`${CELL} hidden md:table-cell`}>{tag(d)}</td>
                  <td className="hidden py-2 pl-2 pr-8 md:table-cell">{action(d)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ModulePage>
      {opened && (
        <ContractDialog
          doc={opened}
          onClose={() => setOpened(null)}
          onChanged={(d, message) => {
            setOpened(d);
            setNotice(message);
            load();
          }}
          onEdit={() => {
            setEditing(opened);
            setOpened(null);
          }}
        />
      )}
    </>
  );
}
