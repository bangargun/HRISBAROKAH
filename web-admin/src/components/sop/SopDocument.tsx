'use client';

import React from 'react';
import {
  Clock,
  Wallet,
  ShieldAlert,
  XCircle,
  AlertTriangle,
  Download,
  Calendar,
  X,
  ShieldCheck,
  Printer,
} from 'lucide-react';

/** Naskah SOP resmi Barokah Grup yang bisa dibuka dari Pustaka SOP dan menu Persetujuan. */
export type SopDocId = 'SOP-HR-001' | 'SOP-HR-003' | 'SOP-HR-004' | 'SOP-HR-005' | 'SOP-HR-007' | 'SOP-HR-006' | 'SOP-HR-008';

export const OFFICIAL_SOP_IDS: SopDocId[] = ['SOP-HR-001', 'SOP-HR-003', 'SOP-HR-004', 'SOP-HR-005', 'SOP-HR-007', 'SOP-HR-006', 'SOP-HR-008'];

export default function SopDocument({
  doc,
  onClose,
  onNavigate,
  showToast,
}: {
  doc: SopDocId;
  onClose: () => void;
  /** Tombol "buka menu terkait" di naskah: menutup naskah lalu pindah menu */
  onNavigate: (menu: string) => void;
  showToast: (msg: string) => void;
}) {
  switch (doc) {
    case 'SOP-HR-001':
      return (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-lg max-w-3xl w-full p-6 sm:p-8 shadow-xl space-y-6 max-h-[92vh] overflow-y-auto border border-slate-200 font-sans text-slate-900">
            {/* Header / Kop Surat Resmi Barokah Grup */}
            <div className="relative mb-3">
              <button
                onClick={() => onClose()}
                className="absolute right-2 top-2 p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl z-10 transition bg-white/80 shadow-xs"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="rounded-xl overflow-hidden shadow-xs border border-amber-200/60 bg-white">
                <img
                  src="/kop-surat-barokah.jpg"
                  alt="Kop Surat Resmi Barokah Grup"
                  className="w-full h-auto object-contain block"
                />
              </div>
            </div>

            {/* Document Metadata Bar */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs">
              <div>
                <p className="font-bold text-slate-900">
                  No : <span className="font-mono text-amber-700">001/V/2025/ADM-APS</span>
                </p>
                <p className="font-bold text-slate-900 mt-0.5">
                  Perihal : <span className="text-slate-800">Petunjuk Teknis Pengajuan Jatah Libur Karyawan</span>
                </p>
              </div>
              <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 px-3 py-1 rounded-full font-bold text-xs uppercase shrink-0">
                STATUS: SOP RESMI AKTIF &amp; MENGIKAT
              </span>
            </div>

            {/* Adendum Harmonisasi Regulasi 2026 */}
            <div className="bg-amber-50 p-3 rounded-xl border border-amber-300 text-xs space-y-1">
              <span className="font-semibold text-amber-900 text-xs flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Catatan Adendum Harmonisasi Barokah Group (2026):
              </span>
              <p className="text-xs text-amber-950 leading-relaxed">
                Sesuai penetapan Manajemen Barokah Group 2026: (1) Sanksi libur di Hari Libur Nasional diselaraskan menjadi <b>Denda Rp 250.000,-</b> (wajib ada konfirmasi Surat Keterangan / Pengumuman Peak Season Perusahaan); (2) Pengajuan mendadak (&lt; H-3) pada weekday dikenakan <b>Denda Rp 50.000,-</b>; (3) Kuota harian cabang diatur baku berdasarkan jumlah staf cabang: <b>&lt; 8 staf maks 1 orang</b>, dan <b>&ge; 8 staf maks 2 orang</b>; (4) Jika jatah libur habis, berlaku ketentuan pemotongan prorata (Gaji Pokok / 30) serta denda Rp 15.000/hari (staf) atau Rp 25.000/hari (leader) sesuai SOP-HR-003 &amp; SOP-HR-006.
              </p>
            </div>

            {/* Body of SOP (6 Articles) */}
            <div className="space-y-5 text-xs text-slate-800 leading-relaxed">
              {/* 1. TUJUAN */}
              <section className="space-y-1.5">
                <h4 className="font-semibold text-slate-950 text-sm uppercase">1. TUJUAN</h4>
                <p className="text-slate-700 pl-4 border-l-2 border-amber-500">
                  Petunjuk teknis ini bertujuan untuk mengatur hak dan kewajiban karyawan dalam pengambilan hari libur (off) secara tertib, adil, dan terstruktur guna menjaga kualitas kerja dan kesehatan mental karyawan, serta memastikan kelancaran operasional restoran.
                </p>
              </section>

              {/* 2. KETENTUAN UMUM */}
              <section className="space-y-2">
                <h4 className="font-semibold text-slate-950 text-sm uppercase">2. KETENTUAN UMUM</h4>
                <div className="space-y-2 pl-4">
                  <div>
                    <h5 className="font-semibold text-slate-900">2.1 Hak Jatah Off</h5>
                    <ul className="list-disc list-inside space-y-1 text-slate-700">
                      <li>Setiap karyawan memiliki hak <b>2 (dua) hari off setiap bulan</b>.</li>
                      <li>Jatah off dihitung dari tanggal 1 hingga akhir bulan.</li>
                    </ul>
                  </div>
                  <div>
                    <h5 className="font-semibold text-slate-900">2.2 Tenggat Waktu Penggunaan Off</h5>
                    <p className="text-slate-700">
                      Jatah off yang tidak diambil selama 2 bulan berturut-turut, maka pada <b>bulan ke-3 karyawan wajib mengambil off</b>, demi mencegah kelelahan kerja dan menurunkan stres.
                    </p>
                  </div>
                  <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                    <h5 className="font-semibold text-emerald-950">2.3 Insentif Tidak Mengambil Off</h5>
                    <p className="text-emerald-900">
                      Bila jatah off tidak digunakan dalam 1 bulan, maka karyawan mendapat insentif sebesar <b>Rp75.000 per hari</b> yang tidak diambil (<b>maks. Rp150.000 per bulan</b>).
                    </p>
                  </div>
                </div>
              </section>

              {/* 3. ATURAN PENGAMBILAN OFF */}
              <section className="space-y-2">
                <h4 className="font-semibold text-slate-950 text-sm uppercase">3. ATURAN PENGAMBILAN OFF</h4>
                <div className="space-y-2.5 pl-4">
                  <div>
                    <h5 className="font-semibold text-slate-900">3.1 Pengambilan Off Normal</h5>
                    <ul className="list-disc list-inside space-y-1 text-slate-700">
                      <li>Pengambilan off <b>hanya diperbolehkan pada weekday (Senin–Jumat)</b> dan bukan hari libur nasional.</li>
                      <li className="text-rose-700 font-semibold">
                        Jika off diambil pada weekend atau tanggal merah, tetap memotong jatah dan <b>dikenakan sanksi Rp200.000 per hari</b>.
                      </li>
                    </ul>
                  </div>
                  <div className="bg-rose-50/70 p-3 rounded-xl border border-rose-200">
                    <h5 className="font-semibold text-rose-950">3.2 Off Lebih dari 2 Hari dalam Sebulan</h5>
                    <p className="text-rose-900">
                      Jika karyawan mengambil off lebih dari 2 hari dalam satu bulan, maka akan dikenakan <b>sanksi Rp75.000 per hari tambahan</b> (berlaku kelipatan).
                    </p>
                    <p className="text-xs text-rose-800 italic mt-0.5">
                      Contoh: ambil 3 hari = kena denda Rp75.000; ambil 4 hari = kena denda Rp150.000.
                    </p>
                  </div>
                  <div className="bg-rose-50/70 p-3 rounded-xl border border-rose-200">
                    <h5 className="font-semibold text-rose-950">3.3 Off Lebih dari 2 Hari Berturut-Turut</h5>
                    <p className="text-rose-900">
                      Jika mengambil lebih dari 2 hari off berturut-turut, maka dikenakan <b>sanksi Rp100.000 per hari tambahan</b> dari hari ketiga dan seterusnya (berlaku kelipatan).
                    </p>
                    <p className="text-xs text-rose-800 italic mt-0.5">
                      Contoh: ambil 3 hari berturut = kena denda Rp100.000; ambil 4 hari = Rp200.000.
                    </p>
                  </div>
                </div>
              </section>

              {/* 4. MEKANISME PENGAJUAN OFF */}
              <section className="space-y-2">
                <h4 className="font-semibold text-slate-950 text-sm uppercase">4. MEKANISME PENGAJUAN OFF</h4>
                <div className="space-y-2.5 pl-4">
                  <div>
                    <h5 className="font-semibold text-slate-900">4.1 Format Pengajuan</h5>
                    <div className="bg-slate-100 p-2.5 rounded-lg font-mono text-xs text-slate-800 border border-slate-200">
                      <p>Dilakukan di grup WhatsApp tim dengan format:</p>
                      <p className="font-bold text-amber-900 mt-1">Nama : [Nama Lengkap]</p>
                      <p className="font-bold text-amber-900">Tanggal Libur : [Tanggal yang diajukan]</p>
                    </div>
                  </div>
                  <div>
                    <h5 className="font-semibold text-slate-900">4.2 Waktu Pengajuan &amp; Kuota Harian</h5>
                    <ul className="list-disc list-inside space-y-1 text-slate-700">
                      <li>Pengajuan <b>maksimal H-3</b> sebelum hari yang diajukan kecuali keadaan darurat.</li>
                      <li><b>Senin, Kamis, Jumat, Sabtu, Minggu:</b> maksimal <b>1 orang</b> per hari.</li>
                      <li><b>Selasa dan Rabu:</b> maksimal <b>2 orang</b> per hari.</li>
                      <li>Jika Selasa/Rabu bertepatan dengan tanggal merah, maka kuota digeser ke hari kerja setelahnya.</li>
                    </ul>
                  </div>
                  <div className="bg-amber-50 p-3 rounded-xl border border-amber-200">
                    <h5 className="font-semibold text-amber-950">4.3 Kombinasi Posisi (Guardrails Station)</h5>
                    <p className="text-amber-900 mb-1">
                      Jika 2 orang mengambil off di hari yang sama, <b>tidak boleh dari posisi yang sama</b>, seperti:
                    </p>
                    <div className="grid grid-cols-2 gap-1 font-bold text-xs text-amber-950">
                      <span>• Tidak boleh dua koki</span>
                      <span>• Tidak boleh dua kasir</span>
                      <span>• Tidak boleh dua waiters</span>
                      <span>• Tidak boleh dua PIC</span>
                    </div>
                  </div>
                </div>
              </section>

              {/* 5. PELANGGARAN DAN SANKSI */}
              <section className="space-y-2">
                <h4 className="font-semibold text-slate-950 text-sm uppercase">5. PELANGGARAN DAN SANKSI</h4>
                <div className="space-y-2 pl-4">
                  <div className="bg-rose-50 p-2.5 rounded-lg border border-rose-200">
                    <h5 className="font-semibold text-rose-950">5.1 Off Tanpa Pemberitahuan</h5>
                    <p className="text-rose-900">
                      Jika off dilakukan tanpa pemberitahuan, maka akan <b>langsung diberikan Surat Peringatan (SP) 1</b>.
                    </p>
                  </div>
                  <div className="bg-rose-100 p-2.5 rounded-lg border border-rose-300">
                    <h5 className="font-semibold text-rose-950">5.2 Off Tanpa Kabar Selama 5 Hari</h5>
                    <p className="text-rose-950 font-bold">
                      Jika dalam waktu 5 hari berturut-turut karyawan tidak ada kabar, maka akan <b>dianggap resign secara otomatis</b>.
                    </p>
                  </div>
                  <div>
                    <h5 className="font-semibold text-slate-900">5.3 Bentrok Pengajuan</h5>
                    <p className="text-slate-700">
                      Jika terjadi bentrok jadwal, prioritas diberikan kepada keperluan darurat (sakit, keluarga, dsb.). Manajemen akan memberikan keputusan akhir berdasarkan urgensi dan kebutuhan operasional.
                    </p>
                  </div>
                </div>
              </section>

              {/* 6. PENUTUP & PENGESAHAN */}
              <section className="space-y-3 pt-3 border-t border-slate-200">
                <h4 className="font-semibold text-slate-950 text-sm uppercase">6. PENUTUP</h4>
                <p className="text-slate-700 italic">
                  Petunjuk teknis ini berlaku sebagai <b>aturan resmi internal dan wajib ditaati seluruh karyawan</b>. Ketidaktahuan terhadap aturan ini bukan alasan untuk pelanggaran. Demi kenyamanan bersama, mari jaga kedisiplinan dan komunikasi yang baik.
                </p>

                {/* Tanda Tangan Resmi */}
                <div className="pt-4 flex justify-between items-end">
                  <div className="text-xs text-slate-500">
                    <p>Diterbitkan di: Kota Tebing Tinggi</p>
                    <p>Unit Usaha: Ayam Pecak 2001 Seafood</p>
                    <p className="text-emerald-700 font-bold mt-1">✓ Terverifikasi Digital di Sistem HRIS</p>
                  </div>
                  <div className="text-right space-y-1">
                    <p className="font-bold text-slate-800">Disahkan oleh:</p>
                    <div className="h-10 w-28 border-b-2 border-slate-900 flex items-center justify-center mx-auto text-slate-400 font-serif italic text-sm">
                      (Arif G. P.)
                    </div>
                    <p className="font-semibold text-slate-950 text-xs">ARIF GUNAWAN PANGGABEAN</p>
                    <p className="text-xs text-slate-600 font-medium">Manajemen Ayam Pecak 2001 Seafood</p>
                    <p className="text-xs text-slate-500 font-mono">Tanggal: 25 Mei 2025</p>
                  </div>
                </div>
              </section>
            </div>

            {/* Modal Footer Actions */}
            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-3">
              <span className="text-xs text-slate-500">
                Aturan ini telah aktif sebagai guardrail otomatis pada aplikasi Android staf.
              </span>
              <div className="flex space-x-2">
                <button
                  onClick={() => showToast('Salinan resmi PDF SOP 001/V/2025 berhasil diunduh!')}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white flex items-center space-x-1.5 shadow-sm"
                >
                  <Download className="h-3.5 w-3.5 text-amber-400" />
                  <span>Unduh Dokumen Asli (PDF)</span>
                </button>
                <button
                  onClick={() => onClose()}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800"
                >
                  Tutup Naskah SOP
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    case 'SOP-HR-003':
      return (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-lg max-w-4xl w-full p-6 sm:p-8 shadow-xl space-y-6 max-h-[92vh] overflow-y-auto border border-slate-200 font-sans text-slate-900">
            {/* Header / Kop Surat Resmi Barokah Grup */}
            <div className="relative mb-3">
              <button
                onClick={() => onClose()}
                className="absolute right-2 top-2 p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl z-10 transition bg-white/80 shadow-xs"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="rounded-xl overflow-hidden shadow-xs border border-amber-200/60 bg-white">
                <img
                  src="/kop-surat-barokah.jpg"
                  alt="Kop Surat Resmi Barokah Grup"
                  className="w-full h-auto object-contain block"
                />
              </div>
            </div>

            {/* Document Metadata Bar */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-amber-50 p-4 rounded-xl border border-amber-200 text-xs">
              <div>
                <p className="font-semibold text-slate-900 text-sm">
                  STANDARD OPERATIONAL PROCEDURE (SOP)
                </p>
                <p className="font-semibold text-amber-800 text-base">
                  JAM KERJA, JAM OPERASIONAL DAN KEHADIRAN
                </p>
                <p className="text-slate-700 font-semibold mt-0.5">
                  Unit Usaha: Ayam Bakar Surabaya, Pecel Lele Pak Haji, Ayam Pecak 2001 Seafood, dll.
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="bg-emerald-600 text-white px-3 py-1 rounded-full font-semibold text-xs uppercase shadow-xs inline-block">
                  BERLAKU: 01 APRIL 2026
                </span>
                <p className="text-xs text-slate-500 font-mono mt-1">Dokumen Asli (8 Halaman)</p>
              </div>
            </div>

            {/* Quick Navigation Pills */}
            <div className="flex flex-wrap gap-1.5 p-2 bg-slate-100 rounded-xl text-xs font-bold">
              <span className="text-slate-500 py-1 px-2">Lompat Cepat:</span>
              <a href="#sop26-bab1" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Bab 1: Jam Kerja</a>
              <a href="#sop26-bab2" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Bab 2: Jam Operasional</a>
              <a href="#sop26-bab3" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Bab 3: Off Resmi</a>
              <a href="#sop26-bab4" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Bab 4: Sakit &amp; Opname</a>
              <a href="#sop26-bab5" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Bab 5: Setengah Hari</a>
              <a href="#sop26-bab6" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Bab 6: Libur Tambahan</a>
              <a href="#sop26-bab7" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Bab 7: Integritas Absen</a>
            </div>

            {/* Body of SOP 2026 */}
            <div className="space-y-6 text-xs text-slate-800 leading-relaxed">
              
              {/* BAB 1: JAM KERJA, ISTIRAHAT & LEMBUR */}
              <section id="sop26-bab1" className="space-y-3 p-4 bg-slate-50/70 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-amber-500 text-slate-950 font-semibold px-2 py-0.5 rounded text-xs">BAB 1</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">KETENTUAN JAM KERJA, ISTIRAHAT &amp; LEMBUR</h4>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-200 text-slate-900 font-bold">
                      <tr>
                        <th className="p-2 border">Unit Usaha</th>
                        <th className="p-2 border">Kategori Hari</th>
                        <th className="p-2 border">Jam Kerja Staf</th>
                        <th className="p-2 border">Istirahat</th>
                        <th className="p-2 border">Kebijakan Lembur</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      <tr>
                        <td className="p-2 font-bold border" rowSpan={2}>Ayam Bakar Surabaya</td>
                        <td className="p-2 border">Weekday (Senin-Jumat)</td>
                        <td className="p-2 font-mono border">10.00 – 23.00 WIB</td>
                        <td className="p-2 border">2 Jam</td>
                        <td className="p-2 text-slate-500 border">Tidak ada lembur</td>
                      </tr>
                      <tr>
                        <td className="p-2 border bg-amber-50/40">Weekend &amp; Libur Nas.</td>
                        <td className="p-2 font-mono border bg-amber-50/40 font-bold text-amber-900">10.00 – 24.00 WIB</td>
                        <td className="p-2 border bg-amber-50/40">2 Jam</td>
                        <td className="p-2 border bg-amber-50/40 font-bold text-emerald-700">Lembur 1 Jam</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-bold border">Ayam Pecak 2001 Seafood</td>
                        <td className="p-2 border">Weekday &amp; Weekend / Libur Nas.</td>
                        <td className="p-2 font-mono border">10.00 – 01.00 WIB</td>
                        <td className="p-2 border">3 Jam</td>
                        <td className="p-2 font-bold text-emerald-700 border">Rp 7.000 / hari (Maks. Rp 200.000 / bln)</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-bold border">Pecel Lele Pak Haji</td>
                        <td className="p-2 border">Weekday &amp; Weekend / Libur Nas.</td>
                        <td className="p-2 font-mono border">10.00 – 01.00 WIB</td>
                        <td className="p-2 border">3 Jam</td>
                        <td className="p-2 font-bold text-emerald-700 border">Rp 7.000 / hari (Maks. Rp 200.000 / bln)</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              {/* BAB 2: JAM OPERASIONAL OUTLET */}
              <section id="sop26-bab2" className="space-y-3 p-4 bg-slate-50/70 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-amber-500 text-slate-950 font-semibold px-2 py-0.5 rounded text-xs">BAB 2</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">JAM OPERASIONAL OUTLET (BUKA, TUTUP &amp; CLOSING)</h4>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <p className="font-bold text-slate-900">Ayam Bakar Surabaya</p>
                    <p className="text-xs text-slate-600">• Weekday: Buka 11.00 - 22.00 WIB (Closing 23.00)</p>
                    <p className="text-xs text-slate-600">• Weekend: Buka 11.00 - 23.00 WIB (Closing 24.00)</p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <p className="font-bold text-slate-900">Ayam Pecak 2001 Seafood</p>
                    <p className="text-xs text-slate-600">• Setiap Hari: Buka 11.00 - 24.00 WIB</p>
                    <p className="text-xs text-amber-700 font-semibold">• Jam Closing: 01.00 WIB</p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <p className="font-bold text-slate-900">Pecel Lele Pak Haji</p>
                    <p className="text-xs text-slate-600">• Setiap Hari: Buka 11.00 - 24.00 WIB</p>
                    <p className="text-xs text-amber-700 font-semibold">• Jam Closing: 01.00 WIB</p>
                  </div>
                </div>
              </section>

              {/* BAB 3: KETENTUAN KEHADIRAN & LIBUR RESMI */}
              <section id="sop26-bab3" className="space-y-3 p-4 bg-slate-50/70 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-amber-500 text-slate-950 font-semibold px-2 py-0.5 rounded text-xs">BAB 3</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">KETENTUAN KEHADIRAN &amp; OFF RESMI (LIBUR REGULER)</h4>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                    <h5 className="font-semibold text-slate-900">Ketentuan Dasar &amp; Kuota Cabang</h5>
                    <ul className="list-disc list-inside space-y-1 text-slate-700 text-xs">
                      <li>Hak jatah libur resmi adalah <b>2 hari per bulan</b> setelah masa kerja minimal 1 bulan.</li>
                      <li>Wajib diajukan ke HRD minimal <b>H-3</b> sebelum tanggal libur. Pengajuan &lt; H-3 masuk kategori Libur Tambahan.</li>
                      <li>Outlet dengan <b>&lt; 8 staf</b>: Maksimal <b>1 orang off per hari</b>.</li>
                      <li>Outlet dengan <b>&ge; 8 staf</b>: Maksimal <b>2 orang off per hari</b> (wajib berbeda stasiun/posisi kerja).</li>
                    </ul>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                    <h5 className="font-semibold text-slate-900">Konsekuensi Pengambilan Hari</h5>
                    <div className="space-y-1.5 text-xs">
                      <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                        <span className="font-bold text-emerald-950">Weekday (Senin - Jumat):</span>
                        <p className="text-emerald-900">Gaji harian tetap dibayar penuh (tanpa sanksi denda).</p>
                      </div>
                      <div className="p-2 bg-rose-50 border border-rose-200 rounded-lg">
                        <span className="font-bold text-rose-950">Weekend (Sabtu / Minggu):</span>
                        <p className="text-rose-900">Dikenakan <b>Denda Rp 200.000,-</b> + Jatah off berkurang 1 hari.</p>
                      </div>
                      <div className="p-2 bg-rose-100 border border-rose-300 rounded-lg">
                        <span className="font-bold text-rose-950">Hari Libur Nasional:</span>
                        <p className="text-rose-950">Dikenakan <b>Denda Rp 250.000,-</b> + Jatah off berkurang 1 hari (Wajib disertai konfirmasi Surat Keterangan / Pengumuman Peak Season Perusahaan).</p>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* BAB 4: KETENTUAN SAKIT */}
              <section id="sop26-bab4" className="space-y-3 p-4 bg-slate-50/70 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-amber-500 text-slate-950 font-semibold px-2 py-0.5 rounded text-xs">BAB 4</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">KETENTUAN SAKIT (RAWAT INAP VS RAWAT JALAN)</h4>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-200 space-y-2">
                    <h5 className="font-semibold text-emerald-950">Sakit Rawat Inap (Opname RS)</h5>
                    <div className="space-y-1 text-xs text-emerald-900">
                      <p className="font-bold">• Rawat Inap &le; 3 Hari (Surat RS Resmi):</p>
                      <ul className="list-disc list-inside pl-2 space-y-0.5">
                        <li>Gaji Pokok / Upah Harian: <b>TETAP DAPAT (100%)</b></li>
                        <li className="text-rose-800 font-semibold">Uang Makan: <b>TIDAK DAPAT (Rp 0)</b></li>
                        <li className="text-rose-800 font-semibold">Uang Lembur: <b>TIDAK DAPAT (Rp 0)</b></li>
                        <li>Sanksi Denda: <b>TIDAK ADA SANKSI</b></li>
                      </ul>
                      <p className="font-bold pt-1">• Rawat Inap &gt; 3 Hari (Hari ke-4 dst):</p>
                      <p className="pl-2">Gaji pokok harian, uang makan, dan uang lembur tidak dibayar (unpaid, tanpa sanksi denda).</p>
                    </div>
                  </div>

                  <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200 space-y-2">
                    <h5 className="font-semibold text-amber-950">Sakit Rawat Jalan (Klinik/Puskesmas)</h5>
                    <div className="space-y-1.5 text-xs text-slate-700">
                      <p>• <b>Klaim Upah</b>: Sakit rawat jalan tidak mendapatkan upah harian/prorata, uang makan &amp; lembur (unpaid).</p>
                      <div className="p-2 bg-white rounded border border-amber-200">
                        <p className="font-bold text-slate-900">• Sakit di Weekend / Libur Nasional:</p>
                        <p className="text-emerald-700">✓ <b>Dengan Surat Dokter</b>: Tanpa gaji/makan/lembur, <b>TIDAK ADA DENDA</b>.</p>
                        <p className="text-rose-700 font-bold">✗ <b>TANPA Surat Dokter</b>: Tanpa gaji/makan/lembur + <b>DENDA Rp 50.000,-</b>.</p>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* BAB 5: MASUK SETENGAH HARI */}
              <section id="sop26-bab5" className="space-y-3 p-4 bg-slate-50/70 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-amber-500 text-slate-950 font-semibold px-2 py-0.5 rounded text-xs">BAB 5</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">KETENTUAN MASUK SETENGAH HARI (PARSIAL)</h4>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-200 text-slate-900 font-bold">
                      <tr>
                        <th className="p-2 border">Durasi Kehadiran</th>
                        <th className="p-2 border">Kategori Hari</th>
                        <th className="p-2 border">Hak Karyawan</th>
                        <th className="p-2 border">Sanksi &amp; Konsekuensi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      <tr>
                        <td className="p-2 font-bold border" rowSpan={2}>&gt; 50% Jam Kerja</td>
                        <td className="p-2 border">Weekday</td>
                        <td className="p-2 font-bold text-emerald-700 border">Mendapat Gaji Harian</td>
                        <td className="p-2 text-slate-500 border">Tidak dapat uang makan &amp; lembur</td>
                      </tr>
                      <tr>
                        <td className="p-2 border">Weekend / Libur Nas.</td>
                        <td className="p-2 text-slate-500 border">Tidak dapat gaji, makan &amp; lembur</td>
                        <td className="p-2 text-emerald-700 border">Tanpa denda tambahan</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-bold border" rowSpan={2}>25% - 50% Jam Kerja</td>
                        <td className="p-2 border">Weekday</td>
                        <td className="p-2 text-slate-500 border">Tidak dapat gaji, makan &amp; lembur</td>
                        <td className="p-2 text-emerald-700 border">Tanpa denda tambahan</td>
                      </tr>
                      <tr>
                        <td className="p-2 border bg-rose-50/40">Weekend / Libur Nas.</td>
                        <td className="p-2 border bg-rose-50/40 text-slate-500">Tidak dapat gaji, makan &amp; lembur</td>
                        <td className="p-2 border bg-rose-50/40 font-bold text-rose-700">Denda Rp 100.000,-</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-bold border" rowSpan={2}>&lt; 25% Jam Kerja</td>
                        <td className="p-2 border bg-rose-100/50">Weekday</td>
                        <td className="p-2 font-bold text-rose-900 border bg-rose-100/50">Dianggap Tidak Masuk Kerja</td>
                        <td className="p-2 border bg-rose-100/50 font-bold text-rose-800">SP1 (Surat Peringatan 1)</td>
                      </tr>
                      <tr>
                        <td className="p-2 border bg-rose-200/50">Weekend / Libur Nas.</td>
                        <td className="p-2 font-bold text-rose-900 border bg-rose-200/50">Dianggap Tidak Masuk Kerja</td>
                        <td className="p-2 border bg-rose-200/50 font-bold text-rose-900">SP1 + Denda Rp 200.000,-</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              {/* BAB 6: LIBUR TAMBAHAN & DISPENSASI */}
              <section id="sop26-bab6" className="space-y-3 p-4 bg-slate-50/70 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-amber-500 text-slate-950 font-semibold px-2 py-0.5 rounded text-xs">BAB 6</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">LIBUR TAMBAHAN (DI LUAR JATAH OFF) &amp; DISPENSASI</h4>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1.5">
                    <p className="font-bold text-slate-900">Pengajuan Mendadak (&lt; H-3)</p>
                    <p className="text-slate-600">
                      Jika jatah off bulanan masih ada namun diajukan &lt; H-3 pada hari kerja (weekday) dengan alasan disetujui atasan/HRD, maka jatah off berkurang 1 hari dan dikenakan <b>Denda Rp 50.000,-</b>.
                    </p>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1.5">
                    <p className="font-bold text-slate-900">Jatah Off Habis (Maks. 3 Hari dengan Izin HRD)</p>
                    <p className="text-slate-600">
                      Tidak mendapatkan gaji harian (dipotong prorata Gaji Pokok / 30 sesuai SOP-HR-006), tidak dapat uang makan, dan tidak dapat uang lembur, serta dikenakan sanksi denda per hari:
                    </p>
                    <ul className="list-disc list-inside text-rose-800 font-semibold space-y-0.5">
                      <li>Tingkat Leader (Kepala Cabang/Produksi/Layanan): <b>Denda Rp 25.000 / hari</b></li>
                      <li>Tingkat Karyawan / Staf: <b>Denda Rp 15.000 / hari</b></li>
                    </ul>
                  </div>
                </div>

                <div className="p-2.5 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-900">
                  <b>Dispensasi Alasan Tertentu:</b> Libur keperluan darurat keluarga, pernikahan, atau kedukaan yang telah disetujui HRD secara resmi <b>TIDAK DIKENAKAN SANKSI DENDA</b>.
                </div>
              </section>

              {/* BAB 7: INTEGRITAS ABSENSI & KEDISIPLINAN */}
              <section id="sop26-bab7" className="space-y-3 p-4 bg-slate-50/70 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-amber-500 text-slate-950 font-semibold px-2 py-0.5 rounded text-xs">BAB 7</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">INTEGRITAS ABSENSI &amp; SANKSI INDISIPLINER</h4>
                </div>

                <div className="space-y-2 text-xs text-slate-700">
                  <p>1. Seluruh karyawan wajib melakukan absensi masuk dan absensi pulang melalui sistem biometrik/aplikasi HRIS sesuai jam kerja.</p>
                  <p>2. Karyawan yang tidak melakukan absensi dianggap belum hadir sampai diverifikasi oleh atasan langsung.</p>
                  <p className="text-rose-700 font-bold">
                    3. Pelanggaran manipulasi absensi (titip absen, memalsukan data lokasi GPS/kamera) dikategorikan sebagai pelanggaran berat dan dikenakan sanksi SP3 atau Pemutusan Hubungan Kerja (PHK).
                  </p>
                  <p className="text-rose-800 font-semibold">
                    4. Tidak masuk kerja tanpa keterangan / tanpa kabar: 1 hari dikenakan SP1; 5 hari berturut-turut tanpa kabar dianggap mengundurkan diri secara sepihak (Auto-Resign).
                  </p>
                </div>
              </section>

              {/* PENGESAHAN DOKUMEN */}
              <section className="pt-4 border-t-2 border-slate-900 flex flex-col sm:flex-row justify-between items-end gap-4">
                <div className="text-xs text-slate-500 space-y-0.5">
                  <p className="font-bold text-slate-700">Ditetapkan di: Kota Tebing Tinggi</p>
                  <p>Berlaku Efektif: <b>01 April 2026</b></p>
                  <p className="text-emerald-700 font-bold">✓ Terkoneksi Otomatis ke Payroll, Roster &amp; Kru App</p>
                </div>

                <div className="text-right space-y-1">
                  <p className="font-bold text-slate-800 text-xs">Disahkan oleh:</p>
                  <div className="h-12 w-32 border-b-2 border-slate-900 flex items-center justify-center mx-auto text-slate-400 font-serif italic text-sm">
                    (Direksi)
                  </div>
                  <p className="font-semibold text-slate-950 text-xs">DIREKSI &amp; MANAJEMEN HRD</p>
                  <p className="text-xs text-slate-600 font-semibold uppercase">BAROKAH GRUP INDONESIA</p>
                  <p className="text-xs text-slate-400 font-mono">Verifikasi Hash Digital: BG-SOP-2026-04-VALID</p>
                </div>
              </section>
            </div>

            {/* Modal Footer Actions */}
            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-3">
              <span className="text-xs text-slate-500">
                Formula denda &amp; kuota SOP ini aktif secara real-time di seluruh sistem HRIS.
              </span>
              <div className="flex space-x-2">
                <button
                  onClick={() => showToast('Salinan resmi PDF SOP Barokah Grup (01 April 2026) siap dicetak!')}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white flex items-center space-x-1.5 shadow-sm"
                >
                  <Download className="h-3.5 w-3.5 text-amber-400" />
                  <span>Cetak / Unduh PDF</span>
                </button>
                <button
                  onClick={() => onClose()}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800"
                >
                  Tutup Naskah SOP
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    case 'SOP-HR-004':
      return (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-lg max-w-4xl w-full p-6 sm:p-8 shadow-xl space-y-6 max-h-[92vh] overflow-y-auto border border-slate-200 font-sans text-slate-900">
            {/* Header / Kop Surat Resmi Barokah Grup */}
            <div className="relative mb-3">
              <button
                onClick={() => onClose()}
                className="absolute right-2 top-2 p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl z-10 transition bg-white/80 shadow-xs"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="rounded-xl overflow-hidden shadow-xs border border-amber-200/60 bg-white">
                <img
                  src="/kop-surat-barokah.jpg"
                  alt="Kop Surat Resmi Barokah Grup"
                  className="w-full h-auto object-contain block"
                />
              </div>
            </div>

            {/* Document Metadata Bar */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-amber-50 p-4 rounded-xl border border-amber-200 text-xs">
              <div>
                <p className="font-semibold text-slate-900 text-sm">
                  STANDARD OPERATIONAL PROCEDURE (SOP)
                </p>
                <p className="font-semibold text-amber-900 text-base">
                  SKEMA PENGGAJIAN KARYAWAN BARU (ONBOARDING PAYROLL 3 BULAN PERTAMA)
                </p>
                <p className="text-slate-600 font-mono text-xs mt-0.5">
                  Nomor Dokumen: <span className="font-bold text-amber-800">004/HR-PAY/2026/BAROKAH</span> | Klasifikasi: Operasional HRD &amp; Payroll
                </p>
                <p className="text-slate-700 font-semibold mt-0.5">
                  Unit Usaha: Ayam Bakar Surabaya, Pecel Lele Pak Haji, Ayam Pecak 2001 Seafood, &amp; Seluruh Kitchen Pusat.
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="bg-amber-600 text-white px-3 py-1 rounded-full font-semibold text-xs uppercase shadow-xs inline-block">
                  BERLAKU: 21 OKTOBER 2026
                </span>
                <p className="text-xs text-slate-500 font-mono mt-1">Dokumen Resmi Acuan HRIS</p>
              </div>
            </div>

            {/* Quick Navigation Pills */}
            <div className="flex flex-wrap gap-1.5 p-2 bg-slate-100 rounded-xl text-xs font-bold">
              <span className="text-slate-500 py-1 px-2">Lompat Cepat:</span>
              <a href="#sop-onb-pasal1" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 1: Siklus Standar Resto</a>
              <a href="#sop-onb-pasal2" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 2: Skema 3 Tahap Onboarding</a>
              <a href="#sop-onb-pasal3" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 3: Tabel Simulasi Real</a>
              <a href="#sop-onb-pasal4" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 4: Formula Prorata &amp; Kasbon</a>
              <a href="#sop-onb-pasal5" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 5: Komponen &amp; Insentif KPI</a>
              <a href="#sop-onb-pengesahan" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Lembar Pengesahan</a>
            </div>

            {/* Body of SOP Onboarding Payroll */}
            <div className="space-y-6 text-xs text-slate-800 leading-relaxed">
              
              {/* PASAL 1: SIKLUS PENGGAJIAN STANDAR RESTORAN */}
              <section id="sop-onb-pasal1" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-amber-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 1</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">SIKLUS PENGGAJIAN STANDAR RESTORAN (ACUAN UTAMA)</h4>
                </div>

                <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3 text-slate-800 space-y-2">
                  <p className="font-semibold text-amber-950">
                    Sesuai dengan ketetapan SOP Penggajian Barokah Resto Group sebelumnya:
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="bg-white p-3 rounded-lg border border-amber-300 shadow-xs">
                      <div className="flex items-center space-x-1.5 text-amber-800 font-semibold text-xs mb-1">
                        <Clock className="h-4 w-4" />
                        <span>1.1. Periode Tutup Buku (Cut-Off) Operasional</span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        Periode tutup buku (cut-off) operasional restoran dihitung dari <strong>tanggal 6 bulan sebelumnya sampai dengan tanggal 5 bulan berjalan</strong>.
                      </p>
                      <span className="inline-block mt-2 text-xs font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-bold">
                        Contoh: 06 Juni s/d 05 Juli
                      </span>
                    </div>

                    <div className="bg-white p-3 rounded-lg border border-amber-300 shadow-xs">
                      <div className="flex items-center space-x-1.5 text-emerald-800 font-semibold text-xs mb-1">
                        <Wallet className="h-4 w-4" />
                        <span>1.2. Pembayaran Gaji Serentak (Payday)</span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        Pembayaran gaji (payday) seluruh outlet dilaksanakan <strong>serentak pada tanggal 10</strong> setiap bulannya melalui transfer rekening bank karyawan.
                      </p>
                      <span className="inline-block mt-2 text-xs font-mono bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded font-bold border border-emerald-200">
                        Cair: Tanggal 10 Setiap Bulan
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 italic pt-1">
                    * Ketentuan ini mengikat untuk seluruh staf dan kru restoran yang telah melewati masa penyesuaian onboarding.
                  </p>
                </div>
              </section>

              {/* PASAL 2: KETENTUAN PENGGAJIAN KARYAWAN BARU */}
              <section id="sop-onb-pasal2" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-amber-500 text-slate-950 font-semibold px-2 py-0.5 rounded text-xs">PASAL 2</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">KETENTUAN PENGGAJIAN KARYAWAN BARU (SKEMA 3 BULAN PERTAMA)</h4>
                </div>

                <p className="text-xs text-slate-700">
                  Untuk menjaga keadilan hak keringat kru baru sekaligus menyelaraskan catatan pembukuan akuntansi outlet, diberlakukan 3 tahapan penyesuaian penggajian:
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* BULAN 1 */}
                  <div className="p-3.5 bg-white rounded-xl border-2 border-sky-200 shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="bg-ink-800 text-white text-xs font-semibold px-2 py-0.5 rounded">TAHAP 1</span>
                      <span className="text-xs font-semibold text-sky-700">BULAN KE-1</span>
                    </div>
                    <h5 className="font-bold text-slate-900 text-xs">Gaji Pertama (Genap 1 Bulan Bekerja)</h5>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Karyawan yang baru bergabung akan mendapatkan gaji setelah <strong>genap 1 (satu) bulan bekerja</strong>.
                    </p>
                    <div className="bg-sky-50 p-2 rounded-lg text-xs space-y-1 border border-sky-100">
                      <p className="font-bold text-sky-900">• Status: GAJI FULL (100%)</p>
                      <p className="text-slate-600">• Diberikan tepat 1 bulan sejak mulai bergabung.</p>
                      <p className="text-slate-600">• Contoh: Masuk 10 Mei → Gajian di 10 Juni.</p>
                    </div>
                  </div>

                  {/* BULAN 2 */}
                  <div className="p-3.5 bg-white rounded-xl border-2 border-amber-300 shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="bg-amber-600 text-white text-xs font-semibold px-2 py-0.5 rounded">TAHAP 2</span>
                      <span className="text-xs font-semibold text-amber-800">BULAN KE-2</span>
                    </div>
                    <h5 className="font-bold text-slate-900 text-xs">Penyesuaian Gaji (Penyelarasan Cut-Off)</h5>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Dihitung dari tanggal selesai bulan pertama hingga tanggal tutup buku restoran (tanggal 5).
                    </p>
                    <div className="bg-amber-50 p-2 rounded-lg text-xs space-y-1 border border-amber-200">
                      <p className="font-bold text-amber-900">• Status: GAJI PRORATA PENYESUAIAN</p>
                      <p className="text-slate-600">• Periode: Tgl 10 s/d Tgl 5 bulan berikutnya.</p>
                      <p className="text-slate-600">• Gajian dibayarkan serentak tgl 10.</p>
                    </div>
                  </div>

                  {/* BULAN 3 */}
                  <div className="p-3.5 bg-white rounded-xl border-2 border-emerald-300 shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="bg-emerald-600 text-white text-xs font-semibold px-2 py-0.5 rounded">TAHAP 3</span>
                      <span className="text-xs font-semibold text-emerald-800">BULAN KE-3 DST</span>
                    </div>
                    <h5 className="font-bold text-slate-900 text-xs">Siklus Reguler Penuh Restoran</h5>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Mulai bulan ketiga dan seterusnya, karyawan sudah 100% mengikuti siklus operasional restoran.
                    </p>
                    <div className="bg-emerald-50 p-2 rounded-lg text-xs space-y-1 border border-emerald-200">
                      <p className="font-bold text-emerald-900">• Status: GAJI FULL REGULER (100%)</p>
                      <p className="text-slate-600">• Periode: Tgl 6 s/d Tgl 5 bulan berjalan.</p>
                      <p className="text-slate-600">• Gajian serentak tgl 10 setiap bulan.</p>
                    </div>
                  </div>
                </div>
              </section>

              {/* PASAL 3: TABEL SIMULASI OPERASIONAL NYATA */}
              <section id="sop-onb-pasal3" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-amber-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 3</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">SIMULASI OPERASIONAL KASUS NYATA (MASUK TANGGAL 10 MEI)</h4>
                </div>

                <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-950 flex items-center space-x-2">
                  <AlertTriangle className="h-4 w-4 text-sky-600 shrink-0" />
                  <span>
                    <strong>Studi Kasus Resmi:</strong> Karyawan baru <strong>Budi Santoso (Cook Kitchen)</strong> bergabung dan mulai aktif bekerja pada tanggal <strong>10 Mei (10 Bulan 5)</strong>.
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-900 text-amber-300 font-bold">
                      <tr>
                        <th className="p-2.5 border border-slate-700">Tahapan Penggajian</th>
                        <th className="p-2.5 border border-slate-700">Rentang Tanggal Kerja</th>
                        <th className="p-2.5 border border-slate-700">Tutup Buku (Cut-Off)</th>
                        <th className="p-2.5 border border-slate-700">Tanggal Gajian (Payday)</th>
                        <th className="p-2.5 border border-slate-700">Nominal / Hak Gaji</th>
                        <th className="p-2.5 border border-slate-700">Dasar Ketetapan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      <tr className="hover:bg-sky-50/40">
                        <td className="p-2.5 font-bold text-sky-900 border">
                          <span className="px-2 py-0.5 bg-sky-100 rounded text-xs font-semibold mr-1">Bulan 1</span>
                          Gaji Awal Kerja
                        </td>
                        <td className="p-2.5 font-mono border">10 Mei – 09 Juni</td>
                        <td className="p-2.5 text-slate-600 border">09 Juni (Genap 1 Bln)</td>
                        <td className="p-2.5 font-bold text-sky-700 border">10 Juni (10 Bulan 6)</td>
                        <td className="p-2.5 font-semibold text-sky-800 border bg-sky-50/30">
                          GAJI FULL (100%)
                        </td>
                        <td className="p-2.5 text-slate-600 border text-xs">
                          Hak penuh setelah genap menyelesaikan 30 hari kalender kerja awal.
                        </td>
                      </tr>

                      <tr className="hover:bg-amber-50/40">
                        <td className="p-2.5 font-bold text-amber-900 border">
                          <span className="px-2 py-0.5 bg-amber-100 rounded text-xs font-semibold mr-1">Bulan 2</span>
                          Penyesuaian Gaji
                        </td>
                        <td className="p-2.5 font-mono border font-semibold text-amber-900">10 Juni – 05 Juli</td>
                        <td className="p-2.5 font-bold text-slate-900 border">05 Juli (Tutup Buku Resto)</td>
                        <td className="p-2.5 font-bold text-amber-700 border">10 Juli</td>
                        <td className="p-2.5 font-semibold text-amber-900 border bg-amber-50/50">
                          PRORATA PENYESUAIAN
                        </td>
                        <td className="p-2.5 text-slate-600 border text-xs">
                          Penyelarasan tanggal kerja agar menyatu dengan tutup buku serentak restoran (tgl 5).
                        </td>
                      </tr>

                      <tr className="hover:bg-emerald-50/40">
                        <td className="p-2.5 font-bold text-emerald-900 border">
                          <span className="px-2 py-0.5 bg-emerald-100 rounded text-xs font-semibold mr-1">Bulan 3</span>
                          Gaji Reguler Penuh
                        </td>
                        <td className="p-2.5 font-mono border font-semibold text-emerald-900">06 Juli – 05 Agustus</td>
                        <td className="p-2.5 font-bold text-slate-900 border">05 Agustus (Tutup Buku Resto)</td>
                        <td className="p-2.5 font-bold text-emerald-700 border">10 Agustus</td>
                        <td className="p-2.5 font-semibold text-emerald-800 border bg-emerald-50/50">
                          GAJI FULL (100%)
                        </td>
                        <td className="p-2.5 text-slate-600 border text-xs">
                          100% mengikuti siklus standar restoran seterusnya (cut-off 6-5, cair tgl 10).
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              {/* PASAL 4: FORMULA PERHITUNGAN PRORATA & ATURAN KASBON */}
              <section id="sop-onb-pasal4" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-amber-500 text-slate-950 font-semibold px-2 py-0.5 rounded text-xs">PASAL 4</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">FORMULA PRORATA BULAN KEDUA &amp; PEMBATASAN KASBON</h4>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                    <h5 className="font-bold text-slate-900 text-xs">4.1. Formula Perhitungan Prorata Bulan 2:</h5>
                    <div className="p-2.5 bg-slate-900 text-amber-300 font-mono text-xs rounded-lg">
                      Gaji Bulan 2 = (Jumlah Hari Kerja Riil / Hari Kerja Standar) × (Gaji Pokok + Tunjangan Tetap)
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Hari kerja riil dihitung dari tanggal 10 Juni sampai dengan 5 Juli (dikurangi hari libur resmi mingguan). Tunjangan kehadiran dan transport dihitung berdasarkan absensi clock-in aktual.
                    </p>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-rose-200 space-y-2">
                    <h5 className="font-bold text-rose-900 text-xs flex items-center space-x-1">
                      <ShieldCheck className="h-4 w-4 text-rose-600" />
                      <span>4.2. Kebijakan Kasbon Karyawan Baru (SOP-HR-002):</span>
                    </h5>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      Sesuai Pedoman Kasbon Restoran (SOP-HR-002), karyawan baru yang <strong>belum genap 3 (tiga) bulan bekerja</strong> atau masih berada dalam skema penyesuaian gaji <strong>TIDAK DIPERBOLEHKAN</strong> mengajukan pinjaman kasbon.
                    </p>
                    <p className="text-xs text-rose-700 font-semibold">
                      * Sistem HRIS mengunci otomatis form pengajuan kasbon bagi NIK karyawan berstatus onboarding.
                    </p>
                  </div>
                </div>
              </section>

              {/* PASAL 5: KOMPONEN PAYROLL & INSENTIF KPI GRADE A */}
              <section id="sop-onb-pasal5" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-amber-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 5</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">KOMPONEN PAYROLL &amp; INSENTIF KPI GRADE A (RP 100.000)</h4>
                </div>

                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                  <p className="font-bold text-emerald-950 text-xs">
                    Insentif Prestasi Kinerja Kru Baru:
                  </p>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    Meskipun berstatus onboarding, kru baru tetap berhak menerima <strong>Insentif Prestasi Sebesar Rp 100.000</strong> yang dimasukkan langsung ke dalam kolom Payroll apabila berhasil meraih <strong>Grade A</strong> pada evaluasi bulanan:
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    <div className="bg-white p-2 rounded-lg border border-emerald-200 text-center">
                      <span className="text-xs text-slate-500 font-bold block">Disiplin Masuk</span>
                      <span className="text-xs font-semibold text-emerald-700">Bobot 30%</span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-emerald-200 text-center">
                      <span className="text-xs text-slate-500 font-bold block">Disiplin Break</span>
                      <span className="text-xs font-semibold text-emerald-700">Bobot 25%</span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-emerald-200 text-center">
                      <span className="text-xs text-slate-500 font-bold block">Survei 360° Attitude</span>
                      <span className="text-xs font-semibold text-emerald-700">Bobot 35%</span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-emerald-200 text-center">
                      <span className="text-xs text-slate-500 font-bold block">Bebas Kasbon</span>
                      <span className="text-xs font-semibold text-emerald-700">Bobot 10%</span>
                    </div>
                  </div>
                  <p className="text-xs text-emerald-800 italic pt-1">
                    * Karyawan dengan Grade B, C, dan D tidak mendapatkan insentif (Rp 0).
                  </p>
                </div>
              </section>

              {/* LEMBAR PENGESAHAN DOKUMEN RESMI */}
              <section id="sop-onb-pengesahan" className="p-4 bg-slate-50/80 rounded-xl border border-slate-200 space-y-4">
                <div className="text-center space-y-1">
                  <p className="text-xs font-medium text-slate-600">LEMBAR PENGESAHAN DIREKSI &amp; MANAJEMEN HRD</p>
                  <p className="text-xs font-semibold text-slate-900">DITETAPKAN DI JAKARTA, PADA TANGGAL 21 OKTOBER 2026</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-2">
                    <p className="text-xs font-medium text-slate-600">Disusun Oleh,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-bold text-slate-600 text-sm">Hendra Pratama</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-bold text-slate-900 text-xs">Hendra Pratama, S.E.</p>
                      <p className="text-xs text-slate-500">Head of Payroll &amp; HR Ops</p>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-2">
                    <p className="text-xs font-medium text-slate-600">Diverifikasi Oleh,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-bold text-slate-600 text-sm">dr. Siti Rahmawati</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-bold text-slate-900 text-xs">Siti Rahmawati, M.M.</p>
                      <p className="text-xs text-slate-500">General Manager HRD</p>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border-2 border-amber-300 text-center space-y-2 relative overflow-hidden bg-amber-50/20">
                    <span className="absolute top-1 right-1 text-[8px] font-semibold bg-amber-500 text-slate-950 px-1.5 py-0.5 rounded uppercase">
                      TERVERIFIKASI
                    </span>
                    <p className="text-xs font-medium text-slate-600">Disetujui &amp; Disahkan,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-semibold text-amber-900 text-sm">H. Bambang Sutrisno</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-semibold text-slate-950 text-xs">H. Bambang Sutrisno</p>
                      <p className="text-xs text-amber-800 font-bold">Managing Director - Barokah F&amp;B Group</p>
                    </div>
                  </div>
                </div>
              </section>

            </div>

            {/* Modal Footer Actions */}
            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-3">
              <span className="text-xs text-slate-500">
                Dokumen ini merupakan acuan mutlak kalkulasi sistem Payroll &amp; HRIS Barokah Grup.
              </span>
              <div className="flex space-x-2">
                <button
                  onClick={() => showToast('Salinan naskah resmi SOP Onboarding Payroll (SK: 004/HR-PAY/2026/BAROKAH) siap dicetak!')}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white flex items-center space-x-1.5 shadow-sm"
                >
                  <Download className="h-3.5 w-3.5 text-amber-400" />
                  <span>Cetak / Unduh PDF</span>
                </button>
                <button
                  onClick={() => {
                    onClose();
                    onNavigate('payroll');
                    showToast('Navigasi ke Modul Penggajian (Payroll) dengan acuan SOP Onboarding aktif!');
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center space-x-1 shadow-sm"
                >
                  <Wallet className="h-3.5 w-3.5 text-slate-950" />
                  <span>Buka Modul Penggajian</span>
                </button>
                <button
                  onClick={() => onClose()}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800"
                >
                  Tutup Naskah SOP
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    case 'SOP-HR-005':
      return (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-lg max-w-4xl w-full p-6 sm:p-8 shadow-xl space-y-6 max-h-[92vh] overflow-y-auto border border-slate-200 font-sans text-slate-900">
            {/* Header / Kop Surat Resmi Barokah Grup */}
            <div className="relative mb-3">
              <button
                onClick={() => onClose()}
                className="absolute right-2 top-2 p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl z-10 transition bg-white/80 shadow-xs"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="rounded-xl overflow-hidden shadow-xs border border-amber-200/60 bg-white">
                <img
                  src="/kop-surat-barokah.jpg"
                  alt="Kop Surat Resmi Barokah Grup"
                  className="w-full h-auto object-contain block"
                />
              </div>
            </div>

            {/* Document Metadata Bar */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-amber-50 p-4 rounded-xl border border-amber-200 text-xs">
              <div>
                <p className="font-semibold text-slate-900 text-sm">
                  STANDARD OPERATIONAL PROCEDURE (SOP)
                </p>
                <p className="font-semibold text-amber-900 text-base">
                  KETENTUAN GAJI POKOK &amp; TUNJANGAN LAMA BEKERJA (TENURE ALLOWANCE)
                </p>
                <p className="text-slate-600 font-mono text-xs mt-0.5">
                  Nomor Dokumen: <span className="font-bold text-amber-800">005/HR-PAY/2026/BAROKAH</span> | Klasifikasi: Operasional SDM &amp; Payroll
                </p>
                <p className="text-slate-700 font-semibold mt-0.5">
                  Unit Usaha: Ayam Bakar Surabaya, Pecel Lele Pak Haji, Ayam Pecak 2001 Seafood, &amp; Seluruh Kitchen Pusat.
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="bg-amber-600 text-white px-3 py-1 rounded-full font-semibold text-xs uppercase shadow-xs inline-block">
                  BERLAKU: 21 OKTOBER 2026
                </span>
                <p className="text-xs text-slate-500 font-mono mt-1">Dokumen Resmi Acuan HRIS</p>
              </div>
            </div>

            {/* Quick Navigation Pills */}
            <div className="flex flex-wrap gap-1.5 p-2 bg-slate-100 rounded-xl text-xs font-bold">
              <span className="text-slate-500 py-1 px-2">Lompat Cepat:</span>
              <a href="#sop-ten-pasal1" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 1: Gaji Pokok</a>
              <a href="#sop-ten-pasal2" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 2: Tunjangan Blok 6 Bln</a>
              <a href="#sop-ten-pasal3" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 3: Klausul +1 Bulan</a>
              <a href="#sop-ten-pasal4" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 4: Matriks Simulasi</a>
              <a href="#sop-ten-pasal5" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 5: Komponen Slip Gaji</a>
              <a href="#sop-ten-pengesahan" className="bg-white hover:bg-amber-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Lembar Pengesahan</a>
            </div>

            {/* Body of SOP Tenure Allowance */}
            <div className="space-y-6 text-xs text-slate-800 leading-relaxed">
              
              {/* PASAL 1: STRUKTUR GAJI POKOK BERDASARKAN LAMA BEKERJA */}
              <section id="sop-ten-pasal1" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-amber-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 1</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">STRUKTUR GAJI POKOK BERDASARKAN MASA KERJA (ACUAN SOP RESTO)</h4>
                </div>

                <p className="text-xs text-slate-700">
                  Mengacu pada pedoman struktur skala upah Barokah Resto Group, Gaji Pokok karyawan dibagi menjadi 2 tahap kelayakan masa kerja:
                </p>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-900 text-amber-300 font-bold">
                      <tr>
                        <th className="p-2.5 border border-slate-700">Tingkat Posisi / Divisi</th>
                        <th className="p-2.5 border border-slate-700">Masa Kerja &lt; 3 Bulan (Probation)</th>
                        <th className="p-2.5 border border-slate-700">Masa Kerja &ge; 3 Bulan (Karyawan Tetap)</th>
                        <th className="p-2.5 border border-slate-700">Kenaikan Gaji Pokok</th>
                        <th className="p-2.5 border border-slate-700">Ketentuan Evaluasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white font-mono text-xs">
                      <tr className="hover:bg-amber-50/40">
                        <td className="p-2 font-bold font-sans text-slate-900 border">KASIR / FRONT COUNTER</td>
                        <td className="p-2 border">Rp 1.000.000</td>
                        <td className="p-2 font-bold text-emerald-700 border bg-emerald-50/30">Rp 1.200.000</td>
                        <td className="p-2 text-emerald-600 font-bold border">+Rp 200.000</td>
                        <td className="p-2 font-sans text-xs text-slate-600 border">Otomatis naik setelah 90 hari kalender kerja</td>
                      </tr>
                      <tr className="hover:bg-amber-50/40">
                        <td className="p-2 font-bold font-sans text-slate-900 border">WAITERS / PRAMUSAJI</td>
                        <td className="p-2 border">Rp 1.000.000</td>
                        <td className="p-2 font-bold text-emerald-700 border bg-emerald-50/30">Rp 1.200.000</td>
                        <td className="p-2 text-emerald-600 font-bold border">+Rp 200.000</td>
                        <td className="p-2 font-sans text-xs text-slate-600 border">Otomatis naik setelah 90 hari kalender kerja</td>
                      </tr>
                      <tr className="hover:bg-amber-50/40">
                        <td className="p-2 font-bold font-sans text-slate-900 border">KOKI (WOK, GORENG, BAKAR)</td>
                        <td className="p-2 border">Rp 1.000.000</td>
                        <td className="p-2 font-bold text-emerald-700 border bg-emerald-50/30">Rp 1.200.000</td>
                        <td className="p-2 text-emerald-600 font-bold border">+Rp 200.000</td>
                        <td className="p-2 font-sans text-xs text-slate-600 border">Otomatis naik setelah 90 hari kalender kerja</td>
                      </tr>
                      <tr className="hover:bg-amber-50/40">
                        <td className="p-2 font-bold font-sans text-slate-900 border">HELPER PERSIAPAN DAPUR</td>
                        <td className="p-2 border">Rp 1.000.000</td>
                        <td className="p-2 font-bold text-emerald-700 border bg-emerald-50/30">Rp 1.200.000</td>
                        <td className="p-2 text-emerald-600 font-bold border">+Rp 200.000</td>
                        <td className="p-2 font-sans text-xs text-slate-600 border">Otomatis naik setelah 90 hari kalender kerja</td>
                      </tr>
                      <tr className="hover:bg-amber-50/40">
                        <td className="p-2 font-bold font-sans text-slate-900 border">KEPALA PRODUKSI / HEAD COOK</td>
                        <td className="p-2 border">Rp 1.000.000</td>
                        <td className="p-2 font-bold text-emerald-700 border bg-emerald-50/30">Rp 1.200.000</td>
                        <td className="p-2 text-emerald-600 font-bold border">+Rp 200.000</td>
                        <td className="p-2 font-sans text-xs text-slate-600 border">Otomatis naik setelah 90 hari kalender kerja</td>
                      </tr>
                      <tr className="hover:bg-amber-50/40">
                        <td className="p-2 font-bold font-sans text-slate-900 border">KEPALA CABANG (STORE MANAGER)</td>
                        <td className="p-2 border">Rp 1.500.000</td>
                        <td className="p-2 font-bold text-emerald-700 border bg-emerald-50/30">Rp 1.700.000</td>
                        <td className="p-2 text-emerald-600 font-bold border">+Rp 200.000</td>
                        <td className="p-2 font-sans text-xs text-slate-600 border">Evaluasi KPI &amp; omzet target outlet</td>
                      </tr>
                      <tr className="hover:bg-amber-50/40">
                        <td className="p-2 font-bold font-sans text-slate-900 border">ASISTEN SUPERVISOR</td>
                        <td className="p-2 border">Rp 1.900.000</td>
                        <td className="p-2 font-bold text-emerald-700 border bg-emerald-50/30">Rp 2.100.000</td>
                        <td className="p-2 text-emerald-600 font-bold border">+Rp 200.000</td>
                        <td className="p-2 font-sans text-xs text-slate-600 border">Evaluasi leadership &amp; audit operasional</td>
                      </tr>
                      <tr className="hover:bg-amber-50/40">
                        <td className="p-2 font-bold font-sans text-slate-900 border">SUPERVISOR AREA</td>
                        <td className="p-2 border">Rp 2.400.000</td>
                        <td className="p-2 font-bold text-emerald-700 border bg-emerald-50/30">Rp 2.700.000</td>
                        <td className="p-2 text-emerald-600 font-bold border">+Rp 300.000</td>
                        <td className="p-2 font-sans text-xs text-slate-600 border">SK Resmi Direksi Barokah Group</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              {/* PASAL 2: SKEMA TUNJANGAN LAMA BEKERJA (BLOK 6 BULANAN) */}
              <section id="sop-ten-pasal2" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-amber-500 text-slate-950 font-semibold px-2 py-0.5 rounded text-xs">PASAL 2</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">SKEMA TUNJANGAN LAMA BEKERJA DALAM BLOK 6 BULAN</h4>
                </div>

                <p className="text-xs text-slate-700">
                  Sebagai wujud apresiasi atas kesetiaan, dedikasi, dan loyalitas karyawan di lingkungan Barokah Resto Group, diberikan <strong>Tunjangan Lama Bekerja (Tenure Allowance)</strong> dengan skema blok interval 6 bulanan:
                </p>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-1.5 shadow-2xs">
                    <span className="text-xs font-medium text-slate-600 block">Tahap Awal</span>
                    <h5 className="font-semibold text-slate-900 text-xs">Bulan 1 s/d 6</h5>
                    <p className="text-xl font-semibold text-slate-500 tabular-nums">Rp 0</p>
                    <p className="text-xs text-slate-500 leading-tight">Masa pengenalan kultur, training SOP, dan stabilisasi jam kerja.</p>
                  </div>

                  <div className="p-3.5 bg-white rounded-xl border-2 border-amber-300 space-y-1.5 shadow-xs bg-amber-50/20">
                    <span className="text-xs font-semibold text-amber-800 uppercase block">Periode ke-1</span>
                    <h5 className="font-semibold text-slate-900 text-xs">Bulan 7 s/d 12</h5>
                    <p className="text-xl font-semibold text-amber-700 font-mono">Rp 100.000</p>
                    <p className="text-xs text-slate-600 leading-tight">Tambahan pertama sebesar Rp 100.000/bln pasca genap 6 bulan bekerja.</p>
                  </div>

                  <div className="p-3.5 bg-white rounded-xl border-2 border-emerald-300 space-y-1.5 shadow-xs bg-emerald-50/20">
                    <span className="text-xs font-semibold text-emerald-800 uppercase block">Periode ke-2</span>
                    <h5 className="font-semibold text-slate-900 text-xs">Bulan 13 s/d 18</h5>
                    <p className="text-xl font-semibold text-emerald-700 font-mono">Rp 200.000</p>
                    <p className="text-xs text-slate-600 leading-tight">Tambah lagi Rp 100.000 pasca genap 1 tahun (Total Rp 200.000/bln).</p>
                  </div>

                  <div className="p-3.5 bg-white rounded-xl border-2 border-sky-300 space-y-1.5 shadow-xs bg-sky-50/20">
                    <span className="text-xs font-semibold text-sky-800 uppercase block">Periode ke-3 dst</span>
                    <h5 className="font-semibold text-slate-900 text-xs">Bulan 19 Ke Atas</h5>
                    <p className="text-xl font-semibold text-sky-700 font-mono">+ Rp 50.000</p>
                    <p className="text-xs text-slate-600 leading-tight">Setiap kelipatan 6 bulan bertambah Rp 50.000/bln secara kumulatif.</p>
                  </div>
                </div>
              </section>

              {/* PASAL 3: KLAUSUL WAKTU PENCAIRAN (+1 BULAN) */}
              <section id="sop-ten-pasal3" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-amber-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 3</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">KLAUSUL WAKTU PENCAIRAN HAK TUNJANGAN (+1 BULAN)</h4>
                </div>

                <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 text-slate-800 space-y-2">
                  <p className="font-semibold text-amber-950 text-xs">
                    Mekanisme Sinkronisasi Tutup Buku &amp; Pencairan Gaji:
                  </p>
                  <p className="text-xs leading-relaxed text-slate-700">
                    Sesuai SOP Siklus Penggajian (SOP-HR-004), operasional restoran memberlakukan cut-off dari <strong>tanggal 6 s/d tanggal 5 bulan berjalan</strong> dan pencairan serentak pada <strong>tanggal 10</strong>. Maka, pemberian tunjangan lama bekerja mengikuti prinsip <strong>+ 1 Bulan dari Usia Bekerja yang Memenuhi Syarat</strong>:
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1 text-xs">
                    <div className="p-2.5 bg-white rounded-lg border border-amber-200">
                      <p className="font-bold text-slate-900 mb-1">1. Syarat 6 Bulan Terpenuhi:</p>
                      <p className="text-slate-600 text-xs">Karyawan menuntaskan genap 6 bulan kerja di bulan ke-6. Maka hak tunjangan pertama sebesar <strong>Rp 100.000</strong> mulai dicairkan pada <strong>Bulan ke-7 s/d 12</strong>.</p>
                    </div>
                    <div className="p-2.5 bg-white rounded-lg border border-amber-200">
                      <p className="font-bold text-slate-900 mb-1">2. Syarat 12 Bulan (1 Thn) Terpenuhi:</p>
                      <p className="text-slate-600 text-xs">Karyawan menuntaskan genap 12 bulan kerja di bulan ke-12. Maka kenaikan tunjangan menjadi <strong>Rp 200.000</strong> mulai dicairkan pada <strong>Bulan ke-13 s/d 18</strong>.</p>
                    </div>
                    <div className="p-2.5 bg-white rounded-lg border border-amber-200">
                      <p className="font-bold text-slate-900 mb-1">3. Syarat 18 Bulan Terpenuhi:</p>
                      <p className="text-slate-600 text-xs">Karyawan menuntaskan genap 18 bulan kerja di bulan ke-18. Maka kenaikan tunjangan menjadi <strong>Rp 250.000</strong> mulai dicairkan pada <strong>Bulan ke-19 s/d 24</strong>.</p>
                    </div>
                  </div>
                </div>
              </section>

              {/* PASAL 4: TABEL MATRIKS SIMULASI LENGKAP 1 S/D 48 BULAN */}
              <section id="sop-ten-pasal4" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-amber-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 4</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">MATRIKS SIMULASI TUNJANGAN LAMA BEKERJA (BULAN 1 S/D 48)</h4>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-900 text-amber-300 font-bold">
                      <tr>
                        <th className="p-2.5 border border-slate-700">Rentang Bulan Masa Kerja</th>
                        <th className="p-2.5 border border-slate-700">Gaji Pokok (Kru Operasional)</th>
                        <th className="p-2.5 border border-slate-700">Tunjangan Masa Kerja</th>
                        <th className="p-2.5 border border-slate-700">Total Pokok + Tunj. Masa Kerja</th>
                        <th className="p-2.5 border border-slate-700">Keterangan Eskalasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white font-mono text-xs">
                      <tr>
                        <td className="p-2 font-sans font-bold text-slate-700 border">Bulan 1 s/d 2</td>
                        <td className="p-2 border">Rp 1.000.000</td>
                        <td className="p-2 text-slate-400 border">Rp 0</td>
                        <td className="p-2 font-bold text-slate-900 border">Rp 1.000.000</td>
                        <td className="p-2 font-sans text-xs text-slate-500 border">Masa kerja &lt; 3 bulan (Probation)</td>
                      </tr>
                      <tr className="bg-amber-50/30">
                        <td className="p-2 font-sans font-bold text-slate-800 border">Bulan 3 s/d 6</td>
                        <td className="p-2 font-bold text-emerald-700 border">Rp 1.200.000</td>
                        <td className="p-2 text-slate-400 border">Rp 0</td>
                        <td className="p-2 font-bold text-slate-900 border">Rp 1.200.000</td>
                        <td className="p-2 font-sans text-xs text-emerald-800 border">Gaji pokok naik ke Rp 1.200.000 pasca 3 bulan</td>
                      </tr>
                      <tr className="bg-amber-100/50">
                        <td className="p-2 font-sans font-bold text-amber-900 border">Bulan 7 s/d 12</td>
                        <td className="p-2 font-bold text-slate-800 border">Rp 1.200.000</td>
                        <td className="p-2 font-semibold text-amber-800 border bg-amber-100/70">+ Rp 100.000</td>
                        <td className="p-2 font-semibold text-slate-950 border">Rp 1.300.000</td>
                        <td className="p-2 font-sans text-xs text-amber-900 border">Tunjangan pertama (+1 bln setelah genap 6 bln)</td>
                      </tr>
                      <tr className="bg-emerald-50/40">
                        <td className="p-2 font-sans font-bold text-emerald-900 border">Bulan 13 s/d 18</td>
                        <td className="p-2 font-bold text-slate-800 border">Rp 1.200.000</td>
                        <td className="p-2 font-semibold text-emerald-800 border bg-emerald-100/70">+ Rp 200.000</td>
                        <td className="p-2 font-semibold text-slate-950 border">Rp 1.400.000</td>
                        <td className="p-2 font-sans text-xs text-emerald-900 border">Kenaikan kedua (+1 bln setelah genap 12 bln / 1 thn)</td>
                      </tr>
                      <tr className="bg-sky-50/40">
                        <td className="p-2 font-sans font-bold text-sky-900 border">Bulan 19 s/d 24</td>
                        <td className="p-2 font-bold text-slate-800 border">Rp 1.200.000</td>
                        <td className="p-2 font-semibold text-sky-800 border bg-sky-100/70">+ Rp 250.000</td>
                        <td className="p-2 font-semibold text-slate-950 border">Rp 1.450.000</td>
                        <td className="p-2 font-sans text-xs text-sky-900 border">Kelipatan 6 bulan: tambah Rp 50.000 kumulatif</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-sans font-bold text-slate-900 border">Bulan 25 s/d 30</td>
                        <td className="p-2 font-bold text-slate-800 border">Rp 1.200.000</td>
                        <td className="p-2 font-semibold text-slate-800 border bg-slate-100/70">+ Rp 300.000</td>
                        <td className="p-2 font-semibold text-slate-950 border">Rp 1.500.000</td>
                        <td className="p-2 font-sans text-xs text-slate-900 border">Kelipatan 6 bulan: tambah Rp 50.000 kumulatif</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-sans font-bold text-slate-900 border">Bulan 31 s/d 36</td>
                        <td className="p-2 font-bold text-slate-800 border">Rp 1.200.000</td>
                        <td className="p-2 font-semibold text-slate-800 border bg-slate-100/70">+ Rp 350.000</td>
                        <td className="p-2 font-semibold text-slate-950 border">Rp 1.550.000</td>
                        <td className="p-2 font-sans text-xs text-slate-900 border">Kelipatan 6 bulan: tambah Rp 50.000 kumulatif (3 Tahun)</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-sans font-bold text-rose-900 border">Bulan 37 s/d 42</td>
                        <td className="p-2 font-bold text-slate-800 border">Rp 1.200.000</td>
                        <td className="p-2 font-semibold text-rose-800 border bg-rose-100/70">+ Rp 400.000</td>
                        <td className="p-2 font-semibold text-slate-950 border">Rp 1.600.000</td>
                        <td className="p-2 font-sans text-xs text-rose-900 border">Kelipatan 6 bulan: tambah Rp 50.000 kumulatif</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-sans font-bold text-slate-900 border">Bulan 43 s/d 48</td>
                        <td className="p-2 font-bold text-slate-800 border">Rp 1.200.000</td>
                        <td className="p-2 font-semibold text-slate-800 border bg-slate-200">+ Rp 450.000</td>
                        <td className="p-2 font-semibold text-slate-950 border">Rp 1.650.000</td>
                        <td className="p-2 font-sans text-xs text-slate-700 border">Kelipatan 6 bulan: tambah Rp 50.000 kumulatif (4 Tahun)</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              {/* PASAL 5: INTEGRASI SISTEM PAYROLL & SLIP GAJI */}
              <section id="sop-ten-pasal5" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-amber-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 5</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">INTEGRASI MODUL PAYROLL &amp; TRANSPARANSI SLIP GAJI</h4>
                </div>

                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2 text-xs text-slate-700">
                  <p>
                    1. <strong>Tercatat Otomatis:</strong> Nilai Tunjangan Lama Bekerja dihitung secara real-time berdasarkan usia kerja resmi yang tersimpan di Master Data Karyawan HRIS.
                  </p>
                  <p>
                    2. <strong>Rincian di Slip Gaji:</strong> Komponen ini ditampilkan secara eksplisit pada rincian slip gaji bulanan karyawan dengan label <em>"Tunjangan Lama Bekerja"</em> guna menjamin transparansi hak.
                  </p>
                  <p>
                    3. <strong>Perlindungan Hak:</strong> Tunjangan ini bersifat hak pasti dan tidak dapat dipotong kecuali atas ketetapan sanksi denda resmi SOP Resto yang telah disahkan.
                  </p>
                </div>
              </section>

              {/* LEMBAR PENGESAHAN DOKUMEN RESMI */}
              <section id="sop-ten-pengesahan" className="p-4 bg-slate-50/80 rounded-xl border border-slate-200 space-y-4">
                <div className="text-center space-y-1">
                  <p className="text-xs font-medium text-slate-600">LEMBAR PENGESAHAN DIREKSI &amp; MANAJEMEN HRD</p>
                  <p className="text-xs font-semibold text-slate-900">DITETAPKAN DI JAKARTA, PADA TANGGAL 21 OKTOBER 2026</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-2">
                    <p className="text-xs font-medium text-slate-600">Disusun Oleh,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-bold text-slate-600 text-sm">Hendra Pratama</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-bold text-slate-900 text-xs">Hendra Pratama, S.E.</p>
                      <p className="text-xs text-slate-500">Head of Payroll &amp; Compensation</p>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-2">
                    <p className="text-xs font-medium text-slate-600">Diverifikasi Oleh,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-bold text-slate-600 text-sm">dr. Siti Rahmawati</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-bold text-slate-900 text-xs">Siti Rahmawati, M.M.</p>
                      <p className="text-xs text-slate-500">General Manager HRD</p>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border-2 border-amber-300 text-center space-y-2 relative overflow-hidden bg-amber-50/20">
                    <span className="absolute top-1 right-1 text-[8px] font-semibold bg-amber-500 text-slate-950 px-1.5 py-0.5 rounded uppercase">
                      TERVERIFIKASI
                    </span>
                    <p className="text-xs font-medium text-slate-600">Disetujui &amp; Disahkan,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-semibold text-amber-900 text-sm">H. Bambang Sutrisno</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-semibold text-slate-950 text-xs">H. Bambang Sutrisno</p>
                      <p className="text-xs text-amber-800 font-bold">Managing Director - Barokah F&amp;B Group</p>
                    </div>
                  </div>
                </div>
              </section>

            </div>

            {/* Modal Footer Actions */}
            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-3">
              <span className="text-xs text-slate-500">
                Dokumen ini merupakan acuan mutlak kalkulasi Tunjangan Masa Kerja pada seluruh outlet Barokah Grup.
              </span>
              <div className="flex space-x-2">
                <button
                  onClick={() => showToast('Salinan naskah resmi SOP Tunjangan Lama Bekerja (SK: 005/HR-PAY/2026/BAROKAH) siap dicetak!')}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white flex items-center space-x-1.5 shadow-sm"
                >
                  <Download className="h-3.5 w-3.5 text-amber-400" />
                  <span>Cetak / Unduh PDF</span>
                </button>
                <button
                  onClick={() => {
                    onClose();
                    onNavigate('payroll');
                    showToast('Navigasi ke Modul Penggajian (Payroll) dengan kalkulasi Tunjangan Lama Bekerja aktif!');
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center space-x-1 shadow-sm"
                >
                  <Wallet className="h-3.5 w-3.5 text-slate-950" />
                  <span>Buka Modul Penggajian</span>
                </button>
                <button
                  onClick={() => onClose()}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800"
                >
                  Tutup Naskah SOP
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    case 'SOP-HR-007':
      return (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-lg max-w-4xl w-full p-6 sm:p-8 shadow-xl space-y-6 max-h-[92vh] overflow-y-auto border border-slate-200 font-sans text-slate-900">
            {/* Header / Kop Surat Resmi Barokah Grup */}
            <div className="relative mb-3">
              <button
                onClick={() => onClose()}
                className="absolute right-2 top-2 p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl z-10 transition bg-white/80 shadow-xs"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="rounded-xl overflow-hidden shadow-xs border border-emerald-200/60 bg-white">
                <img
                  src="/kop-surat-barokah.jpg"
                  alt="Kop Surat Resmi Barokah Grup"
                  className="w-full h-auto object-contain block"
                />
              </div>
            </div>

            {/* Document Metadata Bar */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-emerald-50 p-4 rounded-xl border border-emerald-200 text-xs">
              <div>
                <p className="font-semibold text-slate-900 text-sm">
                  STANDARD OPERATIONAL PROCEDURE (SOP)
                </p>
                <p className="font-semibold text-emerald-950 text-base">
                  KETENTUAN HAK CUTI TAHUNAN BERJENJANG BERDASARKAN MASA KERJA &amp; KETENTUAN UPAH TERHITUNG
                </p>
                <p className="text-slate-600 font-mono text-xs mt-0.5">
                  Nomor Dokumen: <span className="font-bold text-emerald-800">007/HR-LEAVE/2026/BAROKAH</span> | Klasifikasi: SDM &amp; Hak Istirahat Karyawan
                </p>
                <p className="text-slate-700 font-semibold mt-0.5">
                  Unit Usaha: Ayam Bakar Surabaya, Pecel Lele Pak Haji, Ayam Pecak 2001 Seafood, &amp; Seluruh Kitchen Pusat.
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="bg-ink-800 text-white px-3 py-1 rounded-full font-semibold text-xs uppercase shadow-xs inline-block">
                  BERLAKU: 22 OKTOBER 2026
                </span>
                <p className="text-xs text-slate-500 font-mono mt-1">Dokumen Resmi Acuan HRIS &amp; PKWT</p>
              </div>
            </div>

            {/* Quick Navigation Pills */}
            <div className="flex flex-wrap gap-1.5 p-2 bg-slate-100 rounded-xl text-xs font-bold">
              <span className="text-slate-500 py-1 px-2">Lompat Cepat:</span>
              <a href="#sop-ann-pasal1" className="bg-white hover:bg-emerald-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 1: Filosofi Loyalitas</a>
              <a href="#sop-ann-pasal2" className="bg-white hover:bg-emerald-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 2: Skema Berjenjang (1-10 Thn)</a>
              <a href="#sop-ann-pasal3" className="bg-white hover:bg-emerald-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 3: Upah Terhitung (100% Paid)</a>
              <a href="#sop-ann-pasal4" className="bg-white hover:bg-emerald-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 4: 4 Guardrails Ketat</a>
              <a href="#sop-ann-pasal5" className="bg-white hover:bg-emerald-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 5: Prosedur H-7 &amp; Kuota Cabang</a>
              <a href="#sop-ann-pasal6" className="bg-white hover:bg-emerald-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Lembar Pengesahan</a>
            </div>

            {/* Body of SOP Annual Leave */}
            <div className="space-y-6 text-xs text-slate-800 leading-relaxed">
              
              {/* PASAL 1: FILOSOFI PENGHARGAAN LOYALITAS & HAK DASAR KRU */}
              <section id="sop-ann-pasal1" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-emerald-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 1</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">HAKIKAT, TUJUAN &amp; FILOSOFI PENGHARGAAN LOYALITAS MASA KERJA</h4>
                </div>
                <p>
                  1. Cuti Tahunan Berjenjang adalah hak istirahat tahunan resmi berbayar penuh yang diberikan oleh Manajemen Barokah F&amp;B Group kepada karyawan sebagai wujud apresiasi atas kesetiaan, dedikasi, integritas, dan masa pengabdian kerja yang berkesinambungan tanpa putus kontrak.
                </p>
                <p>
                  2. Hak Cuti Tahunan Berjenjang ini timbul secara otomatis tepat pada tanggal karyawan menyelesaikan masa kerja aktif genap 1 (satu) tahun kalender sejak tanggal resmi bergabung (Join Date) pada sistem HRIS.
                </p>
                <p>
                  3. Hak Cuti Tahunan ini bersifat independen dan berdiri sendiri, di luar jatah libur reguler operasional bulanan (2 hari/bulan sesuai SOP-HR-001/003) serta di luar hak cuti khusus duka cita atau pernikahan (SOP-HR-006).
                </p>
              </section>

              {/* PASAL 2: SKEMA PERHITUNGAN HAK CUTI TAHUNAN BERJENJANG */}
              <section id="sop-ann-pasal2" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-emerald-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 2</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">SKEMA FORMULA PERHITUNGAN HAK CUTI TAHUNAN BERJENJANG</h4>
                </div>
                <p>
                  1. Alokasi kuota hari Cuti Tahunan bertambah 1 (satu) hari kerja untuk setiap kelipatan 1 (satu) tahun masa kerja aktif yang telah diselesaikan karyawan secara sah, dengan formula matematis baku:
                </p>
                <div className="p-3 bg-white rounded-lg border border-emerald-200 font-mono text-center font-bold text-emerald-900 text-xs">
                  Hak Cuti Tahunan (Hari/Tahun) = ⌊ Tahun Masa Kerja Aktif ⌋ (untuk Masa Kerja ≥ 1 Tahun)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden bg-white">
                    <thead className="bg-ink-800 text-white font-bold">
                      <tr>
                        <th className="p-2 text-left">Masa Kerja Karyawan</th>
                        <th className="p-2 text-center">Hak Cuti Tahunan</th>
                        <th className="p-2 text-center">Status Upah Pokok</th>
                        <th className="p-2 text-left">Keterangan Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr className="bg-slate-50">
                        <td className="p-2 font-medium">&lt; 1 Tahun (Bulan 1 s.d. 12)</td>
                        <td className="p-2 text-center font-bold text-slate-400">0 Hari</td>
                        <td className="p-2 text-center text-slate-400">-</td>
                        <td className="p-2 text-slate-500">Masa orientasi &amp; pematangan kompetensi resto</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-bold text-emerald-900">Genap 1 Tahun (Tahun ke-1)</td>
                        <td className="p-2 text-center font-semibold text-emerald-700 bg-emerald-50">1 Hari / Tahun</td>
                        <td className="p-2 text-center font-bold text-emerald-700">Dibayar Penuh (100%)</td>
                        <td className="p-2 text-slate-700">Hak cuti perdana aktif otomatis di HRIS</td>
                      </tr>
                      <tr className="bg-slate-50">
                        <td className="p-2 font-bold text-emerald-900">Genap 2 Tahun (Tahun ke-2)</td>
                        <td className="p-2 text-center font-semibold text-emerald-700 bg-emerald-50">2 Hari / Tahun</td>
                        <td className="p-2 text-center font-bold text-emerald-700">Dibayar Penuh (100%)</td>
                        <td className="p-2 text-slate-700">Loyalitas 24 bulan pengabdian operasional</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-bold text-emerald-900">Genap 3 Tahun (Tahun ke-3)</td>
                        <td className="p-2 text-center font-semibold text-emerald-700 bg-emerald-50">3 Hari / Tahun</td>
                        <td className="p-2 text-center font-bold text-emerald-700">Dibayar Penuh (100%)</td>
                        <td className="p-2 text-slate-700">Staf senior terlatih &amp; penguasaan multi-station</td>
                      </tr>
                      <tr className="bg-slate-50">
                        <td className="p-2 font-bold text-emerald-900">Genap 4 Tahun (Tahun ke-4)</td>
                        <td className="p-2 text-center font-semibold text-emerald-700 bg-emerald-50">4 Hari / Tahun</td>
                        <td className="p-2 text-center font-bold text-emerald-700">Dibayar Penuh (100%)</td>
                        <td className="p-2 text-slate-700">Kader calon Leader / Supervisor Outlet</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-bold text-emerald-900">Genap 5 Tahun (Tahun ke-5)</td>
                        <td className="p-2 text-center font-semibold text-emerald-700 bg-emerald-50">5 Hari / Tahun</td>
                        <td className="p-2 text-center font-bold text-emerald-700">Dibayar Penuh (100%)</td>
                        <td className="p-2 text-slate-700">Karyawan teladan pilar utama operasional cabang</td>
                      </tr>
                      <tr className="bg-emerald-50/50">
                        <td className="p-2 font-bold text-emerald-950">Setiap +1 Tahun Seterusnya (N Tahun)</td>
                        <td className="p-2 text-center font-semibold text-emerald-800 bg-emerald-100">+1 Hari (N Hari)</td>
                        <td className="p-2 text-center font-bold text-emerald-700">Dibayar Penuh (100%)</td>
                        <td className="p-2 text-emerald-900 font-semibold">Bertambah 1 hari secara linier tanpa batas maksimal</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-slate-600 italic">
                  2. Sifat Kuota Cuti Tahunan: Kuota cuti berlaku selama 1 (satu) tahun periode berjalan terhitung sejak tanggal timbulnya hak. Hak cuti tidak dapat diuangkan (no encashment/kompensasi rupiah) dan tidak dapat diakumulasikan ke tahun-tahun berikutnya (hangus otomatis pada pergantian periode tahunan).
                </p>
              </section>

              {/* PASAL 3: STATUS PENGUPAHAN TERHITUNG (100% PAID LEAVE) */}
              <section id="sop-ann-pasal3" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-emerald-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 3</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">STATUS PENGUPAHAN &amp; KOMPONEN UPAH TERHITUNG (PAID LEAVE)</h4>
                </div>
                <p>
                  1. <b>Upah Pokok Terhitung (Dibayar 100% Penuh):</b> Karyawan yang mengambil cuti tahunan resmi yang telah disetujui tetap menerima upah pokok harian secara penuh tanpa ada pemotongan prorata absensi harian (Gaji Pokok / 30).
                </p>
                <p>
                  2. <b>Fasilitas Kehadiran Fisik (Uang Makan &amp; Lembur):</b> Pada hari cuti tahunan, fasilitas uang makan harian (Rp 20.000,-/hari) dan hak lembur ditiadakan (Rp 0,-), mengingat uang makan dan upah lembur merupakan kompensasi atas kehadiran fisik nyata kru di outlet resto.
                </p>
                <p>
                  3. <b>Tunjangan Lama Bekerja &amp; Tunjangan Jabatan:</b> Seluruh tunjangan tetap bulanan seperti Tunjangan Masa Kerja (SOP-HR-005), Tunjangan Jabatan, dan Insentif Disiplin tetap dibayarkan utuh dan tidak terpengaruh oleh pengambilan cuti tahunan resmi.
                </p>
              </section>

              {/* PASAL 4: 4 GUARDRAILS KETAT LARANGAN PENGAMBILAN CUTI */}
              <section id="sop-ann-pasal4" className="space-y-3 p-4 bg-rose-50/50 rounded-xl border-2 border-rose-300">
                <div className="flex items-center gap-2 border-b border-rose-200 pb-2">
                  <span className="bg-rose-600 text-white font-semibold px-2 py-0.5 rounded text-xs">PASAL 4</span>
                  <h4 className="font-semibold text-rose-950 text-sm uppercase">EMPAT (4) GUARDRAILS OPERASIONAL &amp; LARANGAN KERAS PENGAMBILAN</h4>
                </div>
                <p className="text-rose-950 font-medium">
                  Demi menjamin kelancaran pelayanan restoran, mencegah kekosongan stasiun dapur, serta menjaga keadilan shift operasional, pengambilan Cuti Tahunan Berjenjang terikat secara mutlak pada 4 (empat) guardrails larangan ketat berikut:
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  
                  {/* Guardrail 1 */}
                  <div className="p-3 bg-white rounded-xl border border-rose-200 shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-rose-700 font-bold text-xs">
                      <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                      <span>1. Dilarang Digabung Libur Reguler</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Cuti tahunan <b>DILARANG KERAS</b> diambil berturut-turut atau menempel langsung dengan jatah libur reguler bulanan (2 hari off). Pengambilan cuti tahunan wajib diselingi minimal <b>2 (dua) hari kerja aktif normal</b> agar stasiun kerja tidak mengalami kekosongan kru berhari-hari.
                    </p>
                  </div>

                  {/* Guardrail 2 */}
                  <div className="p-3 bg-white rounded-xl border border-rose-200 shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-rose-700 font-bold text-xs">
                      <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                      <span>2. Dilarang Diambil di Weekend</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Cuti tahunan <b>DILARANG KERAS</b> diambil pada hari Sabtu dan Minggu (weekend). Seluruh kru wajib siaga penuh melayani lonjakan pengunjung di akhir pekan. Cuti tahunan hanya dapat dijadwalkan pada hari kerja biasa (weekday: Senin s.d. Jumat).
                    </p>
                  </div>

                  {/* Guardrail 3 */}
                  <div className="p-3 bg-white rounded-xl border border-rose-200 shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-rose-700 font-bold text-xs">
                      <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                      <span>3. Dilarang di Hari Libur Nasional</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Cuti tahunan <b>DILARANG KERAS</b> diambil pada Hari Libur Nasional resmi pemerintah, cuti bersama, atau hari besar keagamaan yang berstatus <i>Peak Season</i> restoran. Pengambilan libur pada tanggal merah tanpa izin direksi dikenakan denda pelanggaran <b>Rp 250.000,-</b> sesuai SOP-HR-003.
                    </p>
                  </div>

                  {/* Guardrail 4 */}
                  <div className="p-3 bg-white rounded-xl border border-rose-200 shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-rose-700 font-bold text-xs">
                      <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                      <span>4. Dilarang Menyambung Libur Lebaran</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Cuti tahunan <b>DILARANG KERAS</b> diambil menyambung, mendahului, atau memperpanjang jadwal Libur Hari Raya Idul Fitri (Lebaran), baik pada periode <b>H-7 sebelum Lebaran</b> maupun <b>H+7 setelah Lebaran</b> (<i>Resto Blackout Period</i>).
                    </p>
                  </div>

                </div>
              </section>

              {/* PASAL 5: TATA CARA PENGAJUAN, KUOTA CABANG & VERIFIKASI */}
              <section id="sop-ann-pasal5" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-emerald-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 5</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">TATA CARA PENGAJUAN, KUOTA HARIAN CABANG &amp; PROSEDUR VERIFIKASI</h4>
                </div>
                <p>
                  1. <b>Batas Minimal Pengajuan:</b> Pengajuan cuti tahunan wajib didaftarkan oleh kru melalui Aplikasi HRIS Kru selambat-lambatnya <b>H-7 (tujuh hari kalender)</b> sebelum tanggal cuti yang direncanakan. Pengajuan mendadak (&lt; H-7) otomatis ditolak oleh sistem.
                </p>
                <p>
                  2. <b>Batas Kuota Harian Cabang (SOP-HR-003):</b> Total kru yang diperbolehkan off/cuti pada hari yang sama di satu cabang dibatasi ketat:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
                  <li>Cabang dengan jumlah staf <b>&lt; 8 orang:</b> Maksimal <b>1 (satu) orang</b> yang diizinkan libur/cuti per hari.</li>
                  <li>Cabang dengan jumlah staf <b>≥ 8 orang:</b> Maksimal <b>2 (dua) orang</b> yang diizinkan libur/cuti per hari, dengan syarat mutlak berasal dari divisi/stasiun kerja yang berbeda (contoh: 1 orang staf Kitchen BOH dan 1 orang staf Service FOH).</li>
                </ul>
                <p>
                  3. <b>Alur Persetujuan Resmi:</b> Permohonan diverifikasi oleh Leader/Supervisor Cabang berdasarkan ketersediaan kru cadangan, kemudian disetujui oleh Kepala Cabang, dan disahkan oleh HRD Pusat melalui sistem HRIS. Cuti tanpa persetujuan sah dikategorikan sebagai mangkir kerja / alpa.
                </p>
              </section>

              {/* PASAL 6: LEMBAR PENGESAHAN DIREKSI */}
              <section id="sop-ann-pasal6" className="space-y-4 pt-2 border-t border-slate-200">
                <div className="text-center space-y-1">
                  <h4 className="font-semibold text-slate-950 text-xs ">LEMBAR PENGESAHAN DOKUMEN RESMI</h4>
                  <p className="text-xs text-slate-500">
                    Ditetapkan di Jakarta pada tanggal 22 Oktober 2026. Mengikat seluruh entitas restoran dan kitchen PT Barokah Kuliner Nusantara.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-2">
                    <p className="text-xs font-medium text-slate-600">Dibuat Oleh,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-bold text-slate-600 text-sm">Hendra Pratama</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-bold text-slate-900 text-xs">Hendra Pratama, S.E.</p>
                      <p className="text-xs text-slate-500">Head of Payroll &amp; Compensation</p>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-2">
                    <p className="text-xs font-medium text-slate-600">Diverifikasi Oleh,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-bold text-slate-600 text-sm">Siti Rahmawati</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-bold text-slate-900 text-xs">Siti Rahmawati, M.M.</p>
                      <p className="text-xs text-slate-500">General Manager HRD</p>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border-2 border-emerald-400 text-center space-y-2 relative overflow-hidden bg-emerald-50/20">
                    <span className="absolute top-1 right-1 text-[8px] font-semibold bg-ink-800 text-white px-1.5 py-0.5 rounded uppercase">
                      TERVERIFIKASI
                    </span>
                    <p className="text-xs font-medium text-slate-600">Disetujui &amp; Disahkan,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-semibold text-emerald-950 text-sm">H. Bambang Sutrisno</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-semibold text-slate-950 text-xs">H. Bambang Sutrisno</p>
                      <p className="text-xs text-emerald-800 font-bold">Managing Director - Barokah F&amp;B Group</p>
                    </div>
                  </div>
                </div>
              </section>

            </div>

            {/* Modal Footer Actions */}
            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-3">
              <span className="text-xs text-slate-500">
                Dokumen ini merupakan acuan mutlak pengajuan &amp; pengesahan Cuti Tahunan Berjenjang di seluruh outlet Barokah Grup.
              </span>
              <div className="flex space-x-2">
                <button
                  onClick={() => showToast('Salinan naskah resmi SOP Cuti Tahunan Berjenjang (SK: 007/HR-LEAVE/2026/BAROKAH) siap dicetak!')}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white flex items-center space-x-1.5 shadow-sm"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Cetak / Unduh PDF</span>
                </button>
                <button
                  onClick={() => {
                    onClose();
                    onNavigate('kru-portal');
                    showToast('Navigasi ke Portal Kru: Pengajuan Cuti Tahunan Berjenjang siap digunakan!');
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-ink-800 hover:bg-ink-700 text-white flex items-center space-x-1 shadow-sm"
                >
                  <Calendar className="h-3.5 w-3.5 text-emerald-100" />
                  <span>Buka Portal Pengajuan Cuti</span>
                </button>
                <button
                  onClick={() => onClose()}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800"
                >
                  Tutup Naskah SOP
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    case 'SOP-HR-006':
      return (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-lg max-w-4xl w-full p-6 sm:p-8 shadow-xl space-y-6 max-h-[92vh] overflow-y-auto border border-slate-200 font-sans text-slate-900">
            {/* Header / Kop Surat Resmi Barokah Grup */}
            <div className="relative mb-3">
              <button
                onClick={() => onClose()}
                className="absolute right-2 top-2 p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl z-10 transition bg-white/80 shadow-xs"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="rounded-xl overflow-hidden shadow-xs border border-sky-200/60 bg-white">
                <img
                  src="/kop-surat-barokah.jpg"
                  alt="Kop Surat Resmi Barokah Grup"
                  className="w-full h-auto object-contain block"
                />
              </div>
            </div>

            {/* Document Metadata Bar */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-sky-50 p-4 rounded-xl border border-sky-200 text-xs">
              <div>
                <p className="font-semibold text-slate-900 text-sm">
                  STANDARD OPERATIONAL PROCEDURE (SOP)
                </p>
                <p className="font-semibold text-sky-950 text-base">
                  KETENTUAN HAK LIBUR OPERASIONAL, CUTI KHUSUS, DISPENSASI MUSIBAH, KLAIM SAKIT RAWAT INAP &amp; UPAH PRORATA
                </p>
                <p className="text-slate-600 font-mono text-xs mt-0.5">
                  Nomor Dokumen: <span className="font-bold text-sky-800">006/HR-LEAVE/2026/BAROKAH</span> | Klasifikasi: Operasional SDM &amp; Penggajian
                </p>
                <p className="text-slate-700 font-semibold mt-0.5">
                  Unit Usaha: Ayam Bakar Surabaya, Pecel Lele Pak Haji, Ayam Pecak 2001 Seafood, &amp; Seluruh Kitchen Pusat.
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="bg-sky-700 text-white px-3 py-1 rounded-full font-semibold text-xs uppercase shadow-xs inline-block">
                  BERLAKU: 22 OKTOBER 2026
                </span>
                <p className="text-xs text-slate-500 font-mono mt-1">Dokumen Acuan Kontrak PKWT &amp; Payroll</p>
              </div>
            </div>

            {/* Quick Navigation Pills */}
            <div className="flex flex-wrap gap-1.5 p-2 bg-slate-100 rounded-xl text-xs font-bold">
              <span className="text-slate-500 py-1 px-2">Lompat Cepat:</span>
              <a href="#sop-unp-pasal1" className="bg-white hover:bg-sky-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 1: Libur Reguler 2 Hari</a>
              <a href="#sop-unp-pasal2" className="bg-white hover:bg-sky-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 2: Cuti Khusus Dibayar Penuh</a>
              <a href="#sop-unp-pasal3" className="bg-white hover:bg-sky-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 3: Klaim Sakit Rawat Inap RS</a>
              <a href="#sop-unp-pasal4" className="bg-white hover:bg-sky-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 4: Cuti Unpaid (Tidak Dibayar)</a>
              <a href="#sop-unp-pasal5" className="bg-white hover:bg-sky-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Pasal 5: Rumus Prorata (Gaji / 30)</a>
              <a href="#sop-unp-pasal6" className="bg-white hover:bg-sky-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 transition">Lembar Pengesahan</a>
            </div>

            {/* Body of SOP Unpaid & Special Leave */}
            <div className="space-y-6 text-xs text-slate-800 leading-relaxed">
              
              {/* PASAL 1: SISTEM LIBUR REGULER OPERASIONAL RESTORAN */}
              <section id="sop-unp-pasal1" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-sky-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 1</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">SISTEM WAKTU KERJA &amp; HAK LIBUR REGULER OPERASIONAL RESTORAN</h4>
                </div>
                <p>
                  1. Mengingat karakteristik industri restoran dan makanan siap saji yang beroperasi tanpa henti 7 (tujuh) hari dalam seminggu, sistem kerja di Barokah Group <b>tidak memberlakukan libur mingguan 4 hari sebulan dan tidak memberlakukan hari libur nasional / tanggal merah</b>.
                </p>
                <p>
                  2. Setiap karyawan berhak atas jatah libur reguler sebanyak <b>2 (dua) hari dalam sebulan kalender</b> yang wajib dijadwalkan pada hari kerja biasa (weekday: Senin s.d. Jumat).
                </p>
                <p>
                  3. <b>Insentif Tidak Ambil Libur:</b> Karyawan yang secara sukarela tidak menggunakan jatah libur regulernya demi mendukung kelancaran operasional outlet berhak memperoleh uang kompensasi insentif sebesar <b>Rp 75.000,- per hari</b> yang dicairkan bersamaan dengan slip gaji bulanan.
                </p>
              </section>

              {/* PASAL 2: CUTI KHUSUS KELUARGA DIBAYAR PENUH */}
              <section id="sop-unp-pasal2" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-sky-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 2</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">HAK CUTI KHUSUS KELUARGA &amp; DISPENSASI MUSIBAH DIBAYAR PENUH (PAID LEAVE)</h4>
                </div>
                <p>
                  Perusahaan memberikan hak cuti khusus dengan <b>upah pokok tetap dibayar penuh (100%)</b> untuk kondisi-kondisi darurat berikut:
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden bg-white">
                    <thead className="bg-slate-900 text-white font-bold">
                      <tr>
                        <th className="p-2 text-left">Peristiwa / Keperluan Cuti Khusus</th>
                        <th className="p-2 text-center">Durasi Total</th>
                        <th className="p-2 text-center">Status Upah Pokok</th>
                        <th className="p-2 text-left">Syarat Bukti Resmi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="p-2 font-bold text-slate-800">Karyawan Sendiri Menikah</td>
                        <td className="p-2 text-center font-semibold text-emerald-700 bg-emerald-50">3 Hari Kerja</td>
                        <td className="p-2 text-center font-bold text-emerald-700">Dibayar Penuh (100%)</td>
                        <td className="p-2 text-slate-600">Undangan &amp; Buku Nikah resmi KUA/Catatan Sipil</td>
                      </tr>
                      <tr className="bg-slate-50">
                        <td className="p-2 font-bold text-slate-800">Duka Cita Keluarga Inti (Ortu / Anak / Pasangan)</td>
                        <td className="p-2 text-center font-semibold text-slate-900">7 Hari Total</td>
                        <td className="p-2 text-center font-bold text-amber-800 bg-amber-50">
                          3 Hari Pertama Dibayar, 4 Hari Unpaid
                        </td>
                        <td className="p-2 text-slate-600">Surat Kematian RT/Kelurahan &amp; Kartu Keluarga</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-bold text-slate-800">Duka Cita Anggota Keluarga Serumah</td>
                        <td className="p-2 text-center font-bold text-emerald-700 bg-emerald-50">1 Hari Kerja</td>
                        <td className="p-2 text-center font-bold text-emerald-700">Dibayar Penuh (100%)</td>
                        <td className="p-2 text-slate-600">Surat Keterangan Kematian &amp; Kartu Keluarga</td>
                      </tr>
                      <tr className="bg-slate-50">
                        <td className="p-2 font-bold text-slate-800">Istri Karyawan Melahirkan / Keguguran</td>
                        <td className="p-2 text-center font-bold text-emerald-700 bg-emerald-50">2 Hari Kerja</td>
                        <td className="p-2 text-center font-bold text-emerald-700">Dibayar Penuh (100%)</td>
                        <td className="p-2 text-slate-600">Surat Keterangan Lahir / Tindakan Medis RS/Bidan</td>
                      </tr>
                      <tr>
                        <td className="p-2 font-bold text-slate-800">Dispensasi Musibah Kebakaran Tempat Tinggal</td>
                        <td className="p-2 text-center font-semibold text-emerald-700 bg-emerald-50">3 Hari Kerja</td>
                        <td className="p-2 text-center font-bold text-emerald-700">Dibayar Penuh (100%)</td>
                        <td className="p-2 text-slate-600">Surat Keterangan Musibah Damkar / Polsek / RT-RW</td>
                      </tr>
                      <tr className="bg-slate-50">
                        <td className="p-2 font-bold text-slate-800">Dispensasi Musibah Banjir Tempat Tinggal</td>
                        <td className="p-2 text-center font-semibold text-emerald-700 bg-emerald-50">2 Hari Kerja</td>
                        <td className="p-2 text-center font-bold text-emerald-700">Dibayar Penuh (100%)</td>
                        <td className="p-2 text-slate-600">Foto dokumentasi lokasi &amp; konfirmasi RT/RW</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-slate-600 italic">
                  Catatan: Selama hari pelaksanaan cuti khusus dibayar penuh di atas, karyawan tidak mendapatkan uang makan harian (Rp 20.000,-/hari) dan upah lembur ditiadakan (Rp 0,-).
                </p>
              </section>

              {/* PASAL 3: KETENTUAN KLAIM SAKIT RAWAT INAP RS */}
              <section id="sop-unp-pasal3" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-sky-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 3</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">STANDAR KLAIM SAKIT (HANYA SAKIT RAWAT INAP RUMAH SAKIT)</h4>
                </div>
                <div className="p-3 bg-amber-50 rounded-xl border border-amber-300 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-amber-900 font-semibold text-xs">
                    <ShieldAlert className="h-4 w-4 text-amber-700" />
                    <span>KETETAPAN MUTLAK KLAIM SAKIT RESMI RESTORAN</span>
                  </div>
                  <p className="text-xs text-amber-950 leading-relaxed">
                    Sakit yang dapat diajukan klaimnya pada sistem penggajian Barokah Group <b>HANYA sakit yang memerlukan RAWAT INAP (opname) di Rumah Sakit atau Puskesmas Rawat Inap resmi</b> yang dibuktikan dengan Surat Keterangan Rawat Inap, resume medis, dan kwitansi administrasi Rumah Sakit.
                  </p>
                </div>
                <p>
                  1. <b>Maksimal 3 Hari Upah Pokok:</b> Karyawan yang menjalani rawat inap RS berhak menerima upah pokok harian dibayar penuh <b>maksimal 3 (tiga) hari kalender pertama saja</b>.
                </p>
                <p>
                  2. <b>Rawat Inap Hari ke-4 dan Seterusnya:</b> Hari rawat inap terhitung mulai hari ke-4 (keempat) dan seterusnya berstatus <b>unpaid (tidak dibayar / di luar tanggungan)</b> dan memotong upah pokok secara prorata harian.
                </p>
                <p>
                  3. <b>Uang Makan &amp; Lembur:</b> Selama menjalani sakit rawat inap, karyawan <b>TIDAK MENDAPATKAN uang makan harian (Rp 20.000,-/hari) dan TIDAK MENDAPATKAN uang lembur</b>.
                </p>
                <p>
                  4. <b>Sakit Rawat Jalan:</b> Istirahat sakit di rumah karena rawat jalan (meskipun melampirkan surat dokter klinik umum) <b>tidak berhak atas upah harian (unpaid)</b> dan memotong upah secara prorata harian.
                </p>
              </section>

              {/* PASAL 4: CUTI TIDAK DIBAYAR (UNPAID LEAVE) */}
              <section id="sop-unp-pasal4" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-sky-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 4</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">KETENTUAN CUTI TIDAK DIBAYAR (UNPAID LEAVE / DI LUAR TANGGUNGAN)</h4>
                </div>
                <p>
                  Karyawan yang mengajukan izin untuk keperluan berikut diberikan izin resmi tanpa sanksi denda, namun <b>upah pokok harian tidak dibayarkan (unpaid / potong prorata)</b>:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <span className="font-semibold text-slate-900 block">Pengurusan Legalitas Pernikahan / Perceraian:</span>
                    <p className="text-slate-600">Maksimal 2 (dua) hari kerja di KUA, Pengadilan Agama, atau Catatan Sipil. Status: <b>Unpaid penuh (2 hari)</b>.</p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <span className="font-semibold text-slate-900 block">Sisa Masa Duka Cita Keluarga Inti:</span>
                    <p className="text-slate-600">Total 7 hari izin: Hari ke-1 s.d. ke-3 dibayar penuh; <b>Hari ke-4 s.d. ke-7 (4 hari) berstatus unpaid</b>.</p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <span className="font-semibold text-slate-900 block">Cuti Melahirkan Karyawati:</span>
                    <p className="text-slate-600">Diberikan 1 (satu) bulan / 30 hari kalender: <b>3 hari pertama dibayar penuh, 27 hari sisanya berstatus unpaid</b>.</p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <span className="font-semibold text-slate-900 block">Cuti Keguguran Kandungan:</span>
                    <p className="text-slate-600">Diberikan 14 hari istirahat pemulihan: <b>3 hari pertama dibayar penuh, 11 hari sisanya berstatus unpaid</b>.</p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <span className="font-semibold text-slate-900 block">Ibadah Umroh ke Tanah Suci:</span>
                    <p className="text-slate-600">Diberikan izin maksimal 14 hari kalender dengan status <b>Unpaid Penuh (14 hari tidak dibayar)</b>.</p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
                    <span className="font-semibold text-slate-900 block">Istirahat Haid:</span>
                    <p className="text-slate-600"><b>Tidak diberlakukan</b> istirahat haid berbayar dalam sistem operasional restoran Barokah Group.</p>
                  </div>
                </div>
              </section>

              {/* PASAL 5: RUMUS PEMOTONGAN PRORATA UPAH POKOK */}
              <section id="sop-unp-pasal5" className="space-y-3 p-4 bg-slate-50/80 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="bg-slate-900 text-sky-300 font-semibold px-2 py-0.5 rounded text-xs">PASAL 5</span>
                  <h4 className="font-semibold text-slate-950 text-sm uppercase">FORMULA RUMUS PEMOTONGAN PRORATA UPAH POKOK (PEMBAGI 30 HARI)</h4>
                </div>
                <p>
                  1. Sesuai revisi penetapan Manajemen 2026, rumus baku perhitungan pemotongan upah pokok untuk setiap hari izin/cuti tidak dibayar (unpaid) menggunakan dasar <b>pembagi 30 (tiga puluh) hari kalender</b>:
                </p>
                <div className="p-3 bg-white rounded-lg border border-sky-300 font-mono text-center font-bold text-sky-950 text-xs">
                  Potongan Prorata Harian = Gaji Pokok / 30 Hari
                </div>
                <div className="p-3 bg-sky-50 rounded-xl border border-sky-200 text-xs space-y-1">
                  <p className="font-bold text-sky-950">Contoh Simulasi Staf Operasional (Gaji Pokok Rp 1.200.000,-):</p>
                  <p>• Upah harian prorata = Rp 1.200.000 / 30 hari = <b>Rp 40.000,- per hari</b>.</p>
                  <p>• Jika staf mengambil cuti melahirkan unpaid 27 hari: Potongan = 27 × Rp 40.000 = Rp 1.080.000,-.</p>
                  <p>• Jika staf mengambil izin legalitas nikah 2 hari: Potongan = 2 × Rp 40.000 = Rp 80.000,-.</p>
                  <p>• Pada seluruh hari unpaid tersebut, uang makan (Rp 20.000/hari) dan lembur otomatis bernilai Rp 0,-.</p>
                </div>
                <p>
                  2. <b>Sanksi Denda Pelanggaran (SOP-HR-003):</b> Apabila karyawan mengambil libur saat jatah off habis tanpa izin darurat yang disahkan, selain pemotongan prorata upah pokok harian, dikenakan sanksi denda <b>Rp 15.000,-/hari (staf)</b> atau <b>Rp 25.000,-/hari (leader)</b>.
                </p>
              </section>

              {/* PASAL 6: LEMBAR PENGESAHAN DIREKSI */}
              <section id="sop-unp-pasal6" className="space-y-4 pt-2 border-t border-slate-200">
                <div className="text-center space-y-1">
                  <h4 className="font-semibold text-slate-950 text-xs ">LEMBAR PENGESAHAN DOKUMEN RESMI</h4>
                  <p className="text-xs text-slate-500">
                    Ditetapkan di Jakarta pada tanggal 22 Oktober 2026. Menjadi rujukan mutlak klausul Perjanjian Kerja Waktu Tertentu (PKWT) dan sistem HRIS Payroll Barokah Group.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-2">
                    <p className="text-xs font-medium text-slate-600">Dibuat Oleh,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-bold text-slate-600 text-sm">Hendra Pratama</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-bold text-slate-900 text-xs">Hendra Pratama, S.E.</p>
                      <p className="text-xs text-slate-500">Head of Payroll &amp; Compensation</p>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-2">
                    <p className="text-xs font-medium text-slate-600">Diverifikasi Oleh,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-bold text-slate-600 text-sm">Siti Rahmawati</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-bold text-slate-900 text-xs">Siti Rahmawati, M.M.</p>
                      <p className="text-xs text-slate-500">General Manager HRD</p>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border-2 border-sky-400 text-center space-y-2 relative overflow-hidden bg-sky-50/20">
                    <span className="absolute top-1 right-1 text-[8px] font-semibold bg-sky-600 text-white px-1.5 py-0.5 rounded uppercase">
                      TERVERIFIKASI
                    </span>
                    <p className="text-xs font-medium text-slate-600">Disetujui &amp; Disahkan,</p>
                    <div className="h-12 flex items-center justify-center">
                      <span className="font-serif italic font-semibold text-sky-950 text-sm">H. Bambang Sutrisno</span>
                    </div>
                    <div className="border-t border-slate-200 pt-1">
                      <p className="font-semibold text-slate-950 text-xs">H. Bambang Sutrisno</p>
                      <p className="text-xs text-sky-800 font-bold">Managing Director - Barokah F&amp;B Group</p>
                    </div>
                  </div>
                </div>
              </section>

            </div>

            {/* Modal Footer Actions */}
            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-3">
              <span className="text-xs text-slate-500">
                Dokumen ini merupakan acuan resmi pemotongan upah prorata dan cuti khusus kru seluruh unit Barokah Group.
              </span>
              <div className="flex space-x-2">
                <button
                  onClick={() => showToast('Salinan naskah resmi SOP Hak Libur & Cuti Khusus (SK: 006/HR-LEAVE/2026/BAROKAH) siap dicetak!')}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white flex items-center space-x-1.5 shadow-sm"
                >
                  <Download className="h-3.5 w-3.5 text-sky-400" />
                  <span>Cetak / Unduh PDF</span>
                </button>
                <button
                  onClick={() => {
                    onClose();
                    onNavigate('payroll');
                    showToast('Navigasi ke Modul Penggajian (Payroll) dengan kalkulator pemotongan prorata aktif!');
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-ink-800 hover:bg-ink-700 text-white flex items-center space-x-1 shadow-sm"
                >
                  <Wallet className="h-3.5 w-3.5 text-sky-100" />
                  <span>Buka Modul Penggajian</span>
                </button>
                <button
                  onClick={() => onClose()}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800"
                >
                  Tutup Naskah SOP
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    case 'SOP-HR-008':
      return (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-lg max-w-4xl w-full p-6 sm:p-8 shadow-xl space-y-6 max-h-[92vh] overflow-y-auto border border-slate-200 font-sans text-slate-900">
            {/* Header / Kop Surat Resmi Barokah Grup */}
            <div className="relative mb-3">
              <button
                onClick={() => onClose()}
                className="absolute right-2 top-2 p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl z-10 transition bg-white/80 shadow-xs"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="rounded-xl overflow-hidden shadow-xs border border-amber-200/60 bg-white">
                <img
                  src="/kop-surat-barokah.jpg"
                  alt="Kop Surat Resmi Barokah Grup"
                  className="w-full h-auto object-contain block"
                />
              </div>
            </div>

            {/* Document Metadata Bar */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-amber-50 p-4 rounded-xl border border-amber-200 text-xs">
              <div>
                <p className="font-semibold text-slate-900 text-sm">
                  SURAT KEPUTUSAN DIREKSI &amp; STANDAR OPERASIONAL PROSEDUR (SOP)
                </p>
                <p className="font-semibold text-amber-950 text-base">
                  SOP-HR-008: PROSEDUR PENGAJUAN &amp; VERIFIKASI KOREKSI PRESENSI (KELUPAAN CLOCK-IN/CLOCK-OUT) SERTA BATAS TOLERANSI KELALAIAN
                </p>
                <p className="text-slate-600 font-mono text-xs mt-0.5">
                  Nomor Dokumen: <span className="font-bold text-amber-800">008/HR-ATT/2026/BAROKAH</span> | Klasifikasi: Presensi &amp; Perlindungan Upah Resto
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="bg-amber-700 text-white px-3 py-1 rounded-full font-semibold text-xs uppercase shadow-xs inline-block">
                  BERLAKU: 25 OKTOBER 2026
                </span>
                <p className="text-xs text-slate-500 font-mono mt-1">Otoritas Mutlak Web Admin</p>
              </div>
            </div>

            {/* Body of SOP-008 */}
            <div className="space-y-5 text-xs text-slate-800 leading-relaxed">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h4 className="font-semibold text-slate-900 text-sm uppercase">PASAL 1: MUKADIMAH &amp; DEFINISI</h4>
                <p>
                  Dalam operasional restoran multi-outlet dengan beban persiapan dapur (*prepping BOH*) dan penutupan malam (*closing deep cleaning*), kelupaan absensi merupakan kejadian manusiawi. SOP ini dibentuk untuk menjamin hak upah staf yang hadir fisik tetap terlindungi, serta menutup celah manipulasi kehadiran lisan (*fraud*).
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h4 className="font-semibold text-slate-900 text-sm uppercase">PASAL 2: BATAS WAKTU PENGAJUAN (SLA 24 JAM)</h4>
                <p>
                  1. Pengajuan koreksi lupa absen wajib dilaporkan maksimal <strong>H+1 (1x24 jam)</strong> setelah shift kerja berakhir.<br />
                  2. Seluruh pengajuan bulan berjalan wajib selesai sebelum pukul 23:59 WIB pada <strong>Tanggal 5 (Batas Cut-Off Payroll)</strong>. Pengajuan yang melewati batas cut-off terkunci permanen sebagai status Mangkir / Unpaid.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h4 className="font-semibold text-slate-900 text-sm uppercase">PASAL 3: VERIFIKASI DUA LAPIS (ANTI-FRAUD)</h4>
                <p>
                  1. Wajib mencantumkan nama 1 orang <strong>Saksi Fisik Lapangan</strong> (Shift Leader / Rekan Stasiun Resto).<br />
                  2. Admin HR dan Pimpinan Cabang berhak memvalidasi via log transaksi kasir POS atau rekaman CCTV area outlet.<br />
                  3. Otoritas persetujuan mutlak berada <strong>100% pada Web Admin</strong>. Kru dilarang menyetujui koreksinya sendiri.
                </p>
              </div>

              <div className="p-4 bg-amber-50/70 rounded-xl border border-amber-200 space-y-3">
                <h4 className="font-semibold text-amber-950 text-sm uppercase">PASAL 4: KUOTA TOLERANSI BULANAN &amp; DAMPAK UPAH</h4>
                <div className="border border-amber-200 rounded-lg overflow-hidden bg-white">
                  <table className="w-full text-left text-xs divide-y divide-amber-200">
                    <thead className="bg-amber-100/75 text-amber-900 font-bold text-xs">
                      <tr>
                        <th className="p-2">Frekuensi Koreksi / Bln</th>
                        <th className="p-2">Status Kehadiran</th>
                        <th className="p-2">Gaji Pokok Harian</th>
                        <th className="p-2">Uang Makan Dinas (Rp 20.000)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="p-2 font-bold">Koreksi Ke-1 &amp; Ke-2</td>
                        <td className="p-2 text-emerald-700 font-bold">Hadir Sah (Toleransi Wajar)</td>
                        <td className="p-2 text-emerald-700 font-bold">100% Cair Utuh</td>
                        <td className="p-2 text-emerald-700 font-bold">100% Cair Utuh (Rp 20.000)</td>
                      </tr>
                      <tr className="bg-rose-50/50">
                        <td className="p-2 font-bold text-rose-800">Koreksi Ke-3 &amp; Seterusnya</td>
                        <td className="p-2 text-rose-800 font-bold">Hadir Bersyarat</td>
                        <td className="p-2 text-emerald-700 font-bold">100% Cair Utuh (Hak Dilindungi)</td>
                        <td className="p-2 text-rose-700 font-bold">HANGUS (Rp 0 - Pinalti Kelalaian)</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-amber-900 font-semibold">
                  <strong>Prinsip Utama:</strong> Gaji pokok staf TIDAK PERNAH DIPOTONG selama kehadiran fisik terbukti benar. Yang ditiadakan pada kelalaian ke-3 dan seterusnya hanyalah uang makan harian dinas sebagai penegakan kedisiplinan biometrik.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <h4 className="font-semibold text-slate-900 text-sm uppercase">PASAL 5: SANKSI KECURANGAN (FRAUD)</h4>
                <p>
                  Karyawan yang terbukti merekayasa kehadiran atau mengajukan koreksi palsu dikenakan sanksi minimum <strong>Surat Peringatan 3 (SP3)</strong> atau <strong>PHK Seketika</strong>. Saksi yang terbukti berkolusi dikenakan sanksi minimum <strong>SP2</strong>.
                </p>
              </div>
            </div>

            {/* Modal Footer Controls */}
            <div className="flex justify-between items-center pt-3 border-t border-slate-200">
              <span className="text-xs text-slate-500 font-medium">
                Ditetapkan di Jakarta, 25 Oktober 2026 • Direksi Barokah Enterprise Grup
              </span>
              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={() => onClose()}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-amber-300 shadow-sm flex items-center gap-1.5 transition"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Cetak Dokumen SOP-HR-008</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      );
  }
}
