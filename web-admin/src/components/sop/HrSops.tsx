import React from 'react';
import { Printer, X } from 'lucide-react';
import { Approval, printSop } from './SopParts';
import { OPS_SOPS, type OpsSopId } from './OpsSops';

/** Naskah yang disetujui pemilik 25 dan 27 Desember 2026; isinya mengikuti cara kerja aplikasi, kontrak dan peraturan perusahaan. */
export type HrSopId = 'SOP-HR-002' | 'SOP-HR-009' | 'SOP-HR-010' | 'SOP-HR-011' | OpsSopId;

type Block = { list: string[]; bullet?: boolean } | { table: string[][] } | { text: string };
export type Sop = { title: string; lead: string; date?: string; parts: [string, ...Block[]][] };

const SOPS: Record<HrSopId, Sop> = {
  ...OPS_SOPS,
  'SOP-HR-002': {
    title: 'SOP Kasbon',
    lead: 'Cara karyawan meminjam uang dari gaji berikutnya, dan cara kasbon itu dilunasi.',
    parts: [
      ['Syarat',
        { list: [
          'Masa kerja sudah genap 1 bulan sejak tanggal masuk.',
          'Tidak ada kasbon lama yang belum lunas atau pengajuan lain yang masih diproses.',
          'Nominal paling sedikit Rp\u00a0100.000 dan paling banyak 50% gaji pokok. Lebih dari batas, aplikasi menolak otomatis.',
          'Diajukan dalam masa pengajuan: mulai 10 hari sesudah gajian sampai 7 hari sebelum gajian berikutnya.',
        ] },
        { text: 'Angka di atas adalah angka standar. Kalau peraturan outlet menetapkan angka lain, angka outlet itulah yang berlaku. Batas masing-masing terlihat di aplikasi HP, menu Pengajuan Kasbon.' }],
      ['Langkah',
        { table: [
          ['No', 'Siapa', 'Yang dilakukan'],
          ['1', 'Karyawan', 'Membuka Pengajuan Kasbon di HP, lalu mengisi nominal, tanggal uang dibutuhkan (paling jauh 60 hari ke depan), dan alasan.'],
          ['2', 'Kepala Cabang', 'Memeriksa kebutuhan, lalu menyetujui atau menolak paling lama 2 hari kerja. Penolakan wajib memakai alasan. Supervisor juga dapat memeriksa.'],
          ['3', 'HR atau Keuangan', 'Memeriksa sekali lagi, lalu menyetujui atau menolak dengan alasan, paling lama 2 hari kerja.'],
          ['4', 'Keuangan', 'Mentransfer uang ke rekening karyawan, lalu menandai kasbon sudah dicairkan di aplikasi. Kalau tunai, karyawan menandatangani tanda terima.'],
        ] },
        { text: 'Tidak seorang pun boleh menyetujui kasbonnya sendiri.' }],
      ['Pelunasan',
        { list: [
          'Kasbon dipotong sekaligus dari gaji berikutnya, tanpa bunga.',
          'Kalau gaji tidak cukup, dipotong sebesar yang ada. Sisanya dipotong pada gaji sesudahnya.',
          'Potongan dan sisa kasbon tertulis di slip gaji.',
          'Karyawan yang berhenti melunasi sisa kasbonnya.',
        ] },
        { text: 'Contoh: gaji pokok Rp\u00a01.200.000, jadi batas kasbon 50% adalah Rp\u00a0600.000. Karyawan mengambil Rp\u00a0400.000, maka gaji berikutnya dipotong Rp\u00a0400.000 dan kasbon lunas.' }],
    ],
  },
  'SOP-HR-009': {
    title: 'SOP Pengunduran Diri & PHK',
    lead: 'Urutan yang dijalankan ketika karyawan berhenti, dari pemberitahuan sampai akun ditutup.',
    parts: [
      ['Mengundurkan diri',
        { list: [
          'Karyawan memberi tahu secara tertulis kepada Kepala Cabang paling lambat 30 hari sebelumnya, dan tetap bekerja sampai tanggal itu.',
          'Kepala Cabang atau HR mencatat pengunduran diri di aplikasi: tanggal, hari terakhir kerja, dan alasannya.',
          'Kalau karyawan masih terikat training berbayar, ganti ruginya dijelaskan lebih dahulu. Besarnya Rp\u00a010.000.000 atau 3 kali biaya training, mana yang lebih besar, selama 2 tahun sejak tanggal training.',
          'Karyawan yang tidak masuk tanpa kabar dihubungi Kepala Cabang pada hari pertama dan ketiga, lalu hasilnya dicatat. Kalau ternyata sakit atau kecelakaan, aturan sakit yang dipakai.',
          'Tidak masuk 5 hari berturut-turut tanpa kabar dianggap mengundurkan diri.',
        ] }],
      ['Diberhentikan (PHK)',
        { list: [
          'Kepala Cabang mengusulkan dengan bukti. Hanya HR atau Super Admin yang boleh mencatat PHK.',
          'Alasan yang dipakai: pelanggaran berat, tindak pidana yang terbukti, kinerja tidak memenuhi, kontrak tidak diperpanjang, efisiensi, kesehatan, atau alasan lain yang ditulis jelas.',
          'Alasan tindak pidana hanya dipakai bila sudah terbukti, dan buktinya ditulis di keterangan.',
        ] }],
      ['Gaji terakhir',
        { table: [
          ['Cara berhenti', 'Gaji periode terakhir'],
          ['Mengundurkan diri, termasuk 5 hari tanpa kabar', 'Tidak dibayar, sesuai kesepakatan dalam kontrak kerja'],
          ['PHK karena pencurian atau tindak pidana lain yang terbukti', 'Tidak dibayar, dan kerugian diganti lebih dahulu'],
          ['PHK karena sebab lain', 'Dibayar sampai hari terakhir kerja'],
        ] }],
      ['Serah terima',
        { table: [
          ['Yang diperiksa', 'Ketentuan'],
          ['Seragam', 'Dikembalikan. Aplikasi tidak bisa menutup proses sebelum ini selesai.'],
          ['Loker dan ID card', 'Dikosongkan dan dikembalikan. Aplikasi juga menahan prosesnya.'],
          ['Kunci dan barang perusahaan', 'Dikembalikan, dan ditulis di catatan serah terima.'],
          ['Sisa kasbon', 'Dilunasi sebelum hari terakhir kerja. Bila belum bisa lunas, dibuat surat kesepakatan pelunasan.'],
          ['Wawancara keluar', 'Tidak wajib. Dipakai untuk perbaikan outlet.'],
        ] }],
      ['Penutupan',
        { list: [
          'HR menutup proses mulai hari terakhir kerja. Sesudah itu akun karyawan tidak bisa dipakai lagi.',
          'Rahasia resep tetap dijaga sesudah berhenti. Selama 2 tahun, karyawan tidak membuka usaha makanan serupa di kota atau kabupaten tempat outlet Barokah Grup berada. Ganti ruginya Rp\u00a0100.000.000.',
        ] }],
    ],
  },
  'SOP-HR-010': {
    title: 'SOP Disiplin & Surat Peringatan',
    lead: 'Supaya setiap pelanggaran ditangani dengan cara yang sama di semua outlet.',
    parts: [
      ['Tingkat sanksi',
        { list: [
          'Urutannya: teguran lisan, SP 1, SP 2, SP 3, lalu skorsing atau PHK.',
          'Pelanggaran berat dapat langsung dikenai SP 3 atau PHK.',
          'Surat berlaku paling lama 6 bulan sejak diterbitkan.',
          'Pelanggaran baru saat surat lama masih berlaku membuat sanksi naik satu tingkat. Kalau masa berlakunya sudah habis, dihitung dari awal lagi.',
          'Satu pelanggaran dikenai satu jenis sanksi, kecuali yang ditulis di tabel bagian 2.',
        ] }],
      ['Pelanggaran yang sanksinya tetap',
        { table: [
          ['Pelanggaran', 'Sanksi'],
          ['Masuk lewat batas telat berat outlet', 'Teguran, dan tidak mendapat istirahat hari itu'],
          ['Tidak masuk 1 hari tanpa keterangan', 'SP 1, dan hari itu tidak dibayar'],
          ['Hadir kurang dari 25% jam kerja', 'SP 1. Pada akhir pekan atau libur nasional ditambah denda sesuai peraturan outlet'],
          ['Menjadi saksi untuk koreksi absen palsu', 'Paling ringan SP 2'],
          ['Titip absen, memalsukan lokasi atau foto, koreksi absen palsu', 'SP 3 atau PHK'],
          ['Tidak ada kabar 5 hari berturut-turut', 'Dianggap mengundurkan diri'],
        ] }],
      ['Pelanggaran lain',
        { text: 'HR memakai contoh ini sebagai pegangan untuk pelanggaran yang tidak ada di bagian 2.' },
        { table: [
          ['Tingkat', 'Contoh', 'Sanksi awal'],
          ['Ringan', 'Seragam tidak lengkap, area kerja tidak dibersihkan, tidak memakai penutup kepala di dapur', 'Teguran lisan'],
          ['Sedang', 'Menolak perintah kerja yang wajar, tidak mengikuti takaran resep, berkata kasar kepada tamu atau rekan', 'SP 1 atau SP 2'],
          ['Berat', 'Mencuri, memanipulasi uang kasir, berkelahi, mabuk atau memakai narkoba saat bekerja, membocorkan resep', 'SP 3 atau PHK'],
        ] }],
      ['Langkah',
        { table: [
          ['No', 'Siapa', 'Yang dilakukan'],
          ['1', 'Kepala Cabang', 'Mencatat kejadian: tanggal, uraian, saksi dan bukti, lalu melapor ke HR.'],
          ['2', 'HR', 'Mendengar penjelasan karyawan sebelum memutuskan.'],
          ['3', 'HR', 'Menerbitkan surat di aplikasi, lengkap dengan pembinaan dan masa berlakunya. Nomor surat dibuat otomatis.'],
          ['4', 'Karyawan', 'Membaca surat di aplikasi HP dan menandatangani salinan cetaknya. Tanda tangan berarti sudah menerima, bukan harus setuju.'],
          ['5', 'Karyawan', 'Boleh mengajukan keberatan tertulis ke HR paling lambat 3 hari kerja.'],
          ['6', 'Kepala Cabang', 'Membina karyawan sampai masa berlaku surat selesai.'],
        ] },
        { list: [
          'Hanya HR atau Super Admin yang menerbitkan atau membatalkan surat.',
          'Teguran diberikan secara pribadi, tidak di depan tamu atau di grup WhatsApp.',
        ], bullet: true }],
    ],
  },
  'SOP-HR-011': {
    title: 'SOP Kerahasiaan Resep & Training',
    lead: 'Resep adalah milik perusahaan, dan kesempatan belajar terbuka untuk semua kru.',
    date: '27 Desember 2026',
    parts: [
      ['Yang dirahasiakan',
        { list: [
          'Resep, bumbu, takaran, dan cara memasak.',
          'Harga beli bahan, data pemasok, dan angka penjualan.',
          'Rahasia resep dijaga selama bekerja dan sesudah berhenti, sama dengan kontrak kerja.',
        ] }],
      ['Menjaga resep',
        { list: [
          'Resep lengkap hanya diberikan kepada yang memasaknya. Kepala Cabang mencatat siapa saja yang menerima.',
          'Lembar resep tidak difoto, tidak difotokopi, dan tidak dikirim lewat WhatsApp.',
          'Tidak merekam atau membuat siaran langsung di dapur saat bumbu diracik.',
          'Kalau tamu atau orang luar bertanya resep, jawab dengan sopan bahwa itu rahasia dapur.',
          'Karyawan yang berhenti mengembalikan semua catatan resep saat serah terima.',
        ] }],
      ['Kalau dilanggar',
        { table: [
          ['Pelanggaran', 'Akibat'],
          ['Membocorkan resep selama bekerja', 'Pelanggaran berat: SP 3 atau PHK, sesuai SOP Disiplin'],
          ['Membocorkan resep, atau membuka usaha makanan serupa dalam 2 tahun sesudah berhenti di kota atau kabupaten tempat outlet Barokah Grup berada', 'Ganti rugi Rp\u00a0100.000.000 dan dapat dituntut secara hukum, sesuai kontrak kerja'],
        ] }],
      ['Dua jenis training',
        { table: [
          ['', 'Training internal', 'Training eksternal berbayar'],
          ['Diadakan oleh', 'Barokah Grup', 'Pihak luar, dibiayai perusahaan'],
          ['Surat training', 'Tidak ada', 'Wajib dibaca dan ditandatangani sebelum training'],
          ['Ikatan kerja', 'Tidak ada', '2 tahun sejak tanggal training'],
          ['Mengundurkan diri sebelum 2 tahun', 'Tidak ada ganti rugi', 'Rp\u00a010.000.000 atau 3 kali biaya training, mana yang lebih besar'],
        ] }],
      ['Langkah training eksternal',
        { table: [
          ['No', 'Siapa', 'Yang dilakukan'],
          ['1', 'HR', 'Membuat jadwal di menu Pelatihan: penyelenggara, tanggal, peserta, dan biaya per orang.'],
          ['2', 'HR', 'Membuat surat training untuk tiap peserta. Biaya dan akhir ikatan tertulis di surat.'],
          ['3', 'Karyawan', 'Membaca surat di aplikasi HP, lalu setuju dan tanda tangan, atau tidak setuju dengan alasan.'],
          ['4', 'HR', 'Mencatat kehadiran. Yang tidak hadir atau training yang batal tidak menimbulkan ikatan.'],
          ['5', 'Karyawan', 'Membagikan ilmunya ke kru lain paling lambat 2 minggu sesudah training.'],
        ] },
        { list: [
          'Menolak training eksternal tidak dikenai sanksi.',
          'Kalau punya beberapa ikatan sekaligus, yang ditagih hanya satu, yaitu yang ganti ruginya paling besar.',
          'Karyawan yang diberhentikan perusahaan tidak membayar ganti rugi training.',
        ], bullet: true }],
      ['Hadir di training',
        { list: [
          'Peserta datang tepat waktu dan mengisi daftar hadir.',
          'Kalau berhalangan, beri tahu Kepala Cabang dan HR sebelum training dimulai.',
          'Kehadiran training dan nilai kuis ikut dihitung di KPI kru.',
        ] }],
    ],
  },
};

