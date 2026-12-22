import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EmploymentStatus, Prisma, RegistrationStatus, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomInt, randomUUID, timingSafeEqual } from 'crypto';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { join } from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { assertOutletAccess, AuthUser, scopedOutletId } from '../../common/utils/outlet-scope.util';
import { businessDateString, parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { decodePhoto, PRIVATE_STORAGE_ROOT } from '../../common/utils/attendance-photo.util';
import { NotificationsService } from '../notifications/notifications.service';
import { FaceEnrollmentService } from '../face/face-enrollment.service';
import { CreateEmployeeDto } from './employees.dto';
import { EmployeesService, randomPassword } from './employees.service';
import { AcceptRegistrationDto, SubmitRegistrationDto } from './registrations.dto';

const LINK_KEY = 'registration-link-code';
// Banyak kru mengirim dari wifi cabang atau jaringan seluler yang sama (satu IP bersama)
const MAX_PER_IP_PER_HOUR = 20;
const MAX_PENDING = 500;

/** Kolom formulir yang juga ada di profil karyawan, beserta label untuk tampilan selisih. */
const COMPARED = [
  ['fullName', 'Nama'],
  ['birthPlace', 'Tempat lahir'],
  ['birthDate', 'Tanggal lahir'],
  ['gender', 'Jenis kelamin'],
  ['religion', 'Agama'],
  ['maritalStatus', 'Status pernikahan'],
  ['dependents', 'Jumlah tanggungan'],
  ['phone', 'No HP'],
  ['address', 'Alamat KTP'],
  ['domicileAddress', 'Alamat domisili'],
  ['emergencyName', 'Kontak darurat'],
  ['emergencyRelation', 'Hubungan kontak darurat'],
  ['emergencyPhone', 'No HP kontak darurat'],
  ['bankName', 'Nama bank'],
  ['bankAccountNumber', 'Nomor rekening'],
  ['bankAccountHolder', 'Pemilik rekening'],
] as const;

function newCode() {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 24 }, () => chars[randomInt(chars.length)]).join('');
}

const show = (v: unknown) => (v instanceof Date ? businessDateString(v) : v === null || v === undefined || v === '' ? null : String(v));

/**
 * Formulir data karyawan lewat satu link publik. Isian tidak pernah langsung mengubah data
 * karyawan: HR memeriksa lalu menerima (karyawan dibuat / diperbarui) atau menolak.
 */
@Injectable()
export class RegistrationsService {
  private recent = new Map<string, number[]>();

  constructor(
    private prisma: PrismaService,
    private employees: EmployeesService,
    private notifications: NotificationsService,
    private faceEnrollment: FaceEnrollmentService,
  ) {}

  // ---------- Link ----------

  async link() {
    const row = await this.prisma.appState.findUnique({ where: { key: LINK_KEY } });
    if (row) return { code: row.value };
    // Dibuat saat pertama dibuka; upsert agar dua HR yang membuka bersamaan mendapat kode yang sama
    const created = await this.prisma.appState.upsert({ where: { key: LINK_KEY }, create: { key: LINK_KEY, value: newCode() }, update: {} });
    return { code: created.value };
  }

  /** Kode baru: semua link lama langsung tidak berlaku. */
  async rotateLink() {
    const code = newCode();
    await this.prisma.appState.upsert({ where: { key: LINK_KEY }, create: { key: LINK_KEY, value: code }, update: { value: code } });
    return { code };
  }

  private async assertCode(code: string | undefined) {
    const row = await this.prisma.appState.findUnique({ where: { key: LINK_KEY } });
    const given = Buffer.from(code ?? '');
    if (!row || given.length !== Buffer.byteLength(row.value) || !timingSafeEqual(given, Buffer.from(row.value))) {
      throw new NotFoundException('Link tidak berlaku. Minta link terbaru ke HR.');
    }
  }

  // ---------- Halaman publik ----------

  /** Pilihan cabang dan jabatan untuk formulir. Tidak ada data karyawan di sini. */
  async form(code: string | undefined) {
    await this.assertCode(code);
    const [outlets, positions] = await Promise.all([
      this.prisma.outlet.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.position.findMany({
        select: { id: true, title: true, department: { select: { name: true } } },
        orderBy: [{ department: { name: 'asc' } }, { title: 'asc' }],
      }),
    ]);
    return { outlets, positions: positions.map((p) => ({ id: p.id, title: p.title, department: p.department.name })) };
  }

