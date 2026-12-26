import { Injectable } from '@nestjs/common';
import { ManualDayKind, OutletKind, RequestStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { addDays, businessDateString, businessDateTime, toDateOnly } from '../../common/utils/business-date.util';
import { activeManualDays, attendanceAutoStart } from '../../common/utils/manual-attendance.util';
import { worksRestoDays } from '../../common/utils/office-days.util';
import { AuthUser, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { dayTypeFor, guestWindow, holidaysBetween, workWindow } from '../../common/utils/work-hours.util';
import { OPEN_ATTENDANCE_MAX_MS } from '../kiosk/kiosk.rules';
import { LEAVE_TYPES } from '../requests/requests.service';
import { liveArea, liveStatus } from './live-status.util';

// Sama dengan papan tablet: peran admin bukan kru lapangan
const ADMIN_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN, UserRole.OWNER];
// Di Kantor mereka staf yang ikut absen
const OFFICE_ADMINS: UserRole[] = [UserRole.HR_ADMIN, UserRole.FINANCE_ADMIN];

/** Jam kerja satu orang hari ini; null = staf Kantor yang jam masuk atau pulangnya belum diisi. */
interface Hours {
  workStart: string | null;
  workEnd: string | null;
  startAt: Date;
  endAt: Date;
}

interface Shift {
  outletId: string;
  clockIn: Date | null;
  clockOut: Date | null;
  lateMinutes: number;
  photoUrl: string | null;
  breaks: { start: Date; end: Date | null }[];
}

/** Live Presensi: keadaan setiap kru resto dan staf Kantor saat ini, dibaca dari absen, jadwal, cuti dan isian HR. */
@Injectable()
export class LiveAttendanceService {
  constructor(private prisma: PrismaService) {}

  async now(actor: AuthUser) {
    const now = new Date();
    const today = businessDateString(now);
    const date = toDateOnly(today);
    const scope = scopedOutletId(actor);
    const [outlets, holidays, holiday, autoStart] = await Promise.all([
      this.prisma.outlet.findMany({ where: { isActive: true, ...(scope && { id: scope }) }, orderBy: [{ kind: 'asc' }, { name: 'asc' }] }),
      holidaysBetween(this.prisma, today, today),
      this.prisma.publicHoliday.findUnique({ where: { date }, select: { religious: true } }),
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
        user: { isActive: true },
        AND: { OR: [{ user: { role: { notIn: ADMIN_ROLES } } }, { outlet: { kind: OutletKind.KANTOR }, user: { role: { in: OFFICE_ADMINS } } }] },
        OR: [{ outletId: inScope }, { shiftSchedules: { some: { date, outletId: inScope } } }, { attendances: { some: { outletId: inScope, ...live } } }],
      },
      select: {
        id: true,
        fullName: true,
        gender: true,
        outletId: true,
        outlet: { select: { name: true, kind: true } },
        user: { select: { role: true } },
        officeWorkStart: true,
        officeWorkEnd: true,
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
    const span = (start: string, end: string) => ({ startAt: businessDateTime(today, start), endAt: businessDateTime(end <= start ? addDays(today, 1) : today, end) });
    const windowOf = new Map(
      outlets.map((o) => {
        const w = workWindow(o, dayType);
        // Jam buka untuk tamu bila diisi; tanpa itu jam kerja kru
        const guest = guestWindow(o, dayType);
        const open = guest.open ?? w.start;
        const close = guest.close ?? w.end;
        return [
          o.id,
          {
            kind: o.kind,
            hours: { workStart: w.start, workEnd: w.end, ...span(w.start, w.end) } as Hours,
            open,
            openAt: businessDateTime(today, open),
            closeAt: businessDateTime(close <= open ? addDays(today, 1) : today, close),
          },
        ];
      }),
    );
    // Kantor: Senin-Sabtu dan bukan tanggal merah keagamaan, sama dengan Presensi Harian
    const officeOpen = date.getUTCDay() !== 0 && !holiday?.religious;
    const hoursOf = (e: (typeof crew)[number], outletId: string): Hours | undefined => {
      const window = windowOf.get(outletId);
      if (window?.kind !== OutletKind.KANTOR) return window?.hours;
      const { officeWorkStart: workStart, officeWorkEnd: workEnd } = e;
      // Jam belum diisi: tidak ada batas telat, jadi tidak pernah dianggap tidak hadir hari ini
      const midnight = businessDateTime(addDays(today, 1), '00:00');
      const { startAt, endAt } = span(workStart ?? '00:00', workEnd ?? '00:00');
      return { workStart, workEnd, startAt: workStart ? startAt : midnight, endAt: workEnd ? endAt : midnight };
    };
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
      const plannedHours = hoursOf(e, planned);
      // Lupa absen pulang kemarin tidak menutupi jadwal hari ini yang sudah mulai
      if (row && row.date.getTime() !== date.getTime() && schedule && plannedHours && now >= plannedHours.startAt) shift = null;
      // Isian HR menggantikan absen tablet, sama dengan Presensi Harian
      if (manual) {
        const came = manual.kind === ManualDayKind.HADIR || manual.kind === ManualDayKind.TELAT;
        const breakStart = at(manual.breakStart, manual.clockIn);
        shift = came
          ? {
              outletId: row?.outletId ?? planned,
              clockIn: at(manual.clockIn),
              // Tanpa jam pulang: dianggap bekerja sampai jam kerja selesai
              clockOut: at(manual.clockOut, manual.clockIn) ?? plannedHours?.endAt ?? null,
              lateMinutes: manual.lateMinutes,
              photoUrl: row?.clockInPhotoUrl ?? null,
              breaks: breakStart ? [{ start: breakStart, end: at(manual.breakEnd, manual.clockIn) }] : [],
            }
          : null;
      }
      const outletId = shift?.outletId ?? planned;
      const hours = hoursOf(e, outletId);
      // Hari ini bertugas di cabang yang tidak boleh dilihat akun ini
      if (!hours) return [];
      const office = windowOf.get(outletId)!.kind === OutletKind.KANTOR;
      const officeDay = office && (worksRestoDays(e.user.role) || officeOpen);
      const leaveType = manual ? (manual.kind === ManualDayKind.OFF ? 'OFF' : null) : (e.requests[0]?.type ?? null);
      const breaks = shift?.breaks.filter((b) => b.start <= now) ?? [];
      return [
        {
          outletId,
          employeeId: e.id,
          fullName: e.fullName,
          gender: e.gender,
          position: e.position.title,
          area: office ? 'OFFICE' : liveArea(e.position.title, e.position.department.name),
          homeOutletName: e.outletId === outletId ? null : e.outlet.name,
          status: liveStatus({ now, attendance: shift, leaveType, scheduled: !!schedule || !!manual || officeDay, workStart: hours.startAt }),
          leaveType,
          ...hours,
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
        const { hours, ...window } = windowOf.get(o.id)!;
        const crew = people.filter((p) => p.outletId === o.id).map(({ outletId, ...p }) => p);
        return { id: o.id, name: o.name, breakLimitMins: o.breakLimitMins, ...hours, ...window, crew };
      }),
    };
  }
}
