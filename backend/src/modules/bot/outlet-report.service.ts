import { Injectable } from '@nestjs/common';
import { Outlet, RequestStatus, RequestType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BUSINESS_TIMEZONE, addDays, businessDateString, businessDateTime, toDateOnly } from '../../common/utils/business-date.util';
import { dayTypeFor, holidaysBetween, workWindow } from '../../common/utils/work-hours.util';

type LeaveKind = 'SAKIT' | 'IZIN' | 'CUTI';
const LEAVE_OF: Partial<Record<RequestType, LeaveKind>> = {
  SAKIT: 'SAKIT',
  IZIN: 'IZIN',
  CUTI_TAHUNAN: 'CUTI',
  CUTI_KHUSUS: 'CUTI',
};
const LEAVE_TYPES = Object.keys(LEAVE_OF) as RequestType[];

const ymdOf = (d: Date) => d.toISOString().slice(0, 10);
const hhmm = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: BUSINESS_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const dayLabel = (ymd: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(toDateOnly(ymd));
const monthLabel = (ymd: string) => new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(toDateOnly(ymd));
const firstName = (name: string) => name.split(/\s+/).slice(0, 2).join(' ');
/** Batas panjang pesan Telegram 4096; disisakan ruang untuk catatan terpotong. */
const MAX_TEXT = 3900;

export function clip(text: string) {
  if (text.length <= MAX_TEXT) return text;
  return `${text.slice(0, MAX_TEXT).replace(/\n[^\n]*$/, '')}\n… (terpotong, lihat web admin untuk daftar lengkap)`;
}

/**
 * Laporan per cabang untuk bot Telegram: kehadiran hari ini / bulan ini dan rekap istirahat.
 * Kru cabang = dijadwalkan di cabang ini, absen di cabang ini, atau karyawan aktif cabang ini.
 * Sakit, izin dan cuti dari pengajuan yang sudah disetujui.
 */
@Injectable()
export class OutletReportService {
  constructor(private prisma: PrismaService) {}

  private schedulesIn(outletId: string, from: string, to: string) {
    return this.prisma.shiftSchedule.findMany({
      where: { date: { gte: toDateOnly(from), lte: toDateOnly(to) }, OR: [{ outletId }, { outletId: null, employee: { outletId } }] },
      select: { date: true, employeeId: true, employee: { select: { fullName: true, user: { select: { isActive: true } } } } },
    });
  }

  private attendancesIn(outletId: string, from: string, to: string) {
    return this.prisma.attendance.findMany({
      where: { outletId, date: { gte: toDateOnly(from), lte: toDateOnly(to) }, clockInTime: { not: null } },
      select: { date: true, employeeId: true, clockInTime: true, lateMinutes: true, employee: { select: { fullName: true } } },
    });
  }

  /** Pengajuan disetujui yang menutupi rentang, untuk kru tertentu. Kunci: employeeId|YYYY-MM-DD. */
  private async leavesIn(employeeIds: string[], from: string, to: string) {
    const rows = await this.prisma.employeeRequest.findMany({
      where: {
        employeeId: { in: employeeIds },
        type: { in: LEAVE_TYPES },
        status: RequestStatus.APPROVED,
        startDate: { lte: toDateOnly(to) },
        endDate: { gte: toDateOnly(from) },
      },
      select: { employeeId: true, type: true, startDate: true, endDate: true },
    });
    const map = new Map<string, LeaveKind>();
    for (const r of rows) {
      if (!r.startDate || !r.endDate) continue;
      for (let d = ymdOf(r.startDate) < from ? from : ymdOf(r.startDate); d <= ymdOf(r.endDate) && d <= to; d = addDays(d, 1)) {
        map.set(`${r.employeeId}|${d}`, LEAVE_OF[r.type]!);
      }
    }
    return map;
  }

  private async homeCrew(outletId: string) {
    return this.prisma.employeeProfile.findMany({
      where: { outletId, user: { isActive: true } },
      select: { id: true, fullName: true },
    });
  }

  async attendanceToday(outlet: Outlet) {
    const ymd = businessDateString();
    const [schedules, attendances, home] = await Promise.all([
      this.schedulesIn(outlet.id, ymd, ymd),
      this.attendancesIn(outlet.id, ymd, ymd),
      this.homeCrew(outlet.id),
    ]);
    const names = new Map<string, string>();
    for (const e of home) names.set(e.id, e.fullName);
    for (const s of schedules) names.set(s.employeeId, s.employee.fullName);
    for (const a of attendances) names.set(a.employeeId, a.employee.fullName);
    const leaves = await this.leavesIn([...names.keys()], ymd, ymd);
    const leaveOf = (id: string) => leaves.get(`${id}|${ymd}`);

    const scheduled = schedules.filter((s) => s.employee.user.isActive).map((s) => s.employeeId);
    const present = new Map(attendances.map((a) => [a.employeeId, a]));
    const late = attendances.filter((a) => a.lateMinutes > 0);
    const onLeave = [...names.keys()].filter((id) => leaveOf(id) && !present.has(id));
    const count = (k: LeaveKind) => onLeave.filter((id) => leaveOf(id) === k).length;
    const notYet = scheduled.filter((id) => !present.has(id) && !leaveOf(id));

    const window = workWindow(outlet, dayTypeFor(ymd, await holidaysBetween(this.prisma, ymd, ymd)));
    const overdue = Math.floor((Date.now() - businessDateTime(ymd, window.start).getTime()) / 60_000);
    const sortByName = (ids: string[]) => ids.map((id) => names.get(id)!).sort((a, b) => a.localeCompare(b, 'id'));

    const lines = [
      `📋 Kehadiran · ${outlet.name} · ${dayLabel(ymd)}`,
      scheduled.length ? `Dijadwalkan ${scheduled.length}` : 'Jadwal kru hari ini belum dibuat',
      `✅ Hadir ${present.size} (tepat waktu ${present.size - late.length}, terlambat ${late.length})`,
      `🤒 Sakit ${count('SAKIT')} · 📝 Izin ${count('IZIN')} · 🏖 Cuti ${count('CUTI')}`,
    ];
    if (scheduled.length) {
      lines.push(
        notYet.length
          ? `⏳ Belum absen ${notYet.length}: ${sortByName(notYet).join(', ')}${overdue > 0 ? ` (jam masuk ${window.start}, lewat ${overdue} menit)` : ` (jam masuk ${window.start})`}`
          : '⏳ Belum absen 0',
      );
    }
    const sick = onLeave.filter((id) => leaveOf(id) === 'SAKIT');
    if (sick.length) lines.push(`Sakit: ${sortByName(sick).join(', ')}`);
    if (late.length) {
      lines.push(
        `Terlambat: ${late
          .sort((a, b) => b.lateMinutes - a.lateMinutes)
          .map((a) => `${firstName(a.employee.fullName)} (${a.lateMinutes} mnt, ${hhmm(a.clockInTime!)})`)
          .join(', ')}`,
      );
    }
    return clip(lines.join('\n'));
  }

  async attendanceMonth(outlet: Outlet) {
    const today = businessDateString();
    const from = `${today.slice(0, 8)}01`;
    const [schedules, attendances, home] = await Promise.all([
      this.schedulesIn(outlet.id, from, today),
      this.attendancesIn(outlet.id, from, today),
      this.homeCrew(outlet.id),
    ]);
    const names = new Map<string, string>();
    for (const e of home) names.set(e.id, e.fullName);
    for (const s of schedules) names.set(s.employeeId, s.employee.fullName);
    for (const a of attendances) names.set(a.employeeId, a.employee.fullName);
    const leaves = await this.leavesIn([...names.keys()], from, today);

    type Row = { h: number; t: number; tMin: number; s: number; i: number; c: number; a: number };
    const rows = new Map<string, Row>([...names.keys()].map((id) => [id, { h: 0, t: 0, tMin: 0, s: 0, i: 0, c: 0, a: 0 }]));
    const presentKey = new Set<string>();
    for (const a of attendances) {
      const r = rows.get(a.employeeId)!;
      r.h++;
      if (a.lateMinutes > 0) {
        r.t++;
        r.tMin += a.lateMinutes;
      }
      presentKey.add(`${a.employeeId}|${ymdOf(a.date)}`);
    }
    for (const [key, kind] of leaves) {
      if (presentKey.has(key)) continue;
      const r = rows.get(key.split('|')[0]);
      if (!r) continue;
      if (kind === 'SAKIT') r.s++;
      else if (kind === 'IZIN') r.i++;
      else r.c++;
    }
    // Tidak hadir: hari terjadwal yang sudah lewat (hari ini belum dihitung) tanpa absen dan tanpa pengajuan
    for (const s of schedules) {
      const key = `${s.employeeId}|${ymdOf(s.date)}`;
      if (ymdOf(s.date) < today && !presentKey.has(key) && !leaves.has(key) && s.employee.user.isActive) rows.get(s.employeeId)!.a++;
    }

    const sum = (k: keyof Row) => [...rows.values()].reduce((n, r) => n + r[k], 0);
    const active = [...rows.entries()]
      .filter(([, r]) => r.h + r.s + r.i + r.c + r.a > 0)
      .sort(([a], [b]) => names.get(a)!.localeCompare(names.get(b)!, 'id'));
    const lines = [
      `📊 Kehadiran ${monthLabel(today)} (s.d. ${dayLabel(today)}) · ${outlet.name}`,
      schedules.length ? `Jadwal kerja kru: ${schedules.length} hari-orang` : 'Jadwal kru bulan ini belum dibuat',
      `✅ Hadir ${sum('h')} · ⏰ Terlambat ${sum('t')} kali (${sum('tMin')} menit)`,
      `🤒 Sakit ${sum('s')} · 📝 Izin ${sum('i')} · 🏖 Cuti ${sum('c')} · ❌ Tidak hadir ${sum('a')}`,
    ];
    if (active.length) {
      lines.push('', 'Per kru (H · T · S · I · C · A):');
      for (const [id, r] of active) lines.push(`${names.get(id)}  ${r.h} · ${r.t} · ${r.s} · ${r.i} · ${r.c} · ${r.a}`);
    }
    return clip(lines.join('\n'));
  }

  private breaksIn(outletId: string, from: string, to: string) {
    return this.prisma.attendanceBreak.findMany({
      where: { attendance: { outletId, date: { gte: toDateOnly(from), lte: toDateOnly(to) } } },
      select: {
        startBreak: true,
        endBreak: true,
        totalMinutes: true,
        isOverLimit: true,
        overLimitMins: true,
        outsideRoster: true,
        attendance: { select: { employeeId: true, employee: { select: { fullName: true } } } },
      },
      orderBy: { startBreak: 'asc' },
    });
  }

  async breakRecapToday(outlet: Outlet) {
    const ymd = businessDateString();
    const [roster, breaks, attendances] = await Promise.all([
      this.prisma.breakRoster.findMany({
        where: { outletId: outlet.id, date: toDateOnly(ymd) },
        select: { employeeId: true, startAt: true, endAt: true, employee: { select: { fullName: true } } },
      }),
      this.breaksIn(outlet.id, ymd, ymd),
      this.attendancesIn(outlet.id, ymd, ymd),
    ]);
    const names = new Map<string, string>();
    for (const r of roster) names.set(r.employeeId, r.employee.fullName);
    for (const a of attendances) names.set(a.employeeId, a.employee.fullName);
    const slot = new Map(roster.map((r) => [r.employeeId, `${hhmm(r.startAt)}–${hhmm(r.endAt)}`]));
    const byCrew = new Map<string, typeof breaks>();
    for (const b of breaks) byCrew.set(b.attendance.employeeId, [...(byCrew.get(b.attendance.employeeId) ?? []), b]);

    const now = Date.now();
    const lines = [`☕ Rekap istirahat · ${outlet.name} · ${dayLabel(ymd)}`, `Durasi ${outlet.breakLimitMins} menit per kru`];
    const ids = [...names.keys()].sort((a, b) => names.get(a)!.localeCompare(names.get(b)!, 'id'));
    if (!ids.length) lines.push('Belum ada kru yang dijadwalkan istirahat atau absen hari ini.');
    for (const id of ids) {
      const parts = (byCrew.get(id) ?? []).map((b) => {
        const mins = b.totalMinutes ?? Math.round((now - b.startBreak.getTime()) / 60_000);
        const notes = [
          !b.endBreak && 'sedang istirahat',
          b.isOverLimit && `lewat ${b.overLimitMins} mnt`,
          !b.endBreak && mins > outlet.breakLimitMins && `lewat ${mins - outlet.breakLimitMins} mnt`,
          b.outsideRoster && 'di luar sesi',
        ].filter(Boolean);
        return `${hhmm(b.startBreak)}–${b.endBreak ? hhmm(b.endBreak) : '…'} (${mins} mnt${notes.length ? `, ${notes.join(', ')}` : ''})`;
      });
      lines.push(`• ${names.get(id)}${slot.has(id) ? ` [sesi ${slot.get(id)}]` : ''}: ${parts.length ? parts.join('; ') : 'belum istirahat'}`);
    }
    return clip(lines.join('\n'));
  }

  async breakRecapMonth(outlet: Outlet) {
    const today = businessDateString();
    const from = `${today.slice(0, 8)}01`;
    const breaks = await this.breaksIn(outlet.id, from, today);
    type Row = { name: string; n: number; over: number; overMin: number; outside: number };
    const rows = new Map<string, Row>();
    for (const b of breaks) {
      const id = b.attendance.employeeId;
      const r = rows.get(id) ?? { name: b.attendance.employee.fullName, n: 0, over: 0, overMin: 0, outside: 0 };
      r.n++;
      if (b.isOverLimit) {
        r.over++;
        r.overMin += b.overLimitMins;
      }
      if (b.outsideRoster) r.outside++;
      rows.set(id, r);
    }
    const list = [...rows.values()].sort((a, b) => b.overMin - a.overMin || a.name.localeCompare(b.name, 'id'));
    const lines = [
      `☕ Rekap istirahat ${monthLabel(today)} (s.d. ${dayLabel(today)}) · ${outlet.name}`,
      `${breaks.length} kali istirahat · lewat batas ${list.reduce((n, r) => n + r.over, 0)} kali (${list.reduce((n, r) => n + r.overMin, 0)} menit)`,
    ];
    if (list.length) {
      lines.push('', 'Per kru (istirahat · lewat batas · menit lewat · di luar sesi):');
      for (const r of list) lines.push(`${r.name}  ${r.n} · ${r.over} · ${r.overMin} · ${r.outside}`);
    } else {
      lines.push('Belum ada istirahat tercatat bulan ini.');
    }
    return clip(lines.join('\n'));
  }
}
