import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { parseDateParam, toDateOnly } from '../../common/utils/business-date.util';
import { CreateHolidayDto, UpdateHolidayDto } from './holidays.dto';
import { NATIONAL_HOLIDAYS } from './national-holidays';

@Injectable()
export class HolidaysService implements OnModuleInit {
  private readonly logger = new Logger(HolidaysService.name);

  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    try {
      await this.fillOfficial();
    } catch (err) {
      this.logger.warn(`Libur nasional resmi gagal diisi: ${(err as Error).message}`);
    }
  }

  /**
   * Isi libur nasional resmi, sekali per tahun kalender: tanggal yang sudah dicatat HR tidak diubah,
   * dan yang kemudian dihapus HR tidak muncul lagi saat server dinyalakan ulang.
   */
  async fillOfficial() {
    for (const year of new Set(NATIONAL_HOLIDAYS.map((h) => h.date.slice(0, 4)))) {
      await this.prisma.$transaction(async (tx) => {
        const first = await tx.appState.createMany({ data: [{ key: `national-holidays:${year}`, value: 'filled' }], skipDuplicates: true });
        if (!first.count) return;
        const data = NATIONAL_HOLIDAYS.filter((h) => h.date.startsWith(year)).map((h) => ({ ...h, date: toDateOnly(h.date) }));
        const { count } = await tx.publicHoliday.createMany({ data, skipDuplicates: true });
        this.logger.log(`Libur nasional ${year}: ${count} tanggal ditambahkan`);
      });
    }
  }

  async findYear(year: number) {
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new BadRequestException('Tahun tidak valid');
    }
    const rows = await this.prisma.publicHoliday.findMany({
      where: { date: { gte: toDateOnly(`${year}-01-01`), lte: toDateOnly(`${year}-12-31`) } },
      orderBy: { date: 'asc' },
    });
    return rows.map((r) => ({ id: r.id, date: r.date.toISOString().slice(0, 10), name: r.name, religious: r.religious }));
  }

  async create(dto: CreateHolidayDto) {
    parseDateParam(dto.date);
    const date = toDateOnly(dto.date);
    if (await this.prisma.publicHoliday.findUnique({ where: { date } })) {
      throw new ConflictException(`Tanggal ${dto.date} sudah tercatat sebagai libur nasional`);
    }
    const row = await this.prisma.publicHoliday.create({ data: { date, name: dto.name, religious: dto.religious ?? false } });
    return { id: row.id, date: dto.date, name: row.name, religious: row.religious };
  }

  /** Tandai/lepas tanggal merah keagamaan (staf Kantor libur). */
  async update(id: string, dto: UpdateHolidayDto) {
    const row = await this.prisma.publicHoliday.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Libur nasional tidak ditemukan');
    const updated = await this.prisma.publicHoliday.update({ where: { id }, data: { religious: dto.religious } });
    return { id, date: updated.date.toISOString().slice(0, 10), name: updated.name, religious: updated.religious };
  }

  async remove(id: string) {
    const row = await this.prisma.publicHoliday.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Libur nasional tidak ditemukan');
    await this.prisma.publicHoliday.delete({ where: { id } });
    return { message: `${row.name} dihapus dari daftar libur nasional` };
  }
}
