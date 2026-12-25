/** Pasal kontrak kerja, disusun dari data karyawan dan aturan gaji cabangnya. HR boleh mengubah hasilnya sebelum terbit. */

export interface PayRules {
  basicSalaryProbation: number;
  basicSalaryRegular: number;
  probationMonths: number;
  mealAllowancePerDay: number;
  familyAllowance: number;
  attendanceAllowancePerDay: number;
  offQuota: number;
  overtimePerDay: number;
  overtimeMaxPerPeriod: number;
  tenureAllowanceMonth7: number;
}

export interface ContractInput {
  permanent: boolean;
  position: string;
  outlet: string;
  outletAddress: string;
  start: string;
  /** Kontrak waktu tertentu */
  end: string;
  reason: string;
  /** Kontrak karyawan tetap: 0 = tanpa masa percobaan */
  probationMonths: number;
  /** Gaji pokok khusus; 0 = mengikuti aturan gaji cabang */
  salary: number;
  /** Staf kantor tidak memakai tunjangan aturan gaji outlet */
  office: boolean;
  paydayDay: number;
  pay: PayRules;
}

const WORDS = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh'];
const num = (n: number) => (WORDS[n] ? `${n} (${WORDS[n]})` : String(n));
const rp = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;
export const longDate = (ymd: string) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(ymd.slice(0, 10)));

/** Hari terakhir masa n bulan sejak `start`: 4 Jan + 3 bulan = 3 Apr; 30 Nov + 3 bulan = 27 Feb. */
export function periodEnd(start: string, months: number) {
  const [y, m, d] = start.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last) - 1)).toISOString().slice(0, 10);
}

