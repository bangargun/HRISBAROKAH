import { Body, Controller, Get, HttpCode, Ip, Logger, Post, Query, UseGuards } from '@nestjs/common';
import { OutletRecapService } from './outlet-recap.service';
import { CurrentDevice, DeviceAuthGuard, DeviceContext, SupervisorAllowed } from './device-auth.guard';
import { DevicesService } from './devices.service';
import { BootstrapService } from './bootstrap.service';
import { KioskClientErrorDto, IdentifyDto, KioskEventsDto, KioskBreakSwapDto, KioskBreakTimesDto, KioskSkipBreakDto, KioskFaceEnrollDto, KioskPinCheckDto, KioskProofDto, KioskRecapDto, KioskRequestDto, PairDeviceDto } from './kiosk.dto';
import { KioskRequestsService } from './requests.service';
import { EventsService } from './events.service';

/** Rute tablet: tanpa JWT, memakai kode pairing / token perangkat. */
@Controller('kiosk')
export class KioskController {
  constructor(
    private devices: DevicesService,
    private bootstrapService: BootstrapService,
    private eventsService: EventsService,
    private requestsService: KioskRequestsService,
    private outletRecaps: OutletRecapService,
  ) {}

  @Post('pair')
  pair(@Body() dto: PairDeviceDto, @Ip() ip: string) {
    // `trust proxy` (main.ts) membuat req.ip jadi alamat klien asli di belakang Nginx
    return this.devices.pair(dto.code, ip);
  }

  /**
   * `pending` = jumlah absen yang belum terkirim di tablet (dilaporkan tablet). Disimpan pada
   * perangkat agar admin tahu apa yang hilang bila tablet dicabut. Nilai tidak sah diabaikan.
   */
  @UseGuards(DeviceAuthGuard)
  @SupervisorAllowed()
  @Get('bootstrap')
  async bootstrap(@CurrentDevice() device: DeviceContext, @Query('pending') pending?: string) {
    if (!device.supervisor && pending !== undefined && /^\d{1,6}$/.test(pending)) {
      await this.devices.reportPending(device.deviceId, Number(pending));
    }
    return this.bootstrapService.build(device.outletId);
  }

  /** Jam server, ringan: tablet mengukur selisih jamnya tepat sebelum mengirim batch event. */
  /** Halaman tablet crash: catat pesannya agar penyebabnya bisa dilacak dari log server. */
  @UseGuards(DeviceAuthGuard)
  @SupervisorAllowed()
  @Post('client-error')
  @HttpCode(204)
  clientError(@CurrentDevice() device: DeviceContext, @Body() dto: KioskClientErrorDto) {
    new Logger('KioskClientError').warn(
      `device=${device.deviceId} outlet=${device.outletId} ua=${dto.userAgent ?? '-'} :: ${dto.message}\n${dto.stack ?? ''}`,
    );
  }

  @UseGuards(DeviceAuthGuard)
  @SupervisorAllowed()
  @Get('time')
  time() {
    return { serverTime: new Date().toISOString() };
  }

  /** Batas body rute ini diatur di main.ts (KIOSK_EVENTS_BODY_LIMIT). */
  @UseGuards(DeviceAuthGuard)
  @Post('events')
  events(@CurrentDevice() device: DeviceContext, @Body() dto: KioskEventsDto) {
    return this.eventsService.ingest(device, dto);
  }

  @UseGuards(DeviceAuthGuard)
  @Post('identify')
  async identify(@CurrentDevice() device: DeviceContext, @Body() dto: IdentifyDto) {
    const match = await this.eventsService.identify(device, dto.photoBase64);
    // Kru tak terduga (di luar roster tablet): sertakan absen hari ini / yang masih terbuka di
    // cabang mana pun, agar tablet menawarkan Istirahat / Pulang, bukan Masuk
    const today = await this.bootstrapService.todayRows(device.outletId, [match.employeeId], { includeOutlet: false });
    return { ...match, today };
  }

  /** Rekapan cabang di tablet: kehadiran, istirahat, off & cuti (tanpa angka gaji). */
  @UseGuards(DeviceAuthGuard)
  @SupervisorAllowed()
  @Get('outlet-recap')
  outletRecap(@CurrentDevice() device: DeviceContext) {
    return this.outletRecaps.forOutlet(device.outletId);
  }

  /** Tukar giliran istirahat hari ini: kru dan rekan dipastikan di tablet ini. */
  @UseGuards(DeviceAuthGuard)
  @Post('break-swap')
  breakSwap(@CurrentDevice() device: DeviceContext, @Body() dto: KioskBreakSwapDto) {
    return this.requestsService.breakSwap(device, dto);
  }

  /** Jam istirahat kru hari ini diatur dari tablet cabang. */
  @UseGuards(DeviceAuthGuard)
  @SupervisorAllowed()
  @Post('break-times')
  @HttpCode(200)
  breakTimes(@CurrentDevice() device: DeviceContext, @Body() dto: KioskBreakTimesDto) {
    return this.requestsService.breakTimes(device, dto);
  }

  /** Lembur tanpa istirahat hari ini: perintah, batal, tanda sudah dibayar kasir. */
  @UseGuards(DeviceAuthGuard)
  @SupervisorAllowed()
  @Post('skip-break')
  @HttpCode(200)
  skipBreak(@CurrentDevice() device: DeviceContext, @Body() dto: KioskSkipBreakDto) {
    return this.requestsService.skipBreak(device, dto);
  }

  /** Tombol Shalat: mulai izin, atau tandai sudah kembali (butuh internet). */
  @UseGuards(DeviceAuthGuard)
  @Post('prayer')
  @HttpCode(200)
  prayer(@CurrentDevice() device: DeviceContext, @Body() dto: KioskProofDto) {
    return this.requestsService.prayer(device, dto);
  }

  /** Rekap pribadi: potongan dan denda kehadiran periode berjalan (wajah / PIN dipastikan ulang). */
  @UseGuards(DeviceAuthGuard)
  @Post('recap')
  recap(@CurrentDevice() device: DeviceContext, @Body() dto: KioskRecapDto) {
    return this.requestsService.recap(device, dto);
  }

  /** PIN absen diperiksa saat itu juga agar PIN salah tidak tampak "tercatat" lalu hilang saat sinkron. */
  @UseGuards(DeviceAuthGuard)
  @Post('pin-check')
  @HttpCode(200)
  async pinCheck(@CurrentDevice() device: DeviceContext, @Body() dto: KioskPinCheckDto) {
    const result = await this.requestsService.pinCheck(device, dto);
    // Sama dengan identify: kru yang sudah masuk di cabang lain langsung ditawari Istirahat / Pulang
    const today = await this.bootstrapService.todayRows(device.outletId, [dto.employeeId], { includeOutlet: false });
    return { ...result, today };
  }

  /** Kru mendaftarkan wajahnya sendiri (PIN absen sebagai bukti; hanya bila belum punya wajah). */
  @UseGuards(DeviceAuthGuard)
  @Post('face-enroll')
  enrollFace(@CurrentDevice() device: DeviceContext, @Body() dto: KioskFaceEnrollDto) {
    return this.requestsService.enrollFace(device, dto);
  }

  /** Pengajuan cuti / izin / sakit dari tablet (butuh internet; tidak diantrekan seperti absen). */
  @UseGuards(DeviceAuthGuard)
  @Post('requests')
  createRequest(@CurrentDevice() device: DeviceContext, @Body() dto: KioskRequestDto) {
    return this.requestsService.create(device, dto);
  }
}
