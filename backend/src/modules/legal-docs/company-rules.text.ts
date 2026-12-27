/**
 * Peraturan perusahaan satu outlet, disusun dari data cabang dan aturan gajinya; ketentuan yang tidak punya
 * angka per outlet diambil dari SOP-HR-003/006/007/008 dan kontrak kerja.
 */
import type { PayrollService } from '../payroll/payroll.service';
import { CREW_KPI_KEYS, CrewKpiKey, CrewWeights } from '../crew-kpi/crew-kpi.rules';

type Settings = Awaited<ReturnType<PayrollService['rulesFor']>>;
const rp = (n: number) => `Rp\u00a0${n.toLocaleString('id-ID')}`;
const CREW_KPI: Record<CrewKpiKey, [string, string]> = {
  tasks: ['Tugas berfoto', 'Rata-rata nilai tugas dari atasan'],
  survey: ['Survei 360°', 'Penilaian rekan dan Kepala Cabang'],
  disciplineIn: ['Disiplin masuk', 'Hari masuk tepat waktu'],
  disciplineBreak: ['Disiplin istirahat', 'Kembali istirahat tepat waktu'],
  quiz: ['Kuis mingguan', 'Rata-rata skor kuis'],
  quran: ["Al-Qur'an", 'Juz selesai dibanding target'],
  prayer: ['Shalat', 'Shalat tercatat di jam kerja'],
  training: ['Pelatihan', 'Kehadiran di pelatihan'],
};

type Day = 'weekday' | 'weekend' | 'holiday';
export type RulesOutlet = {
  name: string;
  city: string | null;
  address: string;
  kind: 'RESTO' | 'KANTOR';
  payrollCutoffDay: number;
  paydayDay: number;
  geofenceRadius: number;
  phoneAttendance: boolean;
  breakLimitMins: number;
  breakAutoStartMins: number;
  breakRosterEnabled: boolean;
  breakManual: boolean;
  breakWindowStart: string | null;
  breakWindowEnd: string | null;
  breakSessions?: { start: string; end: string; capacity: number }[] | null;
  severeLateAfter: string;
} & Record<`${Day}${'WorkStart' | 'WorkEnd'}`, string> &
  Record<`${Day}${'Open' | 'Close'}`, string | null>;

export interface RuleTable {
  head: string[];
  rows: string[][];
}
export interface RuleArticle {
  title: string;
  items: string[];
  table?: RuleTable;
}
export interface RuleChapter {
  title: string;
  articles: RuleArticle[];
}

const DAYS: [Day, string][] = [['weekday', 'Senin sampai Jumat'], ['weekend', 'Sabtu dan Minggu'], ['holiday', 'Libur nasional']];
const span = (a: string | null, b: string | null) => (a && b ? `${a} sampai ${b}` : 'Belum diisi');
const on = (d: number) => (d === 31 ? 'akhir bulan' : `tanggal ${d}`);

