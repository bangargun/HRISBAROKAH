import { Injectable } from '@nestjs/common';
import { ManualDayKind, OutletKind, RequestStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { addDays, businessDateString, businessDateTime, toDateOnly } from '../../common/utils/business-date.util';
import { activeManualDays, attendanceAutoStart } from '../../common/utils/manual-attendance.util';
import { AuthUser, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { dayTypeFor, holidaysBetween, workWindow } from '../../common/utils/work-hours.util';
import { OPEN_ATTENDANCE_MAX_MS } from '../kiosk/kiosk.rules';
import { LEAVE_TYPES } from '../requests/requests.service';
import { liveArea, liveStatus } from './live-status.util';

// Sama dengan papan tablet: peran admin bukan kru lapangan
const ADMIN_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.OWNER];

interface Shift {
  outletId: string;
  clockIn: Date | null;
  clockOut: Date | null;
  lateMinutes: number;
  photoUrl: string | null;
  breaks: { start: Date; end: Date | null }[];
}

/** Live Presensi: keadaan setiap kru resto saat ini, dibaca dari absen, jadwal, cuti dan isian HR. */
@Injectable()
export class LiveAttendanceService {
  constructor(private prisma: PrismaService) {}

  async now(actor: AuthUser) {
    const now = new Date();
    const today = businessDateString(now);
    const date = toDateOnly(today);
    const scope = scopedOutletId(actor);
    const [outlets, holidays, autoStart] = await Promise.all([
      this.prisma.outlet.findMany({ where: { kind: OutletKind.RESTO, isActive: true, ...(scope && { id: scope }) }, orderBy: { name: 'asc' } }),
      holidaysBetween(this.prisma, today, today),
      attendanceAutoStart(this.prisma),
    ]);
    const ids = outlets.map((o) => o.id);
    const inScope = { in: ids };
    // Shift yang mulai kemarin dan belum absen pulang masih berjalan lewat tengah malam (aturan 16 jam tablet)
    const live = {
      clockInTime: { not: null },
      OR: [{ date }, { date: toDateOnly(addDays(today, -1)), clockOutTime: null, clockInTime: { gte: new Date(now.getTime() - OPEN_ATTENDANCE_MAX_MS) } }],
    };
    const crew = await this.prisma.employeeProfile.findMany({
      where: {
        user: { isActive: true, role: { notIn: ADMIN_ROLES } },
        OR: [{ outletId: inScope }, { shiftSchedules: { some: { date, outletId: inScope } } }, { attendances: { some: { outletId: inScope, ...live } } }],
      },
      select: {
        id: true,
        fullName: true,
        gender: true,
        outletId: true,
        outlet: { select: { name: true } },
        position: { select: { title: true, department: { select: { name: true } } } },
        shiftSchedules: { where: { date }, select: { outletId: true } },
        attendances: { where: live, include: { breaks: { orderBy: { startBreak: 'asc' } } }, orderBy: [{ date: 'desc' }, { clockInTime: 'desc' }], take: 1 },
        manualDays: { where: { date, ...activeManualDays(autoStart) } },
        requests: {
          where: {
            status: RequestStatus.APPROVED,
            type: { in: LEAVE_TYPES },
            startDate: { lte: businessDateTime(today, '23:59') },
            OR: [{ endDate: { gte: date } }, { endDate: null, startDate: { gte: date } }],
          },
          select: { type: true },
          take: 1,
        },
      },
      orderBy: { fullName: 'asc' },
    });

    const dayType = dayTypeFor(today, holidays);
    const windowOf = new Map(
      outlets.map((o) => {
        const w = workWindow(o, dayType);
        const start = businessDateTime(today, w.start);
        // Jam buka untuk tamu bila diisi; tanpa itu jam kerja kru
        const open = (dayType === 'HOLIDAY' ? o.holidayOpen : dayType === 'WEEKEND' ? o.weekendOpen : null) ?? o.weekdayOpen ?? w.start;
        const close = (dayType === 'HOLIDAY' ? o.holidayClose : dayType === 'WEEKEND' ? o.weekendClose : null) ?? o.weekdayClose ?? w.end;
        return [o.id, { ...w, open, openAt: businessDateTime(today, open), closeAt: businessDateTime(close <= open ? addDays(today, 1) : today, close), startAt: start, endAt: businessDateTime(w.end <= w.start ? addDays(today, 1) : today, w.end) }];
      }),
    );
    const at = (time: string | null, after?: string | null) => (time ? businessDateTime(after && time <= after ? addDays(today, 1) : today, time) : null);

    const people = crew.flatMap((e) => {
      const schedule = e.shiftSchedules[0];
      const manual = e.manualDays[0];
      const row = e.attendances[0];
      const planned = schedule?.outletId ?? e.outletId;
      let shift: Shift | null = row
        ? {
            outletId: row.outletId,
            clockIn: row.clockInTime,
            clockOut: row.clockOutTime,
            lateMinutes: row.lateMinutes,
            photoUrl: row.clockInPhotoUrl,
            breaks: row.breaks.map((b) => ({ start: b.startBreak, end: b.endBreak })),
          }
        : null;
      const plannedWindow = windowOf.get(planned);
      // Lupa absen pulang kemarin tidak menutupi jadwal hari ini yang sudah mulai
      if (row && row.date.getTime() !== date.getTime() && schedule && plannedWindow && now >= plannedWindow.startAt) shift = null;
      // Isian HR menggantikan absen tablet, sama dengan Presensi Harian
      if (manual) {
        const came = manual.kind === ManualDayKind.HADIR || manual.kind === ManualDayKind.TELAT;
        const breakStart = at(manual.breakStart, manual.clockIn);
        shift = came
          ? {
              outletId: row?.outletId ?? planned,
              clockIn: at(manual.clockIn),
              // Tanpa jam pulang: dianggap bekerja sampai jam kerja selesai
              clockOut: at(manual.clockOut, manual.clockIn) ?? plannedWindow?.endAt ?? null,
              lateMinutes: manual.lateMinutes,
              photoUrl: row?.clockInPhotoUrl ?? null,
              breaks: breakStart ? [{ start: breakStart, end: at(manual.breakEnd, manual.clockIn) }] : [],
            }
          : null;
      }
      const outletId = shift?.outletId ?? planned;
      const window = windowOf.get(outletId);
      // Hari ini bertugas di cabang yang tidak boleh dilihat akun ini (atau bukan resto)
      if (!window) return [];
      const leaveType = manual ? (manual.kind === ManualDayKind.OFF ? 'OFF' : null) : (e.requests[0]?.type ?? null);
      const breaks = shift?.breaks.filter((b) => b.start <= now) ?? [];
      return [
        {
          outletId,
          employeeId: e.id,
          fullName: e.fullName,
          gender: e.gender,
          position: e.position.title,
          area: liveArea(e.position.title, e.position.department.name),
          homeOutletName: e.outletId === outletId ? null : e.outlet.name,
          status: liveStatus({ now, attendance: shift, leaveType, scheduled: !!schedule || !!manual, workStart: window.startAt }),
          leaveType,
          clockIn: shift?.clockIn ?? null,
          clockOut: shift?.clockOut && shift.clockOut <= now ? shift.clockOut : null,
          lateMinutes: shift?.lateMinutes ?? 0,
          breaks: breaks.map((b) => ({ start: b.start, end: b.end && b.end <= now ? b.end : null })),
          photoUrl: shift?.photoUrl ?? null,
        },
      ];
    });

    return {
      serverTime: now.toISOString(),
      outlets: outlets.map((o) => {
        const { start, end, startAt, endAt, open, openAt, closeAt } = windowOf.get(o.id)!;
        return { id: o.id, name: o.name, breakLimitMins: o.breakLimitMins, workStart: start, workEnd: end, startAt, endAt, open, openAt, closeAt, crew: people.filter((p) => p.outletId === o.id).map(({ outletId, ...p }) => p) };
      }),
    };
  }
}
