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
  cashOvertimePerHour: number;
  cashOvertimeHours: number;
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
  /** Tanggal masuk pertama: dasar masa kerja dan masa percobaan */
  joinDate: string;
  /** Kontrak karyawan tetap: 0 = tanpa masa percobaan; dihitung sejak tanggal masuk */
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

/** Bulan penuh bekerja sejak `join` sampai `on`. */
export function monthsWorked(join: string, on: string) {
  let n = 0;
  while (periodEnd(join, n + 1) < on) n++;
  return n;
}
export const tenureText = (months: number) =>
  months < 1 ? 'Kurang dari 1 bulan' : [months >= 12 && `${Math.floor(months / 12)} tahun`, months % 12 && `${months % 12} bulan`].filter(Boolean).join(' ');

/** Pecahan pasal, sama dengan splitArticles di server. */
const blocks = (body: string) => body.split(/^(?=Pasal \d+[ \t]*$)/m).map((b) => b.trim()).filter((b) => /^Pasal \d+/.test(b));
const withoutNumber = (block: string) => block.replace(/^Pasal \d+[ \t]*\n/, '').trim();

/** "Singkatnya" per pasal untuk kru. Pasal yang diubah sendiri oleh HR tidak diberi ringkasan agar tidak bertentangan. */
export function articleSummaries(body: string, c: ContractInput) {
  const known = new Map(contractArticles(c).map((a) => [withoutNumber(a.text), a.summary]));
  return blocks(body).map((b) => known.get(withoutNumber(b)) ?? '');
}

export const contractBody = (c: ContractInput) => contractArticles(c).map((a) => a.text).join('\n\n');

