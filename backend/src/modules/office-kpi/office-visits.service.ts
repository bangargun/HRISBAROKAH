import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { FaceCheckKind } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { businessDateString, businessDateTime, businessToday, parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { calculateDistanceInMeters } from '../../common/utils/geofence.util';
import { AuthUser, assertNotOwn, assertOutletAccess } from '../../common/utils/outlet-scope.util';
import { FaceEnrollmentService } from '../face/face-enrollment.service';
import { ManualVisitDto, VisitDto } from './office-kpi.dto';
import { OfficeKpiService } from './office-kpi.service';
import { minutesOf } from './office-kpi.rules';

/** Absen masuk dan pulang kunjungan resto lewat HP, dan catatan HR bila admin lupa. */
@Injectable()
export class OfficeVisitsService {
  constructor(private prisma: PrismaService, private kpi: OfficeKpiService, private face: FaceEnrollmentService) {}

  /** Resto yang diawasi akun ini, setelah HP dipastikan berada di sana. */
  private async atOutlet(userId: string, dto: VisitDto) {
    const [own, settings] = await Promise.all([
      this.prisma.officeKpiOutlet.findFirst({ where: { employee: { userId, user: { isActive: true } }, outletId: dto.outletId, toDate: null }, include: { outlet: true } }),
      this.kpi.settings(),
    ]);
    if (!own) throw new ForbiddenException('Resto ini tidak ada di daftar yang Anda awasi');
    const { latitude, longitude, name } = own.outlet;
    if (!latitude && !longitude) throw new BadRequestException(`Titik lokasi ${name} belum diatur. Minta HR mengisinya di menu Cabang.`);
    const distance = Math.round(calculateDistanceInMeters(latitude, longitude, dto.latitude, dto.longitude));
    if (distance > settings.visitRadiusM) {
      const far = distance >= 1000 ? `${(distance / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} km` : `${distance} meter`;
      throw new BadRequestException(`HP Anda ${far} dari ${name}. Absen kunjungan paling jauh ${settings.visitRadiusM} meter dari resto.`);
    }
    return { employeeId: own.employeeId, distance, name };
  }

  async start(userId: string, dto: VisitDto) {
    const { employeeId, distance } = await this.atOutlet(userId, dto);
    const date = businessToday();
    const open = { employeeId, date, endAt: null };
    this.assertNoOpen(await this.prisma.officeVisit.findFirst({ where: open, include: { outlet: { select: { name: true } } } }));
    const { photoUrl } = await this.face.verifyForAttendance(employeeId, dto.photoBase64, FaceCheckKind.CLOCK_IN);
    await this.prisma.$transaction(async (tx) => {
      // Tombol yang ditekan dua kali tidak membuka dua kunjungan
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${employeeId}))`;
      this.assertNoOpen(await tx.officeVisit.findFirst({ where: open, include: { outlet: { select: { name: true } } } }));
      await tx.officeVisit.create({ data: { employeeId, outletId: dto.outletId, date, startAt: new Date(), startPhotoUrl: photoUrl, startDistanceM: distance } });
    });
    return { ok: true };
  }

  private assertNoOpen(visit: { outlet: { name: string } } | null) {
    if (visit) throw new BadRequestException(`Kunjungan ke ${visit.outlet.name} masih berjalan. Absen pulang dulu di sana.`);
  }

  async end(userId: string, dto: VisitDto) {
    const { employeeId, distance } = await this.atOutlet(userId, dto);
    const visit = await this.prisma.officeVisit.findFirst({ where: { employeeId, outletId: dto.outletId, date: businessToday(), endAt: null } });
    if (!visit) throw new BadRequestException('Tidak ada kunjungan yang sedang berjalan di resto ini');
    const { photoUrl } = await this.face.verifyForAttendance(employeeId, dto.photoBase64, FaceCheckKind.CLOCK_OUT);
    const endAt = new Date();
    const saved = await this.prisma.officeVisit.updateMany({ where: { id: visit.id, endAt: null }, data: { endAt, endPhotoUrl: photoUrl, endDistanceM: distance } });
    if (!saved.count) throw new BadRequestException('Kunjungan ini sudah diakhiri');
    return { minutes: minutesOf({ startAt: visit.startAt, endAt }) };
  }

  // ---------- HR ----------

  async addManual(actor: AuthUser & { profile?: { fullName?: string } | null }, dto: ManualVisitDto) {
    const date = parseDateParam(dto.date);
    const startAt = businessDateTime(date, dto.start);
    const endAt = businessDateTime(date, dto.end);
    if (endAt <= startAt) throw new BadRequestException('Jam pulang harus sesudah jam masuk');
    if (endAt > new Date()) throw new BadRequestException('Kunjungan yang belum terjadi tidak bisa dicatat');
    const day = toDateOnly(date);
    const own = await this.prisma.officeKpiOutlet.findFirst({
      where: { employeeId: dto.employeeId, outletId: dto.outletId, fromDate: { lte: day }, OR: [{ toDate: null }, { toDate: { gte: day } }] },
      select: { employee: { select: { userId: true, outletId: true } } },
    });
    if (!own) throw new NotFoundException('Admin ini tidak mengawasi resto itu di tanggal tersebut');
    await this.check(actor, own.employee);
    return this.prisma.officeVisit.create({
      data: { employeeId: dto.employeeId, outletId: dto.outletId, date: day, startAt, endAt, note: dto.note.trim(), enteredByName: actor.profile?.fullName || actor.username },
    });
  }

  /** Hanya catatan HR yang bisa dihapus; absen dari HP tetap tersimpan. */
  async removeManual(actor: AuthUser, id: string) {
    const visit = await this.prisma.officeVisit.findUnique({ where: { id }, select: { enteredByName: true, employee: { select: { userId: true, outletId: true } } } });
    if (!visit) throw new NotFoundException('Kunjungan tidak ditemukan');
    if (!visit.enteredByName) throw new BadRequestException('Absen kunjungan dari HP tidak bisa dihapus');
    await this.check(actor, visit.employee);
    await this.prisma.officeVisit.delete({ where: { id } });
    return { ok: true };
  }

  private async check(actor: AuthUser, employee: { userId: string; outletId: string }) {
    assertNotOwn(actor, employee.userId, 'Kunjungan milik sendiri harus dicatat orang lain');
    assertOutletAccess(actor, employee.outletId, 'Anda tidak punya izin untuk cabang ini');
  }
}
