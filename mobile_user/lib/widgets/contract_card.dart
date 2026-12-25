import 'package:flutter/material.dart';
import '../screens/contract_screen.dart';

/// Beranda: kontrak kerja yang menunggu dibaca, dijawab HR, atau dicetak.
class ContractCard extends StatelessWidget {
  const ContractCard({super.key, required this.contract, required this.onClosed});
  final Map<String, dynamic> contract;

  /// Setelah layar kontrak ditutup: muat ulang tahapnya
  final VoidCallback onClosed;

  @override
  Widget build(BuildContext context) {
    final articles = contract['articles'] as List;
    final answered = articles.where((a) => (a as Map)['answer'] != null).length;
    final signed = contract['crewSignedAt'] != null;
    final started = (contract['data'] as Map)['answer'] != null;
    final (String title, String text, String button) = signed
        ? ('Kontrak menunggu tanda tangan di kertas', 'Persetujuan Anda sudah diterima HR. Datang ke HR saat dipanggil untuk tanda tangan.', 'Lihat kontrak')
        : contract['complete'] == true
            ? ('Tinggal tanda tangan', 'Semua pasal sudah Anda setujui. Ambil selfie lalu tanda tangan di HP.', 'Lanjutkan')
        : started && answered == articles.length
            ? contract['stage'] == 'OBJECTION'
                ? ('HR sedang membaca keberatan Anda', 'Kontrak bisa ditandatangani setelah semua bagian Anda setujui.', 'Lihat keberatan')
                : ('HR sudah menjawab keberatan Anda', 'Baca jawabannya, lalu pilih setuju atau tidak setuju lagi.', 'Baca jawaban')
            : started
                ? ('Lanjutkan membaca kontrak', '$answered dari ${articles.length} pasal sudah Anda jawab.', 'Lanjutkan')
                : ('Kontrak kerja Anda sudah siap', 'Baca setiap pasal, lalu pilih setuju atau tidak setuju. Boleh berhenti dan dilanjutkan nanti.', 'Baca kontrak');
    return Card(
      margin: EdgeInsets.zero,
      color: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: Color(0xFF0F766E), width: 2)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
          const SizedBox(height: 6),
          Text(text, style: const TextStyle(fontSize: 15, height: 1.45)),
          const SizedBox(height: 6),
          Text('${articles.length} pasal, dikirim HR ${contractDate(contract['sentAt'] as String)}', style: const TextStyle(fontSize: 14, color: Color(0xFF475569))),
          const SizedBox(height: 14),
          FilledButton(
            onPressed: () async {
              await Navigator.push(context, MaterialPageRoute(builder: (_) => ContractScreen(contract: contract)));
              onClosed();
            },
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFF0F766E),
              minimumSize: const Size.fromHeight(50),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            child: Text(button),
          ),
        ]),
      ),
    );
  }
}
