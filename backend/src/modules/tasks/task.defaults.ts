/** Isi awal pustaka jenis tugas; dipakai sekali saat tabel masih kosong, sesudahnya diatur dari aplikasi. */
type Def = {
  name: string; guide: string[]; s5: string; s3: string; s1: string;
  needsBefore?: boolean; proof?: 'DAILY_REPORT'; due?: 'OPEN' | 'CLOSE' | 'REPORT'; grace?: number;
};

const CREW: Def[] = [
  { name: 'Kebersihan toilet', guide: ['Kloset dan lantai dalam satu foto', 'Wastafel dan sabun cuci tangan terlihat', 'Lampu menyala, foto tidak buram'], s5: 'Kering, wangi, sabun dan tisu lengkap', s3: 'Bersih, tetapi lantai basah atau tisu habis', s1: 'Kotor, bau, atau foto tidak sesuai' },
  { name: 'Lantai dapur', guide: ['Seluruh lantai dari arah pintu dapur', 'Saluran air dan kolong meja terlihat', 'Tidak ada barang menghalangi'], s5: 'Kering, tidak licin, saluran air bersih', s3: 'Bersih, tetapi masih basah atau kolong meja terlewat', s1: 'Berminyak, ada sisa makanan, atau foto tidak sesuai' },
  { name: 'Kebersihan chiller', guide: ['Pintu chiller terbuka, semua rak terlihat', 'Angka suhu terbaca', 'Label tanggal bahan terlihat'], s5: 'Rak bersih, bahan tertutup dan berlabel, suhu sesuai', s3: 'Bersih, tetapi ada bahan tanpa label', s1: 'Kotor, bahan terbuka, atau suhu tidak terbaca' },
  { name: 'Meja dan area makan', guide: ['Seluruh area makan dari sudut ruangan', 'Permukaan meja dan kursi terlihat', 'Lantai area makan terlihat'], s5: 'Meja kering, kursi rapi, lantai bersih', s3: 'Bersih, tetapi penataan belum rapi', s1: 'Ada sisa makanan atau foto tidak sesuai' },
  { name: 'Area cuci piring', guide: ['Bak cuci kosong', 'Rak piring bersih terlihat', 'Lantai sekitar bak cuci terlihat'], s5: 'Bak kosong dan bersih, piring tersusun kering', s3: 'Selesai dicuci, tetapi bak atau lantai masih kotor', s1: 'Masih ada tumpukan piring kotor' },
  { name: 'Etalase dan display', guide: ['Etalase dari depan, kaca terlihat utuh', 'Isi display terlihat', 'Lampu etalase menyala'], s5: 'Kaca bening, isi rapi dan lengkap', s3: 'Rapi, tetapi kaca masih berbekas', s1: 'Kotor atau kosong' },
  { name: 'Area parkir dan teras', guide: ['Area parkir dari arah jalan', 'Teras dan pintu masuk terlihat'], s5: 'Bersih dari sampah dan genangan', s3: 'Sudah disapu, masih ada sampah kecil', s1: 'Masih kotor atau foto tidak sesuai' },
  { name: 'Buang sampah', guide: ['Tempat sampah kosong dengan plastik baru', 'Lantai di sekitarnya terlihat'], s5: 'Kosong, plastik baru, tidak bau', s3: 'Kosong, tetapi tempat sampah belum dibersihkan', s1: 'Masih penuh atau foto tidak sesuai' },
  { name: 'Isi ulang saus dan tisu', guide: ['Botol saus dan tisu di meja terlihat', 'Minimal tiga meja dalam foto'], s5: 'Semua meja terisi, botol bersih', s3: 'Terisi, tetapi ada botol yang lengket', s1: 'Ada meja yang kosong' },
];

const HEAD: Def[] = [
  { name: 'Outlet buka tepat waktu', due: 'OPEN', grace: 180, guide: ['Diambil dari seberang pintu masuk', 'Pintu atau rolling door terbuka penuh', 'Papan nama outlet terbaca', 'Lampu depan dan tanda BUKA menyala', 'Meja depan rapi, minimal satu kru siap di kasir'], s5: 'Semua syarat terlihat dan tepat waktu', s3: 'Tepat waktu, satu syarat kurang', s1: 'Lewat jam buka, atau foto tidak membuktikan outlet buka' },
  { name: 'Briefing dan kerapian kru', due: 'OPEN', guide: ['Semua kru shift berbaris', 'Seragam terlihat dari kepala sampai sepatu'], s5: 'Semua kru hadir dan seragam lengkap', s3: 'Ada satu atribut yang kurang', s1: 'Banyak kru tidak ikut atau tidak berseragam' },
  { name: 'Laporan harian lengkap', due: 'REPORT', proof: 'DAILY_REPORT', guide: ['Memakai foto Laporan Harian, tidak perlu memotret lagi'], s5: 'Semua foto lengkap dan jelas', s3: 'Ada foto yang kurang atau buram', s1: 'Sebagian besar foto tidak ada' },
  { name: 'Tutup outlet', due: 'CLOSE', guide: ['Kompor dan katup gas tertutup', 'Dapur dan lantai bersih', 'Pintu terkunci'], s5: 'Kompor dan gas mati, dapur bersih, pintu terkunci', s3: 'Aman, tetapi dapur belum bersih', s1: 'Ada kompor, gas, atau pintu yang belum aman' },
  { name: 'Perbaikan temuan sidak', needsBefore: true, guide: ['Foto sebelum: titik temuan', 'Foto sesudah: titik yang sama dari sudut yang sama'], s5: 'Temuan selesai diperbaiki', s3: 'Diperbaiki sebagian', s1: 'Belum diperbaiki atau foto bukan titik yang sama' },
];

const rows = (audience: string, defs: Def[]) =>
  defs.map((d, i) => ({
    audience, name: d.name, photoGuide: d.guide.join('\n'), score5: d.s5, score3: d.s3, score1: d.s1,
    needsBefore: !!d.needsBefore, proof: d.proof ?? 'PHOTO', defaultDue: d.due ?? 'TIME', lateGraceMins: d.grace ?? 0, sortOrder: i,
  }));

export const defaultTaskTypes = () => [...rows('CREW', CREW), ...rows('HEAD', HEAD)];