  private takeSlot(ip: string) {
    const now = Date.now();
    const list = (this.recent.get(ip) ?? []).filter((t) => now - t < 3_600_000);
    if (list.length >= MAX_PER_IP_PER_HOUR) {
      throw new HttpException('Terlalu banyak kiriman dari jaringan ini. Coba lagi satu jam lagi.', HttpStatus.TOO_MANY_REQUESTS);
    }
    list.push(now);
    this.recent.set(ip, list);
    if (this.recent.size > 5000) {
      for (const [k, v] of this.recent) if (!v.some((t) => now - t < 3_600_000)) this.recent.delete(k);
    }
  }

  private dateField(value: string, label: string) {
    try {
      return toDateOnly(parseDateParam(value));
    } catch {
      throw new BadRequestException(`${label} tidak valid`);
    }
  }

  /**
   * Simpan isian. Jawaban selalu sama untuk NIK baru maupun terdaftar, agar orang yang tahu
   * NIK orang lain tidak bisa mengetahui apa pun dari halaman ini. Kiriman ulang dari NIK yang
   * masih menunggu menggantikan isian sebelumnya.
   */
  async submit(dto: SubmitRegistrationDto, ip: string | undefined) {
    await this.assertCode(dto.code);
    this.takeSlot(ip ?? 'unknown');

    const today = businessDateString(new Date());
    const birthDate = this.dateField(dto.birthDate, 'Tanggal lahir');
    const youngest = `${Number(today.slice(0, 4)) - 15}${today.slice(4)}`;
    if (dto.birthDate < '1940-01-01' || dto.birthDate > youngest) throw new BadRequestException('Tanggal lahir tidak masuk akal');
    const joinDate = this.dateField(dto.joinDate, 'Tanggal mulai kerja');
    const latestJoin = businessDateString(new Date(Date.now() + 90 * 86_400_000));
    if (dto.joinDate < '2000-01-01' || dto.joinDate > latestJoin) throw new BadRequestException('Tanggal mulai kerja tidak masuk akal');

    const [outlet, position] = await Promise.all([
      this.prisma.outlet.findUnique({ where: { id: dto.outletId }, select: { isActive: true } }),
      this.prisma.position.findUnique({ where: { id: dto.positionId }, select: { id: true } }),
    ]);
    if (!outlet?.isActive) throw new BadRequestException('Pilih cabang');
    if (!position) throw new BadRequestException('Pilih jabatan');

    const photo = decodePhoto(dto.selfie, 'Foto wajah');
    const selfiePath = join('registrations', `${randomUUID()}.${photo.ext}`);
    await mkdir(join(PRIVATE_STORAGE_ROOT, 'registrations'), { recursive: true });
    await writeFile(join(PRIVATE_STORAGE_ROOT, selfiePath), photo.buffer);

    const data = {
      nik: dto.nik,
      fullName: dto.fullName,
      birthPlace: dto.birthPlace,
      birthDate,
      gender: dto.gender,
      religion: dto.religion,
      maritalStatus: dto.maritalStatus,
      dependents: dto.dependents,
      phone: dto.phone,
      email: dto.email ?? null,
      address: dto.address,
      domicileAddress: dto.domicileAddress,
      emergencyName: dto.emergencyName,
      emergencyRelation: dto.emergencyRelation,
      emergencyPhone: dto.emergencyPhone,
      outletId: dto.outletId,
      positionId: dto.positionId,
      joinDate,
      bankName: dto.bankName,
      bankAccountNumber: dto.bankAccountNumber,
      bankAccountHolder: dto.bankAccountHolder,
      selfiePath,
      consentAt: new Date(),
      ip: ip ?? null,
    };

    let result: { id: string; oldSelfie?: string };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const pending = await tx.employeeRegistration.findFirst({ where: { nik: dto.nik, status: RegistrationStatus.PENDING } });
        if (pending) {
          await tx.employeeRegistration.update({ where: { id: pending.id }, data: { ...data, createdAt: new Date() } });
          return { id: pending.id, oldSelfie: pending.selfiePath };
        }
        if ((await tx.employeeRegistration.count({ where: { status: RegistrationStatus.PENDING } })) >= MAX_PENDING) {
          throw new HttpException('Antrean formulir sedang penuh. Hubungi HR.', HttpStatus.SERVICE_UNAVAILABLE);
        }
        return { id: (await tx.employeeRegistration.create({ data })).id };
      });
    } catch (e) {
      await rm(join(PRIVATE_STORAGE_ROOT, selfiePath), { force: true });
      throw e;
    }
    if (result.oldSelfie) await rm(join(PRIVATE_STORAGE_ROOT, result.oldSelfie), { force: true });
    this.notifications.fire(() => this.notifications.registrationCreated(result.id));
    return { ok: true };
  }

  // ---------- Pemeriksaan HR ----------

  async list(actor: AuthUser, status?: RegistrationStatus) {
    const rows = await this.prisma.employeeRegistration.findMany({
      where: { ...(status ? { status } : { status: { not: RegistrationStatus.PENDING } }), outletId: scopedOutletId(actor) },
      select: {
        id: true,
        status: true,
        nik: true,
        fullName: true,
        phone: true,
        createdAt: true,
        reviewedAt: true,
        note: true,
        employeeId: true,
        outlet: { select: { name: true } },
        position: { select: { title: true } },
        reviewedBy: { select: { username: true } },
      },
      orderBy: { createdAt: status === RegistrationStatus.PENDING ? 'asc' : 'desc' },
      take: status === RegistrationStatus.PENDING ? undefined : 100,
    });
    const registered = await this.prisma.employeeProfile.findMany({
      where: { nik: { in: rows.map((r) => r.nik) } },
      select: { nik: true },
    });
    const known = new Set(registered.map((e) => e.nik));
    return rows.map((r) => ({ ...r, registered: known.has(r.nik) }));
  }

  pendingCount(actor: AuthUser) {
    return this.prisma.employeeRegistration.count({ where: { status: RegistrationStatus.PENDING, outletId: scopedOutletId(actor) } }).then((count) => ({ count }));
  }

  /** Formulir hanya terbuka bagi admin yang berwenang atas cabang pilihan kru. */
  private async getOrThrow(actor: AuthUser, id: string) {
    const reg = await this.prisma.employeeRegistration.findUnique({
      where: { id },
      include: {
        outlet: { select: { id: true, name: true } },
        position: { select: { id: true, title: true } },
        reviewedBy: { select: { username: true } },
      },
    });
    if (!reg) throw new NotFoundException('Formulir tidak ditemukan');
    assertOutletAccess(actor, reg.outletId, 'Formulir ini untuk cabang di luar wewenang Anda');
    return reg;
  }

  /** Detail isian; untuk NIK terdaftar disertai data sekarang dan daftar kolom yang berubah. */
  async detail(actor: AuthUser, id: string) {
    const reg = await this.getOrThrow(actor, id);
    const current = await this.prisma.employeeProfile.findUnique({
      where: { nik: reg.nik },
      include: {
        user: { select: { username: true, email: true, role: true, isActive: true } },
        outlet: { select: { id: true, name: true } },
        position: { select: { id: true, title: true } },
      },
    });
    const { selfiePath, ip, ...rest } = reg;
    const changes = current
      ? [
          ...COMPARED.map(([key, label]) => ({ key, label, from: show(current[key]), to: show(reg[key]) })),
          { key: 'email', label: 'Email', from: show(current.user.email), to: show(reg.email) },
        ].filter((c) => c.to !== null && c.from !== c.to)
      : [];
    return {
      ...rest,
      birthDate: businessDateString(reg.birthDate),
      joinDate: businessDateString(reg.joinDate),
      hasSelfie: !!selfiePath,
      current: current
        ? {
            id: current.id,
            fullName: current.fullName,
            username: current.user.username,
            role: current.user.role,
            isActive: current.user.isActive,
            outlet: current.outlet,
            position: current.position,
            status: current.status,
            joinDate: businessDateString(current.joinDate),
          }
        : null,
      changes,
    };
  }

  async selfie(actor: AuthUser, id: string) {
    const reg = await this.getOrThrow(actor, id);
    return readImage(reg.selfiePath, 'Foto formulir sudah dihapus');
  }

  /**
   * Terima: NIK baru → karyawan + akun Kru (username = NIK, password acak ditampilkan sekali);
   * NIK terdaftar → data pribadi, kontak darurat dan rekening diperbarui. Cabang, jabatan, status
   * dan tanggal masuk karyawan terdaftar hanya berubah bila HR mengisinya di layar ini.
   */
  async accept(actor: AuthUser, id: string, dto: AcceptRegistrationDto) {
    const reg = await this.getOrThrow(actor, id);
    if (reg.status !== RegistrationStatus.PENDING) throw new ConflictException('Formulir ini sudah diproses');
    const existing = await this.prisma.employeeProfile.findUnique({
      where: { nik: reg.nik },
      include: { user: { select: { id: true, role: true, email: true } } },
    });
    await this.employees.assertOutletAndPosition(dto.outletId, dto.positionId);
    const joinDate = dto.joinDate ? this.dateField(dto.joinDate, 'Tanggal masuk') : undefined;

    // Email yang sudah dipakai akun lain dilewati (tidak menggagalkan penerimaan)
    let email: string | null = reg.email;
    if (email) {
      const owner = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (owner && owner.id !== existing?.user.id) email = null;
    }
    const emailSkipped = !!reg.email && !email;

    const personal = {
      fullName: reg.fullName,
      phone: reg.phone,
      birthDate: reg.birthDate,
      gender: reg.gender,
      address: reg.address,
      birthPlace: reg.birthPlace,
      religion: reg.religion,
      maritalStatus: reg.maritalStatus,
      dependents: reg.dependents,
      domicileAddress: reg.domicileAddress,
      emergencyName: reg.emergencyName,
      emergencyRelation: reg.emergencyRelation,
      emergencyPhone: reg.emergencyPhone,
      bankName: reg.bankName,
      bankAccountNumber: reg.bankAccountNumber,
      bankAccountHolder: reg.bankAccountHolder,
    };

    const claim = (tx: Prisma.TransactionClient) =>
      tx.employeeRegistration
        .updateMany({
          where: { id, status: RegistrationStatus.PENDING },
          data: { status: RegistrationStatus.ACCEPTED, reviewedById: actor.id, reviewedAt: new Date() },
        })
        .then((r) => {
          if (!r.count) throw new ConflictException('Formulir ini sudah diproses');
        });

    if (existing) {
      this.employees.assertCanManageAdmin(actor, existing.user.role);
      const outletId = dto.outletId && dto.outletId !== existing.outletId ? dto.outletId : undefined;
      await this.prisma.$transaction(async (tx) => {
        await claim(tx);
        await this.employees.writeUpdate(
          tx,
          existing,
          { ...personal, photoPath: reg.selfiePath, outletId, positionId: dto.positionId, status: dto.status, joinDate },
          { email: email && email !== existing.user.email ? email : undefined },
        );
        await tx.employeeRegistration.update({ where: { id }, data: { employeeId: existing.id } });
      });
      return { created: false, employeeId: existing.id, fullName: reg.fullName, username: null, generatedPassword: null, emailSkipped };
    }

    const username = reg.nik.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { username }, select: { id: true } })) {
      throw new ConflictException(`Username ${username} sudah dipakai akun lain`);
    }
    await this.employees.assertOutletAndPosition(dto.outletId ? undefined : reg.outletId, undefined);
    const password = randomPassword();
    const passwordHash = await bcrypt.hash(password, 10);
    const createDto = {
      ...personal,
      birthDate: undefined,
      nik: reg.nik,
      username,
      password,
      email,
      role: UserRole.EMPLOYEE,
      outletId: dto.outletId ?? reg.outletId,
      positionId: dto.positionId ?? reg.positionId,
      status: dto.status ?? EmploymentStatus.PROBATION,
      joinDate: '',
    } as CreateEmployeeDto;
    const employee = await this.prisma.$transaction(async (tx) => {
      await claim(tx);
      const created = await this.employees.insertEmployee(tx, createDto, passwordHash, joinDate ?? reg.joinDate, reg.birthDate, reg.selfiePath);
      await tx.employeeRegistration.update({ where: { id }, data: { employeeId: created.id } });
      return created;
    });
    return { created: true, employeeId: employee.id, fullName: reg.fullName, username, generatedPassword: password, emailSkipped };
  }

  async reject(actor: AuthUser, id: string, note: string) {
    await this.getOrThrow(actor, id);
    const claimed = await this.prisma.employeeRegistration.updateMany({
      where: { id, status: RegistrationStatus.PENDING },
      data: { status: RegistrationStatus.REJECTED, note, reviewedById: actor.id, reviewedAt: new Date() },
    });
    if (!claimed.count) throw new ConflictException('Formulir ini sudah diproses');
    return { ok: true };
  }

  private async photoOwner(actor: AuthUser, employeeId: string) {
    const p = await this.prisma.employeeProfile.findUnique({ where: { id: employeeId }, select: { id: true, outletId: true, photoPath: true } });
    if (!p) throw new NotFoundException('Karyawan tidak ditemukan');
    assertOutletAccess(actor, p.outletId, 'Karyawan ini di luar cabang wewenang Anda');
    return p;
  }

  /** Foto profil karyawan (selfie formulir atau kiriman kru); bila belum ada, foto wajah terdaftar untuk absen. */
  async employeePhoto(actor: AuthUser, employeeId: string) {
    const p = await this.photoOwner(actor, employeeId);
    const path =
      p.photoPath ??
      (await this.prisma.faceEnrollment.findFirst({ where: { employeeId }, orderBy: { createdAt: 'desc' }, select: { photoPath: true } }))?.photoPath;
    if (!path) throw new NotFoundException('Karyawan ini belum punya foto');
    return readImage(path, 'Karyawan ini belum punya foto');
  }

  /** HR menghapus foto yang tidak sesuai; kru diminta mengirim foto baru dari aplikasi HP. */
  async removeEmployeePhoto(actor: AuthUser, employeeId: string, note: string) {
    const p = await this.photoOwner(actor, employeeId);
    await this.prisma.employeeProfile.update({
      where: { id: p.id },
      data: { photoPath: null, photoRequestedAt: new Date(), photoRequestNote: note },
    });
    if (p.photoPath) await rm(join(PRIVATE_STORAGE_ROOT, p.photoPath), { force: true });
    return { ok: true };
  }

  /** Kru mengirim foto profil baru setelah diminta HR; foto wajib berisi satu wajah. */
  async submitMyPhoto(userId: string, photoBase64: string) {
    const p = await this.prisma.employeeProfile.findUnique({ where: { userId }, select: { id: true, photoPath: true, photoRequestedAt: true } });
    if (!p) throw new NotFoundException('Akun ini tidak terhubung ke data karyawan');
    if (!p.photoRequestedAt) throw new ConflictException('HR tidak sedang meminta foto baru');
    const photo = decodePhoto(photoBase64, 'Foto wajah');
    const problem = await this.faceEnrollment.faceProblem(photo.buffer);
    if (problem) throw new BadRequestException(`Foto ditolak: ${problem}`);
    const photoPath = join('profiles', `${randomUUID()}.${photo.ext}`);
    await mkdir(join(PRIVATE_STORAGE_ROOT, 'profiles'), { recursive: true });
    await writeFile(join(PRIVATE_STORAGE_ROOT, photoPath), photo.buffer);
    await this.prisma.employeeProfile.update({
      where: { id: p.id },
      data: { photoPath, photoRequestedAt: null, photoRequestNote: null },
    });
    if (p.photoPath) await rm(join(PRIVATE_STORAGE_ROOT, p.photoPath), { force: true });
    return { ok: true };
  }
}

/** Baca foto privat; file yang sudah dihapus menjadi 404, bukan 500. */
async function readImage(path: string, missing: string) {
  try {
    return { data: await readFile(join(PRIVATE_STORAGE_ROOT, path)), mime: path.endsWith('.png') ? 'image/png' : 'image/jpeg' };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new NotFoundException(missing);
    throw e;
  }
}