export function contractBody(c: ContractInput) {
  const { pay } = c;
  const P1 = 'PIHAK PERTAMA';
  const P2 = 'PIHAK KEDUA';
  const wage = c.salary
    ? `Gaji pokok ${rp(c.salary)} per bulan.`
    : pay.probationMonths > 0 && pay.basicSalaryProbation !== pay.basicSalaryRegular
      ? `Gaji pokok ${rp(pay.basicSalaryProbation)} per bulan selama masa kerja kurang dari ${num(pay.probationMonths)} bulan, dan ${rp(pay.basicSalaryRegular)} per bulan sesudahnya.`
      : `Gaji pokok ${rp(pay.basicSalaryRegular)} per bulan.`;
  const allowances = [
    pay.mealAllowancePerDay > 0 && `uang makan ${rp(pay.mealAllowancePerDay)} per hari masuk tepat waktu`,
    pay.familyAllowance > 0 && `tunjangan keluarga ${rp(pay.familyAllowance)} per bulan bagi yang menikah, mulai gajian kedua`,
    pay.tenureAllowanceMonth7 > 0 && `tunjangan masa kerja mulai bulan ketujuh, sebesar ${rp(pay.tenureAllowanceMonth7)} per bulan dan naik menurut aturan gaji`,
    pay.attendanceAllowancePerDay > 0 && `tunjangan hadir penuh ${rp(pay.attendanceAllowancePerDay)} per jatah libur yang tidak diambil`,
  ].filter(Boolean);

  const articles: [string, (string | false)[]][] = [
    ['Jabatan dan Tempat Kerja', [
      `${P2} bekerja sebagai ${c.position} di unit usaha ${c.outlet}, ${c.outletAddress}.`,
      `${P1} dapat memindahkan ${P2} ke unit usaha lain dengan pemberitahuan tertulis. Masa kerja tetap dihitung sejak tanggal masuk pertama.`,
    ]],
    c.permanent
      ? ['Mulai Kerja dan Masa Percobaan', [
          `Perjanjian ini berlaku mulai ${longDate(c.start)} untuk waktu yang tidak ditentukan.`,
          c.probationMonths > 0 && `${P2} menjalani masa percobaan ${num(c.probationMonths)} bulan, sampai dengan ${longDate(periodEnd(c.start, c.probationMonths))}. Masa percobaan dihitung sebagai masa kerja.`,
          c.probationMonths > 0 && `${P2} yang memenuhi syarat dan menyelesaikan masa percobaan diangkat menjadi karyawan tetap.`,
        ]]
      : ['Jangka Waktu', [
          `Perjanjian ini berlaku mulai ${longDate(c.start)} sampai dengan ${longDate(c.end)}.`,
          `Perjanjian dibuat untuk waktu tertentu karena pekerjaan ini bersifat: ${c.reason}.`,
          `Perjanjian dapat diperpanjang paling banyak 2 (dua) kali, masing-masing paling lama 1 (satu) tahun. ${P1} memberi tahu rencana perpanjangan secara tertulis paling lambat 7 (tujuh) hari sebelum perjanjian berakhir.`,
          'Perjanjian ini tidak memakai masa percobaan.',
        ]],
    ['Upah dan Tunjangan', [
      wage,
      !c.office && allowances.length > 0 && `Tunjangan menurut aturan gaji unit usaha: ${allowances.join('; ')}.`,
      !c.office && pay.overtimePerDay > 0 && `Uang lembur disepakati ${rp(pay.overtimePerDay)} per hari masuk, paling banyak ${rp(pay.overtimeMaxPerPeriod)} per periode gaji.`,
      `Upah dibayar setiap tanggal ${c.paydayDay} melalui transfer ke rekening ${P2}, disertai slip gaji yang memuat rinciannya.`,
      'Tunjangan Hari Raya diberikan sesuai peraturan perundang-undangan.',
    ]],
    ['Kesepakatan Usaha Mikro dan Kecil', [
      `${P1} menjalankan usaha mikro dan kecil. Upah dalam perjanjian ini ditetapkan berdasarkan kesepakatan ${P1} dan ${P2}, sesuai Pasal 144 Undang-Undang Nomor 27 Tahun 2026.`,
      `Upah yang disepakati paling sedikit 50% (lima puluh persen) dari upah minimum yang berlaku.`,
      `${P2} telah menerima penjelasan tentang upah, jam kerja, libur, cuti, dan tata tertib, lalu menyetujuinya dengan sadar dan tanpa paksaan.`,
      `Besaran uang pesangon, uang penghargaan masa kerja, uang penggantian hak, dan uang pisah ditentukan berdasarkan kesepakatan kedua pihak, sesuai Pasal 250 undang-undang tersebut.`,
      'Hal yang tidak dapat diatur lain melalui kesepakatan mengikuti peraturan perundang-undangan.',
    ]],
    ['Waktu Kerja, Istirahat, Libur dan Cuti', [
      'Jam kerja dan jam istirahat mengikuti jadwal unit usaha.',
      !c.office && `Libur reguler disepakati ${num(pay.offQuota)} hari setiap periode gaji, diatur dalam jadwal unit usaha.`,
      'Cuti tahunan, cuti khusus, serta upah saat sakit atau berhalangan mengikuti Peraturan Perusahaan dan peraturan perundang-undangan.',
    ]],
    ['Kewajiban Perusahaan', [
      `Membayar upah tepat waktu dan mendaftarkan ${P2} dalam program jaminan sosial sesuai peraturan.`,
      'Menyediakan tempat kerja, alat, dan perlengkapan kerja yang aman.',
      `Tidak meminta atau menahan ijazah dan dokumen pribadi asli ${P2} sebagai jaminan.`,
    ]],
    ['Kewajiban Karyawan', [
      'Bekerja sesuai jabatan, jadwal, dan SOP yang berlaku.',
      'Mencatat kehadiran dan istirahat sendiri melalui tablet atau aplikasi absen.',
      'Menjaga kebersihan diri, makanan, alat, dan tempat kerja.',
      `Menjaga kerahasiaan resep, bumbu, takaran, dan cara memasak milik ${P1}, selama bekerja maupun sesudahnya.`,
    ]],
    ['Tata Tertib dan Sanksi', [
      `Pelanggaran dikenai pembinaan, surat teguran, surat peringatan, atau denda sesuai Peraturan Perusahaan yang telah dijelaskan kepada ${P2}.`,
      'Satu pelanggaran hanya dikenai satu jenis sanksi.',
      'Kasbon yang disetujui dipotong dari gaji sesuai jadwal cicilan yang disepakati tertulis.',
    ]],
    ['Berakhirnya Perjanjian', [
      c.permanent
        ? `${P2} yang mengundurkan diri memberi tahu secara tertulis paling lambat 30 (tiga puluh) hari sebelumnya dan tetap bekerja sampai tanggal pengunduran diri.`
        : 'Perjanjian berakhir pada tanggal dalam Pasal 2, atau karena sebab lain yang diatur undang-undang.',
      !c.permanent && `Saat perjanjian berakhir, ${P1} membayar uang kompensasi sesuai masa kerja ${P2}, menurut kesepakatan kedua pihak dan peraturan perundang-undangan.`,
      !c.permanent && 'Pihak yang mengakhiri perjanjian sebelum waktunya membayar ganti rugi sesuai Pasal 90 Undang-Undang Nomor 27 Tahun 2026.',
      'Upah dan hak lain yang belum diselesaikan saat perjanjian berakhir diselesaikan sesuai peraturan perundang-undangan.',
      `${P2} mengembalikan seragam, kunci, dan barang milik ${P1}, serta melunasi sisa kasbon.`,
    ]],
    ['Penyelesaian Perselisihan dan Penutup', [
      'Perselisihan diselesaikan dengan musyawarah lebih dahulu, kemudian melalui prosedur penyelesaian perselisihan hubungan industrial.',
      'Perubahan isi perjanjian hanya berlaku dengan persetujuan tertulis kedua pihak.',
      'Perjanjian dibuat 2 (dua) rangkap dengan kekuatan hukum yang sama, masing-masing pihak menyimpan satu.',
    ]],
  ];
  return articles
    .map(([title, items], i) => `Pasal ${i + 1}\n${title}\n${items.filter(Boolean).map((t, n) => `${n + 1}. ${t}`).join('\n')}`)
    .join('\n\n');
}