const CELL = 'border border-slate-300 p-2.5 text-left align-top';

function Part({ block }: { block: Block }) {
  if ('text' in block) return <p>{block.text}</p>;
  if ('list' in block) {
    const List = block.bullet ? 'ul' : 'ol';
    return <List className={`${block.bullet ? 'list-disc' : 'list-decimal'} space-y-1.5 pl-6`}>{block.list.map((t) => <li key={t}>{t}</li>)}</List>;
  }
  const [head, ...rows] = block.table;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead><tr>{head.map((h) => <th key={h} scope="col" className={`${CELL} bg-orange-100 font-semibold`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.join()}>{r.map((c, i) => <td key={i} className={CELL}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export default function HrSop({ doc, onClose }: { doc: HrSopId; onClose: () => void }) {
  const sop = SOPS[doc];
  const date = sop.date ?? '25 Desember 2026';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-5">
      <div role="dialog" aria-modal="true" aria-label={sop.title} data-sop-paper data-title={`${doc} ${sop.title}`} className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-lg bg-white p-5 text-slate-900 shadow-xl sm:p-8">
        {/* Ukuran huruf di pembungkus dalam: printSop mengganti kelas pembungkus luar */}
        <div className="space-y-5 text-sm leading-relaxed">
        <div className="relative">
          <button type="button" onClick={onClose} aria-label="Tutup" className="absolute right-2 top-2 z-10 rounded-md bg-white p-2 text-slate-700 hover:bg-slate-100">
            <X className="h-5 w-5" aria-hidden />
          </button>
          <img src="/kop-surat-barokah.jpg" alt="Kop surat Barokah Grup" className="block h-auto w-full" />
        </div>
        <header>
          <p className="font-semibold text-orange-800">{doc}, berlaku {date}</p>
          <h2 className="text-2xl font-bold">{sop.title}</h2>
          <p>{sop.lead}</p>
        </header>
        {sop.parts.map(([title, ...blocks], i) => (
          <section key={title} className="space-y-2.5">
            <h3 className="text-base font-bold">{i + 1}. {title}</h3>
            {blocks.map((b, n) => <Part key={n} block={b} />)}
          </section>
        ))}
        <Approval date={date} />
        <div data-sop-footer className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <button type="button" onClick={onClose} className="btn btn-ghost">Tutup</button>
          <button type="button" onClick={printSop} className="btn btn-primary"><Printer className="h-4 w-4" aria-hidden /> Cetak / simpan PDF</button>
        </div>
        </div>
      </div>
    </div>
  );
}
