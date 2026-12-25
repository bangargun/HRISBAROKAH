import { createHash } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CompanyRules, Outlet, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, assertOutletAccess, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { CrewKpiService } from '../crew-kpi/crew-kpi.service';
import { CrewWeights } from '../crew-kpi/crew-kpi.rules';
import { NotificationsService } from '../notifications/notifications.service';
import { PayrollService } from '../payroll/payroll.service';
import { companyRules, RuleChapter, RulesOutlet } from './company-rules.text';
import { PublishRulesDto } from './legal-docs.dto';

const longDate = (d: Date) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
/** Nama cabang yang tersimpan huruf kapital semua ditulis Title Case di naskah. */
const nameOf = (o: Pick<Outlet, 'name'>) =>
  o.name === o.name.toUpperCase() ? o.name.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()) : o.name;
/** Dibaca per bagian karena jsonb tidak menjaga urutan kunci. */
const hashOf = (chapters: RuleChapter[]) =>
  createHash('sha256')
    .update(JSON.stringify(chapters.map((c) => [c.title, c.articles.map((a) => [a.title, a.items, a.table ? [a.table.head, a.table.rows] : null])])))
    .digest('hex');
const chaptersOf = (r: CompanyRules) => r.chapters as unknown as RuleChapter[];
const published = (r: CompanyRules | undefined) => (r ? { effectiveDate: r.effectiveDate, publishedAt: r.publishedAt, publishedByName: r.publishedByName } : null);
// Naskah yang belum terbit memuat aturan gaji terbaru: hanya HR dan Super Admin
const isManager = (actor: AuthUser) => actor.role === UserRole.SUPER_ADMIN || actor.role === UserRole.HR_ADMIN;

@Injectable()
export class CompanyRulesService {
  constructor(
    private prisma: PrismaService,
    private payroll: PayrollService,
    private crewKpi: CrewKpiService,
    private notifications: NotificationsService,
  ) {}

  private async draft(outlet: Outlet, weights?: CrewWeights) {
    const chapters = companyRules(
      { ...outlet, name: nameOf(outlet) } as unknown as RulesOutlet,
      await this.payroll.rulesFor(outlet.id),
      weights ?? (await this.crewKpi.settings()).weights,
    );
    return { chapters, hash: hashOf(chapters) };
  }

  private latest(outletId: string) {
    return this.prisma.companyRules.findFirst({ where: { outletId }, orderBy: { publishedAt: 'desc' } });
  }

  private async outletOrThrow(id: string) {
    const outlet = await this.prisma.outlet.findUnique({ where: { id } });
    if (!outlet) throw new NotFoundException('Cabang tidak ditemukan');
    return outlet;
  }

  /** Satu baris per cabang aktif, untuk daftar Surat & kontrak. */
  async list(actor: AuthUser) {
    const manager = isManager(actor);
    const [outlets, { weights }] = await Promise.all([
      this.prisma.outlet.findMany({
        where: { isActive: true, id: scopedOutletId(actor) },
        include: { companyRules: { orderBy: { publishedAt: 'desc' }, take: 1 } },
        orderBy: { name: 'asc' },
      }),
      this.crewKpi.settings(),
    ]);
    const rows = await Promise.all(
      outlets.map(async ({ companyRules: [last], ...o }) => ({
        outletId: o.id,
        outletName: nameOf(o),
        published: published(last),
        changed: manager && !!last && (await this.draft(o, weights)).hash !== hashOf(chaptersOf(last)),
      })),
    );
    return manager ? rows : rows.filter((r) => r.published);
  }

  async one(actor: AuthUser, outletId: string) {
    assertOutletAccess(actor, outletId, 'Anda tidak punya izin untuk cabang ini');
    const [outlet, last] = await Promise.all([this.outletOrThrow(outletId), this.latest(outletId)]);
    const draft = isManager(actor) ? await this.draft(outlet) : null;
    return {
      outletId,
      outletName: nameOf(outlet),
      brand: outlet.brand,
      published: last && { ...published(last), chapters: chaptersOf(last) },
      // null: tidak ada yang perlu diterbitkan
      draft: draft && (!last || draft.hash !== hashOf(chaptersOf(last))) ? draft : null,
    };
  }

  async publish(actor: AuthUser, outletId: string, dto: PublishRulesDto) {
    const [outlet, last] = await Promise.all([this.outletOrThrow(outletId), this.latest(outletId)]);
    const { chapters, hash } = await this.draft(outlet);
    if (hash !== dto.hash) throw new ConflictException('Aturan cabang baru saja berubah. Muat ulang naskahnya, lalu baca lagi sebelum diterbitkan.');
    if (last && hash === hashOf(chaptersOf(last))) throw new ConflictException('Naskah ini sudah terbit.');
    const effectiveDate = toDateOnly(parseDateParam(dto.effectiveDate));
    const name = await this.prisma.employeeProfile.findUnique({ where: { userId: actor.id }, select: { fullName: true } });
    await this.prisma.companyRules.create({
      data: { outletId, effectiveDate, chapters: chapters as unknown as object[], publishedByName: name?.fullName || actor.username },
    });
    this.notifications.fire(async () => {
      const crew = await this.prisma.employeeProfile.findMany({ where: { outletId, user: { isActive: true } }, select: { userId: true } });
      for (const { userId } of crew) {
        await this.notifications.crewMessage(
          userId,
          last ? 'Peraturan perusahaan diperbarui' : 'Peraturan perusahaan sudah terbit',
          `Peraturan perusahaan ${nameOf(outlet)} berlaku mulai ${longDate(effectiveDate)}. Baca di menu Peraturan di beranda aplikasi.`,
        );
      }
    });
    return this.one(actor, outletId);
  }

  /** Untuk aplikasi kru: hanya yang sudah terbit, cabangnya sendiri. */
  async mine(userId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({ where: { userId }, include: { outlet: true } });
    if (!profile) throw new NotFoundException('Data karyawan tidak ditemukan');
    const last = await this.latest(profile.outletId);
    return { outletName: nameOf(profile.outlet), effectiveDate: last?.effectiveDate ?? null, chapters: last ? chaptersOf(last) : [] };
  }
}
