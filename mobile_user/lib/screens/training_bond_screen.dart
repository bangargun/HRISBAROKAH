import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';
import '../widgets/signature_pad.dart';
import 'contract_screen.dart' show contractDate;

const _ink = Color(0xFF0F172A);
const _teal = Color(0xFF0F766E);
const _line = Color(0xFFCBD5E1);
const _muted = Color(0xFF475569);

String bondRupiah(num n) => 'Rp ${NumberFormat.decimalPattern('id_ID').format(n)}';

/// Surat training eksternal berbayar: baca, lalu tanda tangan atau tolak dengan alasan.
/// Surat yang sudah ditandatangani dibuka di sini juga, tanpa tombol.
class TrainingBondScreen extends StatefulWidget {
  const TrainingBondScreen({super.key, required this.bond});
  final Map<String, dynamic> bond;

  @override
  State<TrainingBondScreen> createState() => _TrainingBondScreenState();
}

class _TrainingBondScreenState extends State<TrainingBondScreen> {
  final _pad = GlobalKey<SignaturePadState>();
  bool _signed = false;
  bool _busy = false;

  Map<String, dynamic> get b => widget.bond;

  Future<void> _run(Future<void> Function() action, String done) async {
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await action();
      messenger.showSnackBar(SnackBar(content: Text(done), backgroundColor: _teal));
      if (mounted) Navigator.pop(context);
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.toString().replaceAll('Exception: ', '')), backgroundColor: Colors.red.shade800));
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sign() async {
    final png = await _pad.currentState!.toPngBase64();
    await _run(() => ApiService.signTrainingBond(b['id'] as String, png), 'Surat training sudah Anda setujui.');
  }

  Future<void> _decline() async {
    final reason = await showDialog<String>(context: context, builder: (_) => const _DeclineDialog());
    if (reason == null || !mounted) return;
    await _run(() => ApiService.declineTrainingBond(b['id'] as String, reason), 'Alasan Anda sudah dikirim ke HR.');
  }

  @override
  Widget build(BuildContext context) {
    final pending = b['state'] == 'PENDING';
    return Scaffold(
      backgroundColor: const Color(0xFFF1F5F9),
      appBar: AppBar(
        backgroundColor: _ink,
        foregroundColor: Colors.white,
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Surat training', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          Text(b['title'] as String, style: const TextStyle(fontSize: 13, color: _line)),
        ]),
      ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: ListView(padding: const EdgeInsets.all(16), children: [
              _card([
                _title('Singkatnya'),
                _row('Tanggal training', contractDate(b['date'] as String)),
                _row('Penyelenggara', b['provider'] as String),
                _row('Dibayar perusahaan', bondRupiah(b['cost'] as num)),
                _row('Anda terikat sampai', contractDate(b['endDate'] as String)),
                _row('Mundur sebelum itu', 'bayar ${bondRupiah(b['penalty'] as num)}', last: true),
              ]),
              const SizedBox(height: 12),
              _card([
                _title('Isi surat'),
                Text('Nomor ${b['docNumber']}', style: const TextStyle(color: _muted, fontSize: 14)),
                const SizedBox(height: 10),
                for (final (i, p) in (b['points'] as List).indexed)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      SizedBox(width: 28, child: Text('${i + 1}.', style: _body)),
                      Expanded(child: Text(p as String, style: _body)),
                    ]),
                  ),
                Text('Penanda tangan perusahaan: ${b['signatoryName']}, ${b['signatoryRole']}', style: const TextStyle(color: _muted, fontSize: 14, height: 1.45)),
              ]),
              const SizedBox(height: 12),
              if (!pending)
                _card([Text('Anda menyetujui surat ini di HP pada ${contractDate(b['signedAt'] as String)}.', style: _body)])
              else
                _card([
                  _title('Tanda tangan Anda'),
                  const Text('Tanda tangani dengan jari di kotak ini.', style: TextStyle(color: _muted, fontSize: 15)),
                  const SizedBox(height: 10),
                  SizedBox(
                    height: 180,
                    child: DecoratedBox(
                      decoration: BoxDecoration(border: Border.all(color: _muted, width: 1.5), borderRadius: BorderRadius.circular(12)),
                      child: SignaturePad(key: _pad, onChanged: (ok) => setState(() => _signed = ok)),
                    ),
                  ),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton(
                      onPressed: _busy ? null : () => _pad.currentState!.clear(),
                      style: TextButton.styleFrom(foregroundColor: _teal, minimumSize: const Size(48, 48)),
                      child: const Text('Hapus dan ulangi', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                    ),
                  ),
                  FilledButton(
                    onPressed: _busy || !_signed ? null : _sign,
                    style: FilledButton.styleFrom(
                      backgroundColor: _teal,
                      minimumSize: const Size.fromHeight(50),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                    ),
                    child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : const Text('Setuju dan kirim tanda tangan'),
                  ),
                  const SizedBox(height: 10),
                  OutlinedButton(
                    onPressed: _busy ? null : _decline,
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Colors.red.shade800,
                      side: BorderSide(color: Colors.red.shade800, width: 1.5),
                      minimumSize: const Size.fromHeight(50),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                    ),
                    child: const Text('Tidak setuju, tulis alasan'),
                  ),
                  const SizedBox(height: 10),
                  const Text('Kalau tidak setuju, HR mendapat pemberitahuan dan ikatan tidak berlaku.', style: TextStyle(color: _muted, fontSize: 14, height: 1.45)),
                ]),
            ]),
          ),
        ),
      ),
    );
  }
}

