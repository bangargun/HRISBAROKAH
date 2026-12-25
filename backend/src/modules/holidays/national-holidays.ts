/**
 * Libur nasional resmi per tahun (tanpa cuti bersama; bagi swasta itu pilihan perusahaan):
 * - 2026: SKB 3 Menteri No. 1497/2025, 2/2025, 5/2025 (19 September 2025)
 * - 2027: SKB 3 Menteri No. 1205/2026, 3/2026, 2/2026 (15 September 2026)
 * Idul Fitri dan Idul Adha bisa bergeser lewat sidang isbat; HR mengubahnya di menu Cabang.
 * shortcut: daftar ditulis tangan per tahun, tambahkan tahun berikutnya saat SKB-nya terbit (biasanya September).
 */
export interface NationalHoliday {
  date: string;
  name: string;
  religious: boolean;
}

const R = true; // keagamaan: staf Kantor libur
const rows: [string, string, boolean?][] = [
  ['2026-01-01', 'Tahun Baru 2026 Masehi'],
  ['2026-01-16', 'Isra Mikraj Nabi Muhammad SAW', R],
  ['2026-02-17', 'Tahun Baru Imlek 2577 Kongzili', R],
  ['2026-03-19', 'Hari Suci Nyepi (Tahun Baru Saka 1948)', R],
  ['2026-03-21', 'Idul Fitri 1447 Hijriah', R],
  ['2026-03-22', 'Idul Fitri 1447 Hijriah', R],
  ['2026-04-03', 'Wafat Yesus Kristus', R],
  ['2026-04-05', 'Kebangkitan Yesus Kristus (Paskah)', R],
  ['2026-05-01', 'Hari Buruh Internasional'],
  ['2026-05-14', 'Kenaikan Yesus Kristus', R],
  ['2026-05-27', 'Idul Adha 1447 Hijriah', R],
  ['2026-05-31', 'Hari Raya Waisak 2570 BE', R],
  ['2026-06-01', 'Hari Lahir Pancasila'],
  ['2026-06-16', '1 Muharam Tahun Baru Islam 1448 Hijriah', R],
  ['2026-08-17', 'Proklamasi Kemerdekaan'],
  ['2026-08-25', 'Maulid Nabi Muhammad SAW', R],
  ['2026-12-25', 'Kelahiran Yesus Kristus (Natal)', R],

  ['2027-01-01', 'Tahun Baru 2027 Masehi'],
  ['2027-01-05', 'Isra Mikraj Nabi Muhammad SAW 1448 Hijriah', R],
  ['2027-02-06', 'Tahun Baru Imlek 2578 Kongzili', R],
  ['2027-03-08', 'Hari Suci Nyepi (Tahun Baru Saka 1949)', R],
  ['2027-03-10', 'Idul Fitri 1448 Hijriah', R],
  ['2027-03-11', 'Idul Fitri 1448 Hijriah', R],
  ['2027-03-26', 'Wafat Yesus Kristus', R],
  ['2027-03-28', 'Kebangkitan Yesus Kristus (Paskah)', R],
  ['2027-05-01', 'Hari Buruh Internasional'],
  ['2027-05-06', 'Kenaikan Yesus Kristus', R],
  ['2027-05-17', 'Idul Adha 1448 Hijriah', R],
  ['2027-05-20', 'Hari Raya Waisak 2571 BE', R],
  ['2027-06-01', 'Hari Lahir Pancasila'],
  ['2027-06-06', '1 Muharam Tahun Baru Islam 1449 Hijriah', R],
  ['2027-08-15', 'Maulid Nabi Muhammad SAW', R],
  ['2027-08-17', 'Proklamasi Kemerdekaan'],
  ['2027-12-25', 'Kelahiran Yesus Kristus (Natal)', R],
  ['2027-12-26', 'Isra Mikraj Nabi Muhammad SAW 1449 Hijriah', R],
];

export const NATIONAL_HOLIDAYS: NationalHoliday[] = rows.map(([date, name, religious]) => ({ date, name, religious: !!religious }));
