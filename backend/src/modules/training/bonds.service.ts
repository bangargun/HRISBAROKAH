import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ExitStatus, LegalDocCategory, LegalDocStatus, Prisma, TrainingBondStatus, TrainingSessionKind, TrainingSessionStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { decodePhoto, savePublicPhoto } from '../../common/utils/attendance-photo.util';
import { businessDateString, parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { AuthUser, assertOutletAccess, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { NotificationsService } from '../notifications/notifications.service';
import { BondFacts, ExitFacts, bondEnd, bondPenalty, bondState, dueBond, exitOf } from './bond.util';

const SIGNATORY = { signatoryName: 'Arif Gunawan Panggabean', signatoryRole: 'Manager' };
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const BOND_ARTICLE = 'Ikatan Dinas';

const INCLUDE = {
  employee: {
    select: {
      userId: true,
      outletId: true,
      exits: { where: { status: { not: ExitStatus.CANCELLED } }, select: { id: true, type: true, lastWorkingDate: true } },
    },
  },
  session: { select: { status: true, kind: true, participants: { select: { employeeId: true, attended: true } } } },
} satisfies Prisma.TrainingBondInclude;
type Row = Prisma.TrainingBondGetPayload<{ include: typeof INCLUDE }>;

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const longDate = (d: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d));
const rp = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

/** Isi surat. Disalin ke surat saat dikirim: mengubah kalimat di sini tidak mengubah surat lama. */
const letterPoints = (t: { title: string; provider: string; date: string; cost: number; endDate: string; penalty: number }) => [
  `Karyawan mengikuti ${t.title} pada ${longDate(t.date)}, diselenggarakan ${t.provider}.`,
  `Biaya training sebesar ${rp(t.cost)} dibayar seluruhnya oleh Perusahaan.`,
  `Karyawan terikat ikatan dinas selama 2 (dua) tahun sejak tanggal training, sampai dengan ${longDate(t.endDate)}.`,
  `Karyawan yang mengundurkan diri sebelum tanggal itu membayar ganti rugi ${rp(t.penalty)}, yaitu yang lebih besar antara Rp 10.000.000 dan 3 (tiga) kali biaya training.`,
  'Jika Karyawan masih terikat lebih dari satu training, ganti rugi yang dibayar hanya satu, yaitu yang terbesar.',
  'Ikatan ini tidak berlaku bila Karyawan tidak jadi mengikuti training, atau bila Perusahaan yang mengakhiri hubungan kerja.',
  'Karyawan telah membaca dan menyetujui surat ini dengan sadar dan tanpa paksaan.',
];

function facts(b: Row): BondFacts {
  const p = b.session?.participants.find((x) => x.employeeId === b.employeeId);
  return {
    id: b.id,
    status: b.status,
    date: ymd(b.date),
    endDate: ymd(b.endDate),
    penalty: b.penalty,
    held: !!p && p.attended !== false && b.session!.status !== TrainingSessionStatus.CANCELLED,
    settledExitId: b.settledExitId,
  };
}
const exitsOf = (b: Row): ExitFacts[] => b.employee.exits.map((e) => ({ id: e.id, type: e.type, lastWorkingDate: ymd(e.lastWorkingDate) }));

/** Baris beserta keadaannya. `rows` harus memuat semua ikatan tiap karyawan yang ada di dalamnya. */
function withState(rows: Row[]) {
  const today = businessDateString();
  const byEmployee = new Map<string, BondFacts[]>();
  for (const r of rows) byEmployee.set(r.employeeId, [...(byEmployee.get(r.employeeId) ?? []), facts(r)]);
  return rows.map((row) => {
    const f = facts(row);
    const exits = exitsOf(row);
    return { row, state: bondState(f, byEmployee.get(row.employeeId)!, exits, today), exit: exitOf(f, exits) };
  });
}

function view({ row, state, exit }: ReturnType<typeof withState>[number], full = true) {
  const { employee, session, createdById, settledExitId, signatureUrl, status, ...b } = row;
  return { ...b, date: ymd(b.date), endDate: ymd(b.endDate), state, exitDate: exit?.lastWorkingDate ?? null, ...(full && { signatureUrl }) };
}

/** Surat training eksternal berbayar: dikirim ke HP kru, ditandatangani, lalu dipakai saat kru mengundurkan diri. */
@Injectable()
export class BondsService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  private async states(where: Prisma.TrainingBondWhereInput) {
    return withState(await this.prisma.trainingBond.findMany({ where, include: INCLUDE, orderBy: { createdAt: 'desc' } }));
  }

  private async one(id: string, actor?: AuthUser) {
    const bond = await this.prisma.trainingBond.findUnique({ where: { id }, select: { employeeId: true, employee: { select: { outletId: true } } } });
    if (!bond) throw new NotFoundException('Surat training tidak ditemukan');
    if (actor) assertOutletAccess(actor, bond.employee.outletId, 'Surat ini milik kru cabang di luar wewenang Anda');
    return (await this.states({ employeeId: bond.employeeId })).find((b) => b.row.id === id)!;
  }

  // ---------- HR dan kepala cabang ----------

  async list(actor: AuthUser, outletId?: string, employeeId?: string) {
    const scoped = scopedOutletId(actor, outletId);
    const full = actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.HR_ADMIN;
    return (await this.states({ ...(scoped && { employee: { outletId: scoped } }), ...(employeeId && { employeeId }) })).map((b) => view(b, full));
  }

  /** Peserta satu sesi: surat terakhirnya, dan apakah kontraknya sudah memuat ikatan dinas. */
  async forSession(sessionId: string) {
    const participants = await this.prisma.trainingSessionParticipant.findMany({ where: { sessionId }, select: { employeeId: true } });
    const ids = participants.map((p) => p.employeeId);
    const [bonds, contracts] = await Promise.all([
      this.states({ employeeId: { in: ids } }),
      this.prisma.legalDocument.findMany({
        where: { employeeId: { in: ids }, category: LegalDocCategory.PKWT, status: LegalDocStatus.ISSUED, signedAt: { not: null } },
        orderBy: { signedAt: 'desc' },
        distinct: ['employeeId'],
        select: { employeeId: true, contentBody: true },
      }),
    ]);
    return ids.map((employeeId) => {
      const bond = bonds.find((b) => b.row.employeeId === employeeId && b.row.sessionId === sessionId);
      const contract = contracts.find((c) => c.employeeId === employeeId);
      return { employeeId, contract: !contract ? 'NONE' : contract.contentBody.includes(BOND_ARTICLE) ? 'BOND' : 'OLD', bond: bond ? view(bond) : null };
    });
  }

  async create(actor: AuthUser, sessionId: string, employeeIds: string[]) {
    const ids = [...new Set(employeeIds)];
    const issued = businessDateString();
    const year = Number(issued.slice(0, 4));
    const make = () =>
      this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${sessionId}))`;
        const s = await tx.trainingSession.findUnique({
          where: { id: sessionId },
          include: {
            participants: { where: { employeeId: { in: ids } }, include: { employee: { include: { outlet: true, position: true, user: { select: { isActive: true } } } } } },
            bonds: { where: { employeeId: { in: ids }, status: { in: [TrainingBondStatus.PENDING, TrainingBondStatus.SIGNED] } }, select: { employeeName: true } },
          },
        });
        if (!s) throw new NotFoundException('Sesi tidak ditemukan');
        if (s.kind !== TrainingSessionKind.EXTERNAL) throw new BadRequestException('Training internal tidak memakai surat dan ikatan');
        if (s.status !== TrainingSessionStatus.PLANNED) throw new BadRequestException('Surat dibuat sebelum training selesai');
        if (s.participants.length !== ids.length) throw new BadRequestException('Ada kru yang bukan peserta sesi ini');
        const gone = s.participants.find((p) => !p.employee.user.isActive);
        if (gone) throw new BadRequestException(`${gone.employee.fullName} sudah nonaktif`);
        if (s.bonds.length) throw new ConflictException(`${s.bonds[0].employeeName} sudah punya surat untuk training ini`);

        const date = ymd(s.date);
        const cost = s.costPerPerson!;
        const terms = { title: s.title, provider: s.provider!, date, cost, endDate: bondEnd(date), penalty: bondPenalty(cost) };
        const key = { code: 'TRN', year };
        const { last } = await tx.legalDocumentCounter.upsert({
          where: { code_year: key },
          create: { ...key, last: ids.length },
          update: { last: { increment: ids.length } },
        });
        await tx.trainingBond.createMany({
          data: s.participants.map(({ employee: e }, i) => ({
            ...terms,
            date: s.date,
            endDate: toDateOnly(terms.endDate),
            points: letterPoints(terms),
            docNumber: `${String(last - ids.length + i + 1).padStart(3, '0')}/TRN/HR-BKN/${ROMAN[Number(issued.slice(5, 7)) - 1]}/${year}`,
            sessionId,
            employeeId: e.id,
            employeeName: e.fullName,
            positionTitle: e.position.title,
            outletName: e.outlet.name,
            ...SIGNATORY,
            createdById: actor.id,
          })),
        });
        return { terms, userIds: s.participants.map((p) => p.employee.userId) };
      });
    // Penghitung baru yang dibuat dua permintaan sekaligus bisa bentrok (P2002): cukup ulangi sekali
    const { terms, userIds } = await make().catch((e) => {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return make();
      throw e;
    });
    for (const userId of userIds) {
      this.tell(userId, `Surat training: ${terms.title}`, `Buka beranda aplikasi, lalu baca suratnya sebelum training ${longDate(terms.date)}. Pilih setuju dan tanda tangan, atau tidak setuju dengan alasan.`);
    }
    return this.forSession(sessionId);
  }

  async cancel(actor: AuthUser, id: string, reason: string) {
    const b = await this.one(id, actor);
    // Selama masih menunggu atau mengikat; ganti rugi yang sudah jatuh tempo pun boleh dibebaskan
    if (!['PENDING', 'ACTIVE', 'DUE'].includes(b.state)) throw new BadRequestException('Surat ini sudah tidak berlaku');
    const { count } = await this.prisma.trainingBond.updateMany({
      where: { id, status: b.row.status, settledAt: b.row.settledAt },
      data: { status: TrainingBondStatus.CANCELLED, cancelReason: reason },
    });
    if (!count) throw new ConflictException('Surat baru saja berubah. Muat ulang halaman');
    this.tell(b.row.employee.userId, `Surat training dibatalkan: ${b.row.title}`, `Ikatan training ini tidak berlaku lagi. Alasan: ${reason}`);
    return view(await this.one(id));
  }

  /** Catat ganti rugi sudah dibayar, atau batalkan catatannya. Tidak memotong gaji. */
  async settle(actor: AuthUser, id: string, paid: boolean) {
    const b = await this.one(id, actor);
    if (b.state !== (paid ? 'DUE' : 'PAID')) throw new BadRequestException(paid ? 'Tidak ada ganti rugi yang belum dibayar di surat ini' : 'Ganti rugi ini belum tercatat dibayar');
    await this.prisma.trainingBond.update({ where: { id }, data: paid ? { settledAt: new Date(), settledExitId: b.exit!.id } : { settledAt: null, settledExitId: null } });
    return view(await this.one(id));
  }

  // ---------- saat karyawan keluar ----------

  async dueOn(employeeId: string, lastDay: string) {
    const rows = await this.states({ employeeId, status: TrainingBondStatus.SIGNED });
    const due = dueBond(rows.map((b) => facts(b.row)), parseDateParam(lastDay));
    return due && view(rows.find((b) => b.row.id === due.id)!, false);
  }

  async check(actor: AuthUser, employeeId: string, lastDay: string) {
    const e = await this.prisma.employeeProfile.findUnique({ where: { id: employeeId ?? '' }, select: { outletId: true } });
    if (!e) throw new NotFoundException('Karyawan tidak ditemukan');
    assertOutletAccess(actor, e.outletId, 'Anda hanya bisa melihat karyawan di cabang Anda');
    return { bond: await this.dueOn(employeeId, lastDay) };
  }

  /** Ganti rugi per proses keluar (kunci: id proses keluar). */
  async owedByExit(employeeIds: string[]) {
    const rows = employeeIds.length ? await this.states({ employeeId: { in: employeeIds } }) : [];
    return new Map(rows.filter((b) => b.state === 'DUE' || b.state === 'PAID').map((b) => [b.exit!.id, view(b, false)]));
  }

  // ---------- kru di HP ----------

  async mine(userId: string) {
    return (await this.states({ employee: { userId } })).filter((b) => ['PENDING', 'ACTIVE', 'ENDED'].includes(b.state)).map((b) => view(b));
  }

  private async open(userId: string, id: string) {
    const b = (await this.states({ employee: { userId } })).find((x) => x.row.id === id);
    if (!b) throw new NotFoundException('Surat training tidak ditemukan');
    if (b.state !== 'PENDING') throw new BadRequestException('Surat ini sudah dijawab atau dibatalkan');
    return b.row;
  }

  async sign(userId: string, id: string, signatureBase64: string) {
    const row = await this.open(userId, id);
    const signatureUrl = await savePublicPhoto('training-bonds', decodePhoto(signatureBase64, 'Tanda tangan', 200));
    await this.respond(row, { status: TrainingBondStatus.SIGNED, signedAt: new Date(), signatureUrl });
    this.tellHr(row, `✍️ Surat training disetujui: ${row.title}`);
    return this.mine(userId);
  }

  async decline(userId: string, id: string, reason: string) {
    const row = await this.open(userId, id);
    await this.respond(row, { status: TrainingBondStatus.DECLINED, declineReason: reason });
    this.tellHr(row, `📄 Surat training tidak disetujui: ${row.title}\n"${reason}"`);
    return this.mine(userId);
  }

  private async respond(row: Row, data: Prisma.TrainingBondUpdateManyMutationInput) {
    const { count } = await this.prisma.trainingBond.updateMany({ where: { id: row.id, status: TrainingBondStatus.PENDING }, data });
    if (!count) throw new ConflictException('Surat baru saja berubah. Buka lagi dari beranda');
  }

  private tell(userId: string, title: string, body: string) {
    this.notifications.fire(() => this.notifications.crewMessage(userId, title, body));
  }

  private tellHr(row: Row, text: string) {
    this.notifications.fire(async () =>
      this.notifications.notify(
        await this.notifications.admins([UserRole.HR_ADMIN], row.employee.outletId),
        `${text}\n${row.employeeName} (${row.outletName})`,
        this.notifications.adminLink('development', 'training-bonds'),
      ),
    );
  }
}
