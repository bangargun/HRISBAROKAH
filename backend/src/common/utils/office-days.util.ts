import { UserRole } from '@prisma/client';

/**
 * Asisten SPV Pelayanan yang ditempatkan di Kantor mengikuti hari kerja resto: masuk setiap hari
 * (termasuk Minggu dan tanggal merah), libur hanya lewat pengajuan Off yang disetujui.
 */
export const worksRestoDays = (role: UserRole) => role === UserRole.ASST_SPV_SERVICE;
