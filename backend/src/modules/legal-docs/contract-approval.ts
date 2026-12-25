import { ContractAnswer, LegalDocType, LegalDocument } from '@prisma/client';
import { createHash } from 'crypto';
import { addDays } from '../../common/utils/business-date.util';
import { addMonths } from '../payroll/payroll.calculator';

/** Data para pihak yang disalin ke kontrak saat terbit. joinDate kosong pada kontrak lama. */
export interface ContractParty {
  birthPlace: string | null;
  birthDate: string;
  gender: string;
  address: string;
  outletAddress: string;
  outletCity: string | null;
  joinDate?: string;
}

export type ContractStage = 'DRAFT' | 'READING' | 'OBJECTION' | 'READY' | 'DONE';
type Answer = Pick<ContractAnswer, 'hash' | 'agreed' | 'reason' | 'reply'>;

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ymd = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

/** Pecah isi kontrak menjadi pasal. Teks tanpa judul "Pasal n" ikut pasal sebelumnya. */
export function splitArticles(body: string) {
  const parts = body.replace(/\r\n/g, '\n').split(/^(?=Pasal \d+[ \t]*$)/m).map((p) => p.trim()).filter(Boolean);
  // Kalimat pembuka sebelum Pasal 1 dibaca bersama Pasal 1
  const intro = parts.length > 1 && !/^Pasal \d+/.test(parts[0]) ? parts.shift()! : '';
  return parts.map((part, i) => {
    const isArticle = /^Pasal \d+/.test(part);
    const [, title = '', ...rest] = isArticle ? part.split('\n') : ['', 'Isi kontrak', part];
    const text = [i === 0 && intro, rest.join('\n').trim()].filter(Boolean).join('\n');
    return { n: i + 1, title: title.trim(), text, hash: hash([title.trim(), text]) };
  });
}

/** Hari terakhir masa percobaan, dihitung dari tanggal masuk (bukan dari tanggal kontrak). */
export function probationEnd(joinDate: string, months: number | null): string | null {
  return months ? addDays(addMonths(joinDate, months), -1) : null;
}

/** Bulan penuh bekerja sejak tanggal masuk. */
export function monthsWorked(joinDate: string, on: string): number {
  let n = 0;
  while (addMonths(joinDate, n + 1) <= on) n++;
  return n;
}

/** Isi kontrak yang disetujui: data diri dan tawaran (`dataHash`), tiap pasal, dan kode seluruhnya. */
export function contractContent(d: LegalDocument) {
  const party = d.party as unknown as ContractParty | null;
  const articles = splitArticles(d.contentBody);
  const dataHash = hash([
    d.docType, d.employeeName, d.employeeNik, d.positionTitle, d.outletName, ymd(d.effectiveDate), ymd(d.expiredDate), d.probationMonths,
    d.salaryAmount?.toString() ?? null, d.subject, d.signatoryName, d.signatoryRole,
    party && [party.birthPlace, party.birthDate, party.gender, party.address, party.outletAddress, party.joinDate],
  ]);
  const code = hash([dataHash, ...articles.map((a) => a.hash)]).slice(0, 8).toUpperCase();
  return { party, articles, dataHash, code: `${code.slice(0, 4)}-${code.slice(4)}` };
}

/** Tahap persetujuan sebuah kontrak. Jawaban hanya berlaku untuk isi yang sama persis. */
export function contractApproval(d: LegalDocument, answers: Answer[]) {
  const { articles, dataHash, code } = contractContent(d);
  const byHash = new Map(answers.map((a) => [a.hash, a]));
  const dataAgreed = !!byHash.get(dataHash)?.agreed;
  const agreed = articles.filter((a) => byHash.get(a.hash)?.agreed).length;
  const objections = [{ n: 0, title: 'Data diri', hash: dataHash }, ...articles].flatMap((a) => {
    const ans = byHash.get(a.hash);
    return ans && !ans.agreed ? [{ n: a.n, title: a.title, hash: a.hash, reason: ans.reason, reply: ans.reply }] : [];
  });
  const stage: ContractStage = d.signedAt
    ? 'DONE'
    : d.crewSignedAt
      ? 'READY'
      : !d.sentAt
        ? 'DRAFT'
        : objections.some((o) => !o.reply)
          ? 'OBJECTION'
          : 'READING';
  return { stage, code, total: articles.length, agreed, complete: dataAgreed && agreed === articles.length, objections };
}

export const isContract = (t: LegalDocType) => t === LegalDocType.PKWT_KRU || t === LegalDocType.PKWTT_TETAP;