export function companyRules(o: RulesOutlet, p: Settings, weights: CrewWeights): RuleChapter[] {
  const office = o.kind === 'KANTOR';
  const money = (n: number) => Number(n) > 0;
  const keep = (items: (string | false)[]) => items.filter((x): x is string => !!x);
  const period = o.payrollCutoffDay === 31 ? 'tanggal 1 sampai akhir bulan' : `tanggal ${o.payrollCutoffDay + 1} sampai tanggal ${o.payrollCutoffDay} bulan berikutnya`;

  const chapters: { title: string; articles: (RuleArticle | false)[] }[] = [
    {
      title: 'Ketentuan umum',
      articles: [
        {
          title: 'Ruang lingkup',
          items: [
            `Peraturan ini berlaku bagi semua karyawan ${o.name}, ${[o.address, o.city].filter(Boolean).join(', ')}.`,
            'Karyawan yang dipindahkan ke outlet lain mengikuti peraturan outlet barunya sejak tanggal pindah. Masa kerjanya tetap dihitung sejak tanggal masuk pertama.',
            'Barokah Grup menjalankan usaha mikro dan kecil. Upah dan syarat kerja ditetapkan berdasarkan kesepakatan perusahaan dan karyawan dalam perjanjian kerja.',
          ],
        },
        {
          title: 'Status dan masa percobaan',
          items: keep([
            'Setiap karyawan menandatangani perjanjian kerja, untuk karyawan tetap atau untuk waktu tertentu.',
            !office && p.probationMonths > 0 && `Gaji pokok awal berlaku sampai masa kerja genap ${p.probationMonths} bulan.`,
            'Masa percobaan karyawan tetap paling lama 3 bulan dan dihitung sebagai masa kerja. Perjanjian waktu tertentu tidak memakai masa percobaan.',
          ]),
        },
      ],
    },
    {
      title: 'Jam kerja, absen dan istirahat',
      articles: [
        office
          ? { title: 'Jam kerja', items: ['Kantor bekerja Senin sampai Sabtu. Jam masuk dan pulang diatur per karyawan.'] }
          : {
              title: 'Jam kerja dan jam buka',
              items: ['Jam kerja mencakup persiapan sebelum buka dan bersih-bersih sesudah tutup. Jadwal tiap orang diatur Kepala Cabang.'],
              table: { head: ['Hari', 'Jam kerja', 'Buka untuk tamu'], rows: DAYS.map(([d, l]) => [l, span(o[`${d}WorkStart`], o[`${d}WorkEnd`]), span(o[`${d}Open`], o[`${d}Close`])]) },
            },
        {
          title: 'Absen',
          items: keep([
            office
              ? `Absen masuk dan pulang memakai foto selfie di HP sendiri, paling jauh ${o.geofenceRadius} meter dari kantor.`
              : `Absen masuk, istirahat dan pulang dicatat sendiri di tablet outlet${o.phoneAttendance ? `, atau lewat HP paling jauh ${o.geofenceRadius} meter dari outlet` : ''}.`,
            'Lupa absen dilaporkan paling lambat 24 jam sesudah jam kerja, dengan menyebut satu orang saksi.',
            !office && 'Koreksi pertama dan kedua dalam sebulan tidak mengurangi hak. Mulai koreksi ketiga, uang makan hari itu tidak diberikan.',
            'Titip absen, memalsukan lokasi atau foto, dan koreksi palsu dikenai SP 3 atau pemutusan hubungan kerja. Saksi yang ikut serta dikenai paling ringan SP 2.',
          ]),
        },
        !office && {
          title: 'Terlambat masuk',
          items: keep([
            'Terlambat dihitung sejak menit pertama lewat jam masuk di jadwal.',
            money(p.mealAllowancePerDay) && `Hari terlambat tidak mendapat uang makan ${rp(Number(p.mealAllowancePerDay))}. Ketentuan ini tidak berlaku bagi Supervisor dan Asisten Supervisor.`,
            `Masuk lewat pukul ${o.severeLateAfter} tidak mendapat istirahat hari itu dan diberi teguran.`,
          ]),
        },
        !office && {
          title: 'Istirahat',
          items: keep([
            `Lama istirahat ${o.breakLimitMins} menit per hari.`,
            !o.breakRosterEnabled
              ? 'Waktu istirahat diatur bergantian supaya pelayanan tetap berjalan.'
              : o.breakManual
                ? 'Jam istirahat tiap orang diatur Kepala Cabang setiap hari.'
                : !o.breakSessions?.length && !!o.breakWindowStart && !!o.breakWindowEnd && `Istirahat dibagi bergiliran antara pukul ${o.breakWindowStart} dan ${o.breakWindowEnd}.`,
            o.breakRosterEnabled && `Istirahat dimulai paling lambat ${o.breakAutoStartMins} menit sesudah gilirannya. Lewat itu, istirahat dihitung mulai otomatis.`,
            money(p.breakLatePenaltyPerMinute) &&
              `Terlambat kembali sampai ${p.breakLateDailyTolerance} menit per hari masih ditoleransi, paling banyak ${p.breakLateMonthlyTolerance} menit per periode gaji. Selebihnya dipotong ${rp(Number(p.breakLatePenaltyPerMinute))} per menit.`,
            'Izin shalat dicatat di tablet dan tidak memotong jatah istirahat.',
          ]),
          ...(o.breakRosterEnabled && !o.breakManual && o.breakSessions?.length && { table: { head: ['Sesi istirahat', 'Jam', 'Paling banyak'], rows: o.breakSessions.map((s, i) => [`Sesi ${i + 1}`, `${s.start} sampai ${s.end}`, `${s.capacity} orang`]) } }),
        },
      ],
    },
    {
      title: 'Libur, cuti dan sakit',
      articles: [
        !office && {
          title: 'Libur reguler',
          items: keep([
            `Jatah libur ${p.offQuota} hari setiap periode gaji, sesudah masa kerja 1 bulan. Libur diambil pada hari Senin sampai Jumat yang bukan libur nasional.`,
            'Libur diajukan paling lambat 3 hari sebelumnya.',
            'Outlet dengan kurang dari 8 staf: paling banyak 1 orang libur per hari. Outlet dengan 8 staf atau lebih: paling banyak 2 orang, dari bagian kerja yang berbeda.',
            money(p.attendanceAllowancePerDay) && `Karyawan yang bekerja satu periode penuh dan tidak memakai jatah liburnya mendapat ${rp(Number(p.attendanceAllowancePerDay))} per jatah yang tidak diambil.`,
          ]),
        },
        {
          title: 'Cuti tahunan',
          items: [
            'Karyawan dengan masa kerja 1 tahun mendapat 1 hari cuti dibayar. Jatahnya bertambah 1 hari setiap tambahan 1 tahun masa kerja.',
            'Cuti diajukan paling lambat 7 hari sebelumnya, tidak pada Sabtu, Minggu, libur nasional, serta 7 hari sebelum dan sesudah Lebaran, dan tidak disambung dengan libur reguler.',
            'Cuti yang tidak diambil tidak diuangkan dan tidak pindah ke tahun berikutnya.',
          ],
        },
        {
          title: 'Cuti khusus dan izin',
          items: ['Bukti resmi diserahkan ke HR. Selama cuti dan izin, uang makan dan lembur tidak diberikan.'],
          table: {
            head: ['Keperluan', 'Lama', 'Gaji pokok'],
            rows: [
              ['Karyawan menikah', '3 hari', 'Dibayar'],
              ['Orang tua, anak atau pasangan meninggal', '7 hari', '3 hari pertama dibayar'],
              ['Anggota keluarga serumah meninggal', '1 hari', 'Dibayar'],
              ['Istri melahirkan atau keguguran', '2 hari', 'Dibayar'],
              ['Rumah kebakaran', '3 hari', 'Dibayar'],
              ['Rumah kebanjiran', '2 hari', 'Dibayar'],
              ['Karyawati melahirkan', '30 hari', '3 hari pertama dibayar'],
              ['Karyawati keguguran', '14 hari', '3 hari pertama dibayar'],
              ['Mengurus surat nikah atau cerai', '2 hari', 'Tidak dibayar'],
              ['Umroh', '14 hari', 'Tidak dibayar'],
            ],
          },
        },
        {
          title: 'Sakit',
          items: keep([
            'Rawat inap dengan surat rumah sakit: gaji pokok dibayar untuk 3 hari pertama. Hari keempat dan seterusnya tidak dibayar.',
            'Rawat jalan: tidak dibayar dan tidak didenda.',
            'Kecelakaan saat bekerja: biaya pengobatan ditanggung perusahaan dengan kuitansi, dan gaji pokok tetap dibayar selama istirahat sesuai surat dokter.',
            !office && money(p.fineSickNoLetter) && `Sakit pada akhir pekan atau libur nasional tanpa surat dokter didenda ${rp(Number(p.fineSickNoLetter))}.`,
          ]),
        },
        !office && {
          title: 'Masuk sebagian hari',
          items: ['Izin pulang lebih awal diajukan sehari sebelumnya, atau segera bila darurat, dan disetujui Kepala Cabang.'],
          table: {
            head: ['Lama hadir', 'Senin sampai Jumat', 'Akhir pekan dan libur nasional'],
            rows: [
              ['Lebih dari 50% jam kerja', 'Gaji harian dibayar, tanpa uang makan dan lembur', 'Tidak dibayar'],
              ['25% sampai 50%', 'Tidak dibayar', `Tidak dibayar${money(p.fineHalfDay) ? `, denda ${rp(Number(p.fineHalfDay))}` : ''}`],
              ['Kurang dari 25%', 'Dihitung tidak masuk, SP 1', `Dihitung tidak masuk, SP 1${money(p.fineQuarterDay) ? `, denda ${rp(Number(p.fineQuarterDay))}` : ''}`],
            ],
          },
        },
      ],
    },
    {
      title: 'Gaji dan tunjangan',
      articles: [
        {
          title: 'Periode dan tanggal gajian',
          items: keep([
            `Gaji dihitung dari ${period}, lalu dibayar setiap ${on(o.paydayDay)} lewat transfer ke rekening karyawan, disertai slip gaji.`,
            !office && 'Gaji pertama karyawan baru dihitung sejak tanggal masuk sampai genap satu bulan, dibayar penuh pada hari berikutnya. Contoh: masuk 5 Mei, gaji pertama dibayar 5 Juni.',
            !office && 'Gaji kedua dihitung sejak genap satu bulan itu sampai tutup buku outlet, sebanding jumlah harinya. Satu hari dihitung gaji pokok dibagi 30. Setelah itu gaji mengikuti periode outlet.',
          ]),
        },
        office
          ? { title: 'Komponen gaji', items: ['Gaji pokok, tunjangan masa kerja, tunjangan transportasi dan insentif staf kantor mengikuti perjanjian kerja masing-masing.'] }
          : {
              title: 'Komponen gaji kru',
              items: keep([
                'Jabatan pimpinan mengikuti gaji pokok dalam perjanjian kerjanya.',
                money(p.cashOvertimePerHour) && `Kru yang masuk pada Sabtu, Minggu atau libur nasional menerima uang lembur ${rp(Number(p.cashOvertimePerHour))} per jam selama ${p.cashOvertimeHours} jam, dibayar tunai pada hari itu. Uang ini di luar gaji yang ditransfer.`,
                money(p.skipBreakPerHour) && `Kru yang diperintah bekerja tanpa istirahat menerima ${rp(Number(p.skipBreakPerHour))} per jam, dibayar tunai oleh kasir pada hari itu.`,
              ]),
              table: {
                head: ['Komponen', 'Besar', 'Syarat'],
                rows: (
                  [
                    ['Gaji pokok awal', p.basicSalaryProbation, 'per bulan', `Masa kerja kurang dari ${p.probationMonths} bulan`],
                    ['Gaji pokok', p.basicSalaryRegular, 'per bulan', p.probationMonths > 0 ? `Masa kerja ${p.probationMonths} bulan atau lebih` : 'Sejak masuk'],
                    ['Uang makan', p.mealAllowancePerDay, 'per hari', 'Hari masuk tepat waktu'],
                    ['Lembur', p.overtimePerDay, 'per hari masuk', `Paling banyak ${rp(Number(p.overtimeMaxPerPeriod))} per periode`],
                    ['Tunjangan keluarga', p.familyAllowance, 'per bulan', 'Berstatus menikah, mulai gajian kedua'],
                    ['Tunjangan masa kerja', p.tenureAllowanceMonth7, 'per bulan', 'Bulan kerja ke-7 sampai ke-12'],
                    ['Tunjangan masa kerja', p.tenureAllowanceMonth13, 'per bulan', 'Bulan kerja ke-13 sampai ke-18'],
                    ['Tunjangan masa kerja', p.tenureAllowanceMonth19, 'per bulan', `Bulan kerja ke-19 sampai ke-24${money(p.tenureAllowanceStep) ? `, lalu naik ${rp(Number(p.tenureAllowanceStep))} tiap 6 bulan` : ''}`],
                    ['Insentif kru nilai A', p.kpiIncentiveGradeA, 'per bulan', 'Nilai kinerja A'],
                    ['Insentif Kepala Cabang nilai A', p.headIncentiveGradeA, 'per bulan', 'Nilai kinerja A bulan sebelumnya'],
                  ] as [string, number, string, string][]
                )
                  .filter(([label, n]) => money(n) && !(label === 'Gaji pokok awal' && !p.probationMonths))
                  .map(([label, n, per, when]) => [label, `${rp(Number(n))} ${per}`, when]),
              },
            },
        !office && {
          title: 'Penilaian kinerja kru',
          items: ['Penilaian yang belum punya data tidak dihitung dan bobotnya dibagi ke penilaian lain. Al-Qur\'an dan shalat hanya untuk kru Muslim.'],
          table: { head: ['Yang dinilai', 'Bobot', 'Cara menilai'], rows: CREW_KPI_KEYS.filter((k) => weights[k] > 0).map((k) => [CREW_KPI[k][0], `${weights[k]}%`, CREW_KPI[k][1]]) },
        },
        {
          title: 'Kasbon',
          items: keep([
            p.kasbonMinMonths > 0 && `Kasbon boleh diajukan sesudah masa kerja genap ${p.kasbonMinMonths} bulan.`,
            `Pengajuan dibuka ${p.kasbonOpenAfterPayday} hari sesudah gajian dan ditutup ${p.kasbonCloseBeforePayday} hari sebelum gajian berikutnya.`,
            `Kasbon paling banyak ${p.kasbonMaxPercent}% gaji pokok dan dipotong sekaligus dari gaji berikutnya. Bila gaji tidak cukup, sisanya dipotong pada gaji sesudahnya.`,
          ]),
        },
        { title: 'THR dan jaminan sosial', items: ['Tunjangan Hari Raya dan kepesertaan jaminan sosial diberikan sesuai peraturan perundang-undangan.'] },
      ],
    },
    {
      title: 'Tata tertib dan sanksi',
      articles: [
        {
          title: 'Kewajiban karyawan',
          items: keep([
            'Bekerja sesuai jabatan, jadwal dan SOP, serta menjalankan tugas dari atasan.',
            !office && 'Menjaga kebersihan diri, makanan, alat dan tempat kerja. Di dapur memakai penutup kepala dan apron bersih, dan mencuci tangan secara berkala.',
            'Menjaga barang, uang dan nama baik perusahaan.',
            'Menjaga rahasia resep, bumbu, takaran dan cara memasak, selama bekerja maupun sesudahnya.',
          ]),
        },
        office
          ? { title: 'Tidak masuk tanpa keterangan', items: keep([money(p.officeAbsentFine) && `Tidak masuk tanpa keterangan dipotong ${rp(Number(p.officeAbsentFine))} per hari.`, 'Lima hari berturut-turut tanpa kabar dianggap mengundurkan diri.']) }
          : {
              title: 'Denda dan potongan',
              items: [
                'Hari yang tidak dibayar dipotong gaji pokok dibagi 30 per hari.',
                'Libur karena keluarga meninggal, pernikahan atau keadaan darurat keluarga yang disetujui HR tidak didenda.',
                'Denda stok mengikuti hasil pemeriksaan stok outlet dan ditulis di slip gaji.',
              ],
              table: {
                head: ['Pelanggaran', 'Akibat'],
                rows: (
                  [
                    ['Libur pada Sabtu atau Minggu', p.weekendOffFine, 'per hari, dan memakai jatah libur'],
                    ['Libur pada libur nasional', p.holidayOffFine, 'per hari, dan memakai jatah libur'],
                    ['Mengajukan libur kurang dari 3 hari sebelumnya', p.fineShortNotice, 'per kejadian, dan memakai jatah libur'],
                    ['Libur melebihi jatah, staf', p.excessOffFineStaff, 'per hari, dan hari itu tidak dibayar'],
                    ['Libur melebihi jatah, pimpinan', p.excessOffFineLeader, 'per hari, dan hari itu tidak dibayar'],
                  ] as [string, number, string][]
                )
                  .filter(([, n]) => money(n))
                  .map(([l, n, t]) => [l, `Denda ${rp(Number(n))} ${t}`])
                  .concat([
                    ['Tidak masuk 1 hari tanpa keterangan', 'SP 1, dan hari itu tidak dibayar'],
                    ['Tidak ada kabar 5 hari berturut-turut', 'Dianggap mengundurkan diri'],
                  ]),
              },
            },
        {
          title: 'Teguran dan surat peringatan',
          items: [
            'Sanksi diberikan bertahap: teguran lisan, SP 1, SP 2, SP 3, lalu skorsing atau pemutusan hubungan kerja. Pelanggaran berat dapat langsung dikenai SP 3 atau pemutusan hubungan kerja.',
            'Surat peringatan berlaku paling lama 6 bulan.',
            office ? 'Satu pelanggaran hanya dikenai satu jenis sanksi.' : 'Satu pelanggaran hanya dikenai satu jenis sanksi, kecuali yang ditulis lain di pasal Masuk sebagian hari.',
          ],
        },
      ],
    },
    {
      title: 'Training dan berakhirnya kerja',
      articles: [
        {
          title: 'Training',
          items: [
            'Training internal tidak menimbulkan ikatan kerja.',
            'Training eksternal yang dibiayai perusahaan dicatat dalam surat training dan mengikat karyawan 2 tahun sejak tanggal training. Karyawan yang mengundurkan diri sebelum itu membayar Rp 10.000.000 atau 3 kali biaya training, mana yang lebih besar.',
          ],
        },
        {
          title: 'Mengundurkan diri dan pemberhentian',
          items: [
            'Karyawan yang mengundurkan diri memberi tahu secara tertulis paling lambat 30 hari sebelumnya dan tetap bekerja sampai tanggal itu.',
            'Sesuai kesepakatan dalam perjanjian kerja, karyawan yang mengundurkan diri tidak menerima pembayaran apa pun, termasuk gaji periode terakhir.',
            'Karyawan yang diberhentikan karena pencurian atau tindak pidana lain yang terbukti mengganti kerugian lebih dahulu dan tidak menerima gaji periode terakhir.',
            'Karyawan yang diberhentikan karena sebab lain menerima gaji sampai hari terakhir kerja.',
            'Seragam, kunci dan barang perusahaan dikembalikan, dan sisa kasbon dilunasi.',
          ],
        },
        {
          title: 'Usaha serupa',
          items: ['Selama 2 tahun sesudah berhenti, karyawan tidak membuka usaha makanan serupa di kota atau kabupaten tempat outlet Barokah Grup berada. Pelanggaran dikenai ganti rugi Rp 100.000.000.'],
        },
      ],
    },
    {
      title: 'Penutup',
      articles: [
        {
          title: 'Perselisihan dan hal lain',
          items: [
            'Perselisihan diselesaikan dengan musyawarah lebih dahulu.',
            'Hal yang belum diatur, atau yang tidak dapat diatur lain, mengikuti perjanjian kerja dan peraturan perundang-undangan.',
          ],
        },
      ],
    },
  ];
  return chapters.map((c) => ({ title: c.title, articles: c.articles.filter((a): a is RuleArticle => !!a) }));
}