const _body = TextStyle(fontSize: 16, height: 1.5, color: _ink);

Widget _title(String text) => Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Text(text, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 17)),
    );

Widget _card(List<Widget> children) => Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: Colors.white, border: Border.all(color: _line), borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
    );

Widget _row(String label, String value, {bool last = false}) => Container(
      padding: const EdgeInsets.symmetric(vertical: 10),
      decoration: last ? null : const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0xFFE2E8F0)))),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(width: 140, child: Text(label, style: const TextStyle(color: _muted, fontSize: 15))),
        Expanded(child: Text(value, textAlign: TextAlign.right, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15, height: 1.4))),
      ]),
    );

class _DeclineDialog extends StatefulWidget {
  const _DeclineDialog();

  @override
  State<_DeclineDialog> createState() => _DeclineDialogState();
}

class _DeclineDialogState extends State<_DeclineDialog> {
  final _text = TextEditingController();

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Kenapa tidak setuju?'),
        content: TextField(
          controller: _text,
          autofocus: true,
          minLines: 3,
          maxLines: 6,
          maxLength: 500,
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(hintText: 'Alasan ini dibaca HR', border: OutlineInputBorder()),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Kembali')),
          FilledButton(
            onPressed: _text.text.trim().isEmpty ? null : () => Navigator.pop(context, _text.text.trim()),
            style: FilledButton.styleFrom(backgroundColor: _teal),
            child: const Text('Kirim ke HR'),
          ),
        ],
      );
}

/// Beranda: surat training yang menunggu dibaca.
class TrainingBondCard extends StatelessWidget {
  const TrainingBondCard({super.key, required this.bond, required this.onClosed});
  final Map<String, dynamic> bond;
  final VoidCallback onClosed;

  @override
  Widget build(BuildContext context) => Card(
        margin: EdgeInsets.zero,
        color: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: _teal, width: 2)),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('Surat training: ${bond['title']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
            const SizedBox(height: 6),
            Text('Training ${contractDate(bond['date'] as String)}, dibayar perusahaan. Baca suratnya, lalu pilih setuju atau tidak setuju.',
                style: const TextStyle(fontSize: 15, height: 1.45)),
            const SizedBox(height: 14),
            FilledButton(
              onPressed: () async {
                await Navigator.push(context, MaterialPageRoute(builder: (_) => TrainingBondScreen(bond: bond)));
                onClosed();
              },
              style: FilledButton.styleFrom(
                backgroundColor: _teal,
                minimumSize: const Size.fromHeight(50),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              child: const Text('Baca surat'),
            ),
          ]),
        ),
      );
}