function contractArticles(c: ContractInput) {
  const { pay } = c;
  const P1 = 'PIHAK PERTAMA';
  const P2 = 'PIHAK KEDUA';
  const worked = monthsWorked(c.joinDate, c.start);
  // Sudah lewat gaji percobaan saat kontrak mulai: cukup gaji pokok biasa yang ditulis
  const staged = pay.probationMonths > worked && pay.basicSalaryProbation !== pay.basicSalaryRegular;
  const salaryNow = c.salary || (staged ? pay.basicSalaryProbation : pay.basicSalaryRegular);
  const tenure = `Masa kerja ${P2} dihitung sejak tanggal masuk, ${longDate(c.joinDate)}${worked > 0 ? `, yaitu ${tenureText(worked)} saat perjanjian ini berlaku` : ''}.`;
  const trial = c.probationMonths > 0 && periodEnd(c.joinDate, c.probationMonths);
  const wage = c.salary
    ? `Gaji pokok ${rp(c.salary)} per bulan.`
    : staged
      ? `Gaji pokok ${rp(pay.basicSalaryProbation)} per bulan selama masa kerja kurang dari ${num(pay.probationMonths)} bulan, dan ${rp(pay.basicSalaryRegular)} per bulan sesudahnya.`
      : `Gaji pokok ${rp(pay.basicSalaryRegular)} per bulan.`;
  const allowances = [
    pay.mealAllowancePerDay > 0 && `uang makan ${rp(pay.mealAllowancePerDay)} per hari masuk tepat waktu`,
    pay.familyAllowance > 0 && `tunjangan keluarga ${rp(pay.familyAllowance)} per bulan bagi yang menikah, mulai gajian kedua`,
    pay.tenureAllowanceMonth7 > 0 && `tunjangan masa kerja mulai bulan ketujuh, sebesar ${rp(pay.tenureAllowanceMonth7)} per bulan dan naik menurut aturan gaji`,
    pay.attendanceAllowancePerDay > 0 && `tunjangan hadir penuh ${rp(pay.attendanceAllowancePerDay)} per jatah libur yang tidak diambil`,
  ].filter(Boolean);

  const articles: [string, (string | false)[], string][] = [
    ['Jabatan dan Tempat Kerja', [
      `${P2} bekerja sebagai ${c.position} di unit usaha ${c.outlet}, ${c.outletAddress}.`,
      `${P1} dapat memindahkan ${P2} ke unit usaha lain dengan pemberitahuan tertulis. Masa kerja tetap dihitung sejak tanggal masuk pertama.`,
    ], `Anda bekerja sebagai ${c.position} di ${c.outlet}. Perusahaan boleh memindahkan Anda ke outlet lain, dan masa kerja Anda tetap dihitung.`],
    c.permanent
      ? ['Mulai Kerja dan Masa Percobaan', [
          `Perjanjian ini berlaku mulai ${longDate(c.start)} untuk waktu yang tidak ditentukan.`,
          tenure,
          trial && `${P2} menjalani masa percobaan ${num(c.probationMonths)} bulan sejak tanggal masuk, sampai dengan ${longDate(trial)}. Masa percobaan dihitung sebagai masa kerja.`,
          c.probationMonths > 0 && `${P2} yang memenuhi syarat dan menyelesaikan masa percobaan diangkat menjadi karyawan tetap.`,
        ], trial ? `Anda karyawan tetap, dengan masa percobaan sampai ${longDate(trial)}.` : `Anda karyawan tetap tanpa masa percobaan. Masa kerja dihitung sejak ${longDate(c.joinDate)}.`]
      : ['Jangka Waktu', [
          `Perjanjian ini berlaku mulai ${longDate(c.start)} sampai dengan ${longDate(c.end)}.`,
          tenure,
          `Perjanjian dibuat untuk waktu tertentu karena pekerjaan ini bersifat: ${c.reason}.`,
          `Perjanjian dapat diperpanjang paling banyak 2 (dua) kali, masing-masing paling lama 1 (satu) tahun. ${P1} memberi tahu rencana perpanjangan secara tertulis paling lambat 7 (tujuh) hari sebelum perjanjian berakhir.`,
          'Perjanjian ini tidak memakai masa percobaan.',
        ], `Kontrak ini berlaku dari ${longDate(c.start)} sampai ${longDate(c.end)}, tanpa masa percobaan.`],
    ['Upah dan Tunjangan', [
      wage,
      !c.office && allowances.length > 0 && `Tunjangan menurut aturan gaji unit usaha: ${allowances.join('; ')}.`,
      !c.office && pay.overtimePerDay > 0 && `Uang lembur disepakati ${rp(pay.overtimePerDay)} per hari masuk, paling banyak ${rp(pay.overtimeMaxPerPeriod)} per periode gaji.`,
      !c.office && pay.cashOvertimePerHour > 0 && `Uang lembur pada akhir pekan dan libur nasional disepakati ${rp(pay.cashOvertimePerHour)} per jam, dibayar tunai pada hari itu dan tidak termasuk gaji yang ditransfer.`,
      !c.office && worked === 0 && `Upah pertama dihitung sejak tanggal masuk sampai genap satu bulan dan dibayar pada hari berikutnya. Upah kedua dihitung sebanding jumlah hari sampai tutup buku unit usaha, lalu upah selanjutnya mengikuti periode unit usaha.`,
      `Upah dibayar setiap tanggal ${c.paydayDay} melalui transfer ke rekening ${P2}, disertai slip gaji yang memuat rinciannya.`,
      'Tunjangan Hari Raya diberikan sesuai peraturan perundang-undangan.',
    ], `Gaji pokok Anda ${rp(salaryNow)} per bulan saat kontrak mulai berlaku, dibayar setiap tanggal ${c.paydayDay}.${!c.office && worked === 0 ? ' Gaji pertama dibayar setelah genap satu bulan bekerja.' : ''}`],
    ['Kesepakatan Usaha Mikro dan Kecil', [
      `${P1} menjalankan usaha mikro dan kecil. Upah dalam perjanjian ini ditetapkan berdasarkan kesepakatan ${P1} dan ${P2}, sesuai Pasal 144 Undang-Undang Nomor 27 Tahun 2026.`,
      `Upah yang disepakati paling sedikit 50% (lima puluh persen) dari upah minimum yang berlaku.`,
      `${P2} telah menerima penjelasan tentang upah, jam kerja, libur, cuti, dan tata tertib, lalu menyetujuinya dengan sadar dan tanpa paksaan.`,
      `Besaran uang pesangon, uang penghargaan masa kerja, uang penggantian hak, dan uang pisah ditentukan berdasarkan kesepakatan kedua pihak, sesuai Pasal 250 undang-undang tersebut.`,
      'Hal yang tidak dapat diatur lain melalui kesepakatan mengikuti peraturan perundang-undangan.',
    ], 'Perusahaan ini usaha mikro dan kecil. Upah dan pesangon ditentukan lewat kesepakatan Anda dan perusahaan.'],
    ['Waktu Kerja, Istirahat, Libur dan Cuti', [
      'Jam kerja dan jam istirahat mengikuti jadwal unit usaha.',
      !c.office && `Libur reguler disepakati ${num(pay.offQuota)} hari setiap periode gaji, diatur dalam jadwal unit usaha.`,
      'Cuti tahunan, cuti khusus, serta upah saat sakit atau berhalangan mengikuti Peraturan Perusahaan dan peraturan perundang-undangan.',
    ], c.office ? 'Jam kerja dan istirahat mengikuti jadwal kantor.' : `Libur Anda ${pay.offQuota} hari setiap periode gaji. Jam kerja dan istirahat mengikuti jadwal outlet.`],
    ['Kewajiban Perusahaan', [
      `Membayar upah tepat waktu dan mendaftarkan ${P2} dalam program jaminan sosial sesuai peraturan.`,
      'Menyediakan tempat kerja, alat, dan perlengkapan kerja yang aman.',
      `Tidak meminta atau menahan ijazah dan dokumen pribadi asli ${P2} sebagai jaminan.`,
    ], 'Perusahaan membayar gaji tepat waktu, menyediakan alat kerja yang aman, dan tidak menahan ijazah Anda.'],
    ['Kewajiban Karyawan', [
      'Bekerja sesuai jabatan, jadwal, dan SOP yang berlaku.',
      'Mencatat kehadiran dan istirahat sendiri melalui tablet atau aplikasi absen.',
      'Menjaga kebersihan diri, makanan, alat, dan tempat kerja.',
    ], 'Ikuti jadwal dan SOP, absen sendiri, dan jaga kebersihan.'],
    ['Pengembangan Diri dan Ikatan Dinas', [
      `${P2} mendapat kesempatan pengembangan diri berupa training dan pembinaan sesuai kebutuhan ${P1}.`,
      `Training yang dibiayai ${P1} dicatat dalam surat training yang memuat tanggal dan biayanya, dan ditandatangani kedua pihak.`,
      `${P2} terikat ikatan dinas selama 2 (dua) tahun sejak tanggal training, dan selama itu tidak boleh mengundurkan diri.`,
      `${P2} yang tetap mengundurkan diri sebelum ikatan dinas berakhir membayar ganti rugi sebesar Rp 10.000.000 atau 3 (tiga) kali biaya training, mana yang lebih besar.`,
    ], 'Anda bisa mendapat training. Setelah training yang dibiayai perusahaan, Anda terikat 2 tahun. Berhenti sebelum itu berarti membayar Rp 10.000.000 atau 3 kali biaya training, mana yang lebih besar.'],
    ['Rahasia Resep dan Larangan Usaha Serupa', [
      `${P2} menjaga kerahasiaan resep, bumbu, takaran, dan cara memasak milik ${P1}, selama bekerja maupun sesudahnya.`,
      `Selama 2 (dua) tahun setelah berhenti bekerja, ${P2} tidak membuka usaha makanan yang serupa dengan usaha ${P1} di kota atau kabupaten tempat unit usaha ${P1} berada.`,
      `${P2} yang melanggar pasal ini membayar ganti rugi Rp 100.000.000 dan dapat dituntut secara hukum.`,
    ], 'Jaga rahasia resep. Selama 2 tahun setelah berhenti, jangan membuka usaha makanan serupa di kota atau kabupaten tempat outlet kami berada. Ganti ruginya Rp 100.000.000.'],
    ['Tata Tertib dan Sanksi', [
      `Pelanggaran dikenai pembinaan, surat teguran, surat peringatan, atau denda sesuai Peraturan Perusahaan yang telah dijelaskan kepada ${P2}.`,
      'Satu pelanggaran hanya dikenai satu jenis sanksi.',
      'Kasbon yang disetujui dipotong sekaligus dari gaji berikutnya. Bila gaji tidak cukup, sisanya dipotong pada gaji sesudahnya.',
    ], 'Pelanggaran bisa kena teguran, surat peringatan, atau denda. Satu pelanggaran hanya satu sanksi. Kasbon dipotong sekaligus dari gaji berikutnya.'],
    ['Berakhirnya Perjanjian', [
      !c.permanent && 'Perjanjian berakhir pada tanggal dalam Pasal 2, atau karena sebab lain yang diatur undang-undang.',
      `${P2} yang mengundurkan diri wajib memberi tahu secara tertulis paling lambat 30 (tiga puluh) hari sebelum tanggal pengunduran diri dan tetap bekerja sampai tanggal tersebut.`,
      `Kedua pihak sepakat bahwa jika ${P2} mengundurkan diri, ${P1} tidak melakukan pembayaran apa pun, termasuk upah periode gaji terakhir.`,
      `${P2} yang diberhentikan karena pencurian atau tindak pidana lain yang terbukti wajib mengganti kerugian ${P1} lebih dahulu, dan tidak menerima upah periode gaji terakhir maupun pembayaran lain.`,
      `${P2} mengembalikan seragam, kunci, dan barang milik ${P1}, serta melunasi sisa kasbon.`,
    ], `${c.permanent ? '' : 'Kontrak selesai pada tanggal berakhirnya. '}Kalau Anda mengundurkan diri, beri tahu tertulis 30 hari sebelumnya, dan gaji periode terakhir TIDAK dibayar. Kalau diberhentikan karena pencurian atau tindak pidana yang terbukti, Anda mengganti kerugian dan gaji terakhir juga tidak dibayar.`],
    ['Penyelesaian Perselisihan dan Penutup', [
      'Perselisihan diselesaikan dengan musyawarah lebih dahulu, kemudian melalui prosedur penyelesaian perselisihan hubungan industrial.',
      'Perubahan isi perjanjian hanya berlaku dengan persetujuan tertulis kedua pihak.',
      'Perjanjian dibuat 2 (dua) rangkap dengan kekuatan hukum yang sama, masing-masing pihak menyimpan satu.',
    ], 'Masalah dibicarakan dulu baik-baik. Isi kontrak hanya berubah kalau Anda dan perusahaan sama-sama setuju.'],
  ];
  return articles.map(([title, items, summary], i) => ({
    text: `Pasal ${i + 1}\n${title}\n${items.filter(Boolean).map((t, n) => `${n + 1}. ${t}`).join('\n')}`,
    summary,
  }));
}
