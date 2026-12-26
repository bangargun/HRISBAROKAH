import { ForbiddenException, HttpException, HttpStatus, Injectable, UnauthorizedException, BadRequestException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { newPin } from '../../common/utils/pin-cipher.util';
import { PrismaService } from '../../prisma/prisma.service';
import { AttemptLimiter } from '../kiosk/attempt-limiter';
import { LoginDto, ChangePasswordDto, ChangeUsernameDto, SetAttendancePinDto } from './auth.dto';

/** Password dari reset login massal (DEFAULT_PASSWORD di web admin): diketahui banyak orang, wajib diganti saat masuk. */
const INITIAL_PASSWORD = '123456';
const TOO_MANY_LOGINS = 'Terlalu banyak percobaan masuk. Tunggu 10 menit, lalu coba lagi.';
const LOGIN_WINDOW_MS = 10 * 60_000;

@Injectable()
export class AuthService {
  private readonly accountLimiter = new AttemptLimiter(10, LOGIN_WINDOW_MS);
  /** Satu cabang memakai satu alamat internet, jadi jatahnya lebih longgar. */
  private readonly networkLimiter = new AttemptLimiter(50, LOGIN_WINDOW_MS);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  async login(loginDto: LoginDto, ip: string) {
    const { username, password, newPassword, fcmToken } = loginDto;
    if (!this.networkLimiter.tryAcquire(ip)) throw new HttpException(TOO_MANY_LOGINS, HttpStatus.TOO_MANY_REQUESTS);

    // Karyawan bisa login menggunakan username atau NIK
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { username: username },
          { email: username },
          { profile: { nik: username } },
          { profile: { employeeNo: username.trim().toUpperCase() } },
        ],
      },
      include: {
        profile: {
          include: {
            outlet: true,
            position: {
              include: { department: true },
            },
          },
        },
      },
    });

    // Per akun (username, email, NIK dan nomor induk satu jatah) dan per jaringan, agar orang luar tidak bisa
    // mengunci akun pemiliknya. Nama yang tidak terdaftar ikut dibatasi supaya tidak bisa dibedakan.
    const accountKey = `${ip}|${user?.id ?? username.trim().toLowerCase().slice(0, 100)}`;
    if (!this.accountLimiter.tryAcquire(accountKey)) {
      this.networkLimiter.release(ip); // ditolak sebelum password diperiksa: jatah jaringan cabang tidak ikut habis
      throw new HttpException(TOO_MANY_LOGINS, HttpStatus.TOO_MANY_REQUESTS);
    }

    // Pesan sama untuk user tidak ada dan password salah, agar username tidak bisa ditebak
    const isPasswordValid = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!user || !isPasswordValid) {
      throw new UnauthorizedException('Username atau password salah');
    }
    this.accountLimiter.reset(accountKey);
    this.networkLimiter.release(ip);

    if (!user.isActive) {
      throw new UnauthorizedException('Akun Anda dinonaktifkan, silakan hubungi HR');
    }

    // Tidak ada sesi yang terbit sebelum password awal diganti
    if (password === INITIAL_PASSWORD) {
      if (!newPassword) {
        throw new ForbiddenException({ message: 'Password awal harus diganti. Buat password baru untuk masuk.', mustChangePassword: true });
      }
      this.assertNotInitial(newPassword);
      await this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await bcrypt.hash(newPassword, 10), passwordChangedAt: new Date() },
      });
    }

    if (fcmToken && fcmToken !== user.fcmToken) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { fcmToken },
      });
    }

    const token = this.signFor(user);

    return {
      message: 'Login berhasil',
      accessToken: token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        profile: user.profile,
      },
    };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: {
          include: {
            outlet: true,
            position: {
              include: { department: true },
            },
          },
        },
      },
    });
    if (!user) return null;
    const { passwordHash, fcmToken, ...safeUser } = user;
    return safeUser;
  }

  /**
   * Ganti password sendiri. Sesi di perangkat lain otomatis keluar; perangkat ini
   * mendapat token baru agar tetap masuk.
   */
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { profile: true } });
    if (!user) {
      throw new BadRequestException('User tidak ditemukan');
    }

    const isMatch = await bcrypt.compare(dto.oldPassword, user.passwordHash);
    if (!isMatch) {
      throw new BadRequestException('Password lama salah');
    }
    if (dto.oldPassword === dto.newPassword) {
      throw new BadRequestException('Password baru harus berbeda dari password lama');
    }
    this.assertNotInitial(dto.newPassword);

    const hashedNew = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: hashedNew, passwordChangedAt: new Date() },
    });

    return { message: 'Password berhasil diperbarui', accessToken: this.signFor(user) };
  }

  /** Kru mengatur PIN absen tablet sendiri; wajib memasukkan password akun. */
  async setAttendancePin(userId: string, dto: SetAttendancePinDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { profile: true } });
    if (!user) {
      throw new BadRequestException('User tidak ditemukan');
    }
    if (!(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new BadRequestException('Password salah');
    }
    if (!user.profile) {
      throw new BadRequestException('Profil karyawan tidak ditemukan');
    }
    await this.prisma.employeeProfile.update({
      where: { id: user.profile.id },
      data: await newPin(dto.pin),
    });
    return { message: 'PIN absen berhasil disimpan' };
  }

  /** Ganti username sendiri; wajib memasukkan password saat ini. */
  async changeUsername(userId: string, dto: ChangeUsernameDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { profile: true } });
    if (!user) {
      throw new BadRequestException('User tidak ditemukan');
    }
    if (!(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new BadRequestException('Password salah');
    }
    if (dto.newUsername === user.username) {
      throw new BadRequestException('Username baru sama dengan yang sekarang');
    }
    const taken = await this.prisma.user.findUnique({ where: { username: dto.newUsername } });
    if (taken) {
      throw new ConflictException(`Username ${dto.newUsername} sudah dipakai`);
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { username: dto.newUsername },
      include: { profile: true },
    });
    return {
      message: 'Username berhasil diperbarui',
      accessToken: this.signFor(updated),
      user: { id: updated.id, username: updated.username, role: updated.role, profile: updated.profile },
    };
  }

  private assertNotInitial(newPassword: string) {
    if (newPassword === INITIAL_PASSWORD) throw new BadRequestException('Password baru tidak boleh sama dengan password awal');
  }

  private signFor(user: { id: string; username: string; role: string; profile?: { outletId: string } | null }) {
    return this.jwtService.sign({
      sub: user.id,
      username: user.username,
      role: user.role,
      outletId: user.profile?.outletId,
    });
  }

  async updateFcmToken(userId: string, fcmToken: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { fcmToken },
    });
    return { message: 'FCM Token berhasil diperbarui' };
  }
}
