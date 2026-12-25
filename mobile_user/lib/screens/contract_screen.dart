import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';
import '../widgets/signature_pad.dart';
import 'face_camera_screen.dart';

const _ink = Color(0xFF0F172A);
const _teal = Color(0xFF0F766E);
const _mint = Color(0xFFCCFBF1);
const _line = Color(0xFFCBD5E1);
const _muted = Color(0xFF475569);

String _err(Object e) => e.toString().replaceAll('Exception: ', '');
String contractDate(String iso) => DateFormat('d MMMM yyyy', 'id_ID').format(DateTime.parse(iso).toLocal());

/// Kontrak yang ditawarkan, dalam satu kalimat.
String contractOffer(Map<String, dynamic> c) {
  if (c['permanent'] != true) return 'Kontrak waktu tertentu, sampai ${contractDate(c['expiredDate'] as String)}.';
  final end = c['probationEnd'] as String?;
  return end == null ? 'Karyawan tetap, tanpa masa percobaan.' : 'Karyawan tetap, dengan sisa masa percobaan sampai ${contractDate(end)}.';
}

String _tenure(int months) {
  final parts = [if (months >= 12) '${months ~/ 12} tahun', if (months % 12 > 0) '${months % 12} bulan'];
  return parts.isEmpty ? 'Kurang dari 1 bulan' : parts.join(' ');
}

enum _Step { data, article, waiting, summary, sign, done }

/// Membaca kontrak kerja: periksa data diri, baca per pasal lalu setuju atau tidak, ringkasan dan selfie, tanda tangan.
/// Setiap jawaban langsung tersimpan di server, jadi boleh berhenti dan dilanjutkan nanti.
class ContractScreen extends StatefulWidget {
  const ContractScreen({super.key, required this.contract});
  final Map<String, dynamic> contract;

  @override
  State<ContractScreen> createState() => _ContractScreenState();
}

class _ContractScreenState extends State<ContractScreen> {
  late Map<String, dynamic> _c = widget.contract;
  late _Step _step;
  int _index = 0;
  // Baca ulang dari ringkasan: "lanjut" berjalan urut, tidak melompat ke pasal yang belum dijawab
  bool _review = false;
  bool _atEnd = false;
  bool _busy = false;
  bool _signed = false;
  String? _selfie;
  final _scroll = ScrollController();
  final _pad = GlobalKey<SignaturePadState>();

  List<Map<String, dynamic>> get _articles => (_c['articles'] as List).cast<Map<String, dynamic>>();
  Map<String, dynamic> get _data => _c['data'] as Map<String, dynamic>;
  bool _agreed(Map<String, dynamic> part) => (part['answer'] as Map?)?['agreed'] == true;
  int get _agreedCount => _articles.where(_agreed).length;

  @override
  void initState() {
    super.initState();
    _scroll.addListener(_checkEnd);
    _resume();
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  /// Bagian berikutnya yang perlu dibuka: yang belum dijawab, lalu keberatan, lalu ringkasan.
  void _resume() {
    _review = false;
    final open = _articles.indexWhere((a) => a['answer'] == null);
    if (_c['crewSignedAt'] != null) {
      _step = _Step.done;
    } else if (_data['answer'] == null) {
      _step = _Step.data;
    } else if (open >= 0) {
      _step = _Step.article;
      _index = open;
    } else {
      _step = _c['complete'] == true ? _Step.summary : _Step.waiting;
    }
    _toTop();
  }

  void _toTop() {
    _atEnd = false;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (_scroll.hasClients) _scroll.jumpTo(0);
      _checkEnd();
    });
  }

  void _checkEnd() {
    if (_atEnd || !_scroll.hasClients) return;
    if (_scroll.position.pixels >= _scroll.position.maxScrollExtent - 12) setState(() => _atEnd = true);
  }

  void _open(_Step step, [int index = 0]) => setState(() {
        _step = step;
        _index = index;
        _toTop();
      });

  void _snack(String text, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text), backgroundColor: error ? Colors.red.shade800 : _teal));
  }

  /// Jalankan panggilan server; jawabannya kontrak terbaru. Bila isi baru diubah HR, muat ulang dari server.
  Future<bool> _call(Future<Map<String, dynamic>> Function() run) async {
    setState(() => _busy = true);
    try {
      final next = (await run())['pending'] as Map<String, dynamic>?;
      if (!mounted) return false;
      if (next == null) {
        Navigator.pop(context);
        return false;
      }
      setState(() => _c = next);
      return true;
    } catch (e) {
      _snack(_err(e), error: true);
      await _reload();
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reload() async {
    try {
      final next = (await ApiService.getMyContract())['pending'] as Map<String, dynamic>?;
      if (!mounted) return;
      if (next == null) {
        Navigator.pop(context);
      } else if (next['code'] != _c['code'] || next['crewSignedAt'] != _c['crewSignedAt']) {
        setState(() {
          _c = next;
          _resume();
        });
      }
    } catch (_) {
      // Sedang offline: pesan galat pertama sudah tampil, jawaban sebelumnya aman di server
    }
  }

  Future<void> _answer(Map<String, dynamic> part, {String? reason}) async {
    final isArticle = _step == _Step.article;
    if (reason != null || !_agreed(part)) {
      final ok = await _call(() => ApiService.answerContract(_c['id'] as String, part['hash'] as String, reason: reason));
      if (!ok || !mounted) return;
    }
    if (_review && isArticle) {
      return _index + 1 < _articles.length ? _open(_Step.article, _index + 1) : setState(_resume);
    }
    setState(_resume);
  }

  Future<void> _disagree(Map<String, dynamic> part, String title, String hint) async {
    final reason = await Navigator.push<String>(
      context,
      MaterialPageRoute(builder: (_) => _ReasonScreen(title: title, hint: hint)),
    );
    if (reason != null && mounted) await _answer(part, reason: reason);
  }

  Future<void> _takeSelfie() async {
    final photo = await FaceCameraScreen.capture(context, title: 'Selfie sebagai bukti');
    if (photo == null || !mounted) return;
    _selfie = photo;
    _open(_Step.sign);
  }

  Future<void> _send() async {
    final signature = await _pad.currentState!.toPngBase64();
    final ok = await _call(() => ApiService.signContract(_c['id'] as String, code: _c['code'] as String, selfieBase64: _selfie!, signatureBase64: signature));
    if (ok && mounted) setState(_resume);
  }

  @override
  Widget build(BuildContext context) {
    final a = _articles;
    final (String title, String sub) = switch (_step) {
      _Step.data => ('Kontrak kerja', 'Langkah pertama: periksa data Anda'),
      _Step.article => ('Pasal ${_index + 1} dari ${a.length}', a[_index]['title'] as String),
      _Step.waiting => (_c['stage'] == 'OBJECTION' ? 'Menunggu HR' : 'Jawaban HR', '$_agreedCount dari ${a.length} pasal disetujui'),
      _Step.summary => ('Ringkasan', '$_agreedCount dari ${a.length} pasal disetujui'),
      _Step.sign => ('Tanda tangan', 'Langkah terakhir di HP'),
      _Step.done => ('Kontrak kerja', _c['docNumber'] as String),
    };
    final progress = switch (_step) { _Step.data => 0.0, _Step.article => (_index + 1) / a.length, _ => _agreedCount / a.length };
    return Scaffold(
      backgroundColor: const Color(0xFFF1F5F9),
      appBar: AppBar(
        backgroundColor: _ink,
        foregroundColor: Colors.white,
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          Text(sub, style: const TextStyle(fontSize: 13, color: Color(0xFFCBD5E1))),
        ]),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(6),
          child: LinearProgressIndicator(value: progress, minHeight: 6, color: const Color(0xFF2DD4BF), backgroundColor: const Color(0xFF334155)),
        ),
      ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Column(children: [
              Expanded(
                child: _step == _Step.sign
                    ? _signBody()
                    : ListView(
                        controller: _scroll,
                        padding: const EdgeInsets.all(16),
                        children: switch (_step) {
                          _Step.data => _dataBody(),
                          _Step.article => _articleBody(a[_index]),
                          _Step.waiting => _waitingBody(),
                          _Step.summary => _summaryBody(),
                          _ => _doneBody(),
                        },
                      ),
              ),
              if (_step != _Step.done) _actions(),
            ]),
          ),
        ),
      ),
    );
  }

  // ---------- isi tiap langkah ----------

  List<Widget> _dataBody() => [
        ..._answerNotes(_data),
        _card([
          _row('Nama', _data['name']),
          if (_data['birthDate'] != null) _row('Tanggal lahir', contractDate(_data['birthDate'] as String)),
          _row('Alamat KTP', _data['address']),
          _row('Jabatan', _data['position']),
          _row('Penempatan', _data['outlet']),
          _row('Tanggal masuk', contractDate(_data['joinDate'] as String)),
          _row('Lama bekerja', _tenure(_data['monthsWorked'] as int), last: true),
        ]),
        const SizedBox(height: 12),
        _mintBox('Kontrak yang ditawarkan', '${contractOffer(_c)} Berlaku mulai ${contractDate(_c['effectiveDate'] as String)}.'),
      ];

  List<Widget> _articleBody(Map<String, dynamic> a) => [
        ..._answerNotes(a),
        if (a['summary'] != null) ...[_mintBox('Singkatnya', a['summary'] as String), const SizedBox(height: 12)],
        _card([
          for (final line in (a['text'] as String).split('\n').where((l) => l.trim().isNotEmpty)) _paragraph(line),
        ]),
      ];

  List<Widget> _waitingBody() {
    final objections = [
      if (!_agreed(_data)) (_data, 'Data diri', () => _open(_Step.data)),
      for (final (i, a) in _articles.indexed)
        if (!_agreed(a)) (a, 'Pasal ${i + 1}: ${a['title']}', () => _open(_Step.article, i)),
    ];
    return [
      const Text('Kontrak bisa ditandatangani setelah semua bagian ini Anda setujui.', style: TextStyle(fontSize: 15, height: 1.45)),
      const SizedBox(height: 12),
      for (final (part, title, open) in objections) ...[
        _card([
          Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 8),
          Text('Alasan Anda: ${(part['answer'] as Map)['reason']}', style: const TextStyle(fontSize: 15, height: 1.45)),
          const SizedBox(height: 8),
          Text(
            (part['answer'] as Map)['reply'] == null ? 'HR belum menjawab.' : 'Jawaban HR: ${(part['answer'] as Map)['reply']}',
            style: TextStyle(fontSize: 15, height: 1.45, color: (part['answer'] as Map)['reply'] == null ? _muted : _teal, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 12),
          SizedBox(width: double.infinity, child: _outline('Baca lagi', open)),
        ]),
        const SizedBox(height: 12),
      ],
    ];
  }

  List<Widget> _summaryBody() => [
        _card([
          _row('Jenis kontrak', _c['permanent'] == true ? 'Karyawan tetap' : 'Waktu tertentu'),
          _row('Mulai berlaku', contractDate(_c['effectiveDate'] as String)),
          if (_c['probationEnd'] != null) _row('Percobaan sampai', contractDate(_c['probationEnd'] as String)),
          if (_c['expiredDate'] != null) _row('Berakhir', contractDate(_c['expiredDate'] as String)),
          if (_c['wage'] != null) _row('Upah', _c['wage']),
          _row('Penanda tangan', _c['signatory'], last: true),
        ]),
        const SizedBox(height: 12),
        _card([
          const Center(child: Icon(Icons.add_a_photo_outlined, size: 56, color: _teal)),
          const SizedBox(height: 8),
          const Center(child: Text('Selfie sebagai bukti', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16))),
          const SizedBox(height: 4),
          const Text('Untuk memastikan yang menyetujui adalah Anda sendiri.', textAlign: TextAlign.center, style: TextStyle(color: _muted, fontSize: 15)),
        ]),
      ];

  Widget _signBody() => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('Tanda tangani dengan jari', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 6),
          Text('Saya sudah membaca dan menyetujui ${_articles.length} pasal dengan sadar dan tanpa paksaan.',
              style: const TextStyle(fontSize: 15, height: 1.45, color: _muted)),
          const SizedBox(height: 12),
          Flexible(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 240),
              child: DecoratedBox(
                decoration: BoxDecoration(color: Colors.white, border: Border.all(color: _muted, width: 1.5), borderRadius: BorderRadius.circular(12)),
                child: SignaturePad(key: _pad, onChanged: (ok) => setState(() => _signed = ok)),
              ),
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
          const Text('Setelah dikirim, HR mencetak kontrak untuk ditandatangani Anda dan perusahaan di kertas.',
              style: TextStyle(fontSize: 14, height: 1.45, color: _muted)),
        ]),
      );

  List<Widget> _doneBody() => [
        _mintBox('Persetujuan Anda sudah terkirim',
            'Anda menandatangani di HP pada ${contractDate(_c['crewSignedAt'] as String)}. HR akan mencetak kontrak ini untuk ditandatangani di kertas. Salinannya muncul di Profil setelah selesai.'),
        const SizedBox(height: 12),
        for (final (i, a) in _articles.indexed) ...[
          _card([
            Text('Pasal ${i + 1}: ${a['title']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
            const SizedBox(height: 8),
            for (final line in (a['text'] as String).split('\n').where((l) => l.trim().isNotEmpty)) _paragraph(line),
          ]),
          const SizedBox(height: 12),
        ],
      ];

  /// Perubahan dari HR, dan keberatan sebelumnya beserta jawabannya.
  List<Widget> _answerNotes(Map<String, dynamic> part) {
    final ans = part['answer'] as Map?;
    return [
      if (ans == null && _c['edited'] == true) ...[
        _note('Bagian ini diubah HR. Baca lagi sebelum menjawab.'),
        const SizedBox(height: 12),
      ],
      if (ans != null && ans['agreed'] != true) ...[
        _note('Alasan Anda: ${ans['reason']}\n${ans['reply'] == null ? 'HR belum menjawab.' : 'Jawaban HR: ${ans['reply']}'}'),
        const SizedBox(height: 12),
      ],
    ];
  }

  // ---------- tombol bawah ----------

  Widget _actions() {
    final List<Widget> buttons = switch (_step) {
      _Step.data => [
          _primary('Data saya benar', _atEnd ? () => _answer(_data) : null),
          _outline('Ada yang salah', () => _disagree(_data, 'Data apa yang salah?', 'Contoh: tanggal masuk saya seharusnya 1 Oktober')),
        ],
      _Step.article => [
          _primary(_agreed(_articles[_index]) ? 'Lanjut' : 'Setuju, lanjut', _atEnd ? () => _answer(_articles[_index]) : null),
          _outline('Tidak setuju', () => _disagree(_articles[_index], 'Apa yang tidak Anda setujui?', 'Tulis bagian yang kurang jelas atau tidak cocok'), red: true),
        ],
      _Step.summary => [
          _primary('Ambil selfie', _takeSelfie),
          _outline('Baca ulang pasal', () {
            _review = true;
            _open(_Step.article);
          }),
        ],
      _Step.sign => [_primary('Kirim tanda tangan', _signed ? _send : null), _outline('Ulangi selfie', _takeSelfie)],
      _ => [_primary('Tutup', () => Navigator.pop(context))],
    };
    final needScroll = !_atEnd && (_step == _Step.data || _step == _Step.article);
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
      decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: _line))),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (needScroll)
          const Padding(
            padding: EdgeInsets.only(bottom: 8),
            child: Text('Gulir sampai bawah untuk melanjutkan', textAlign: TextAlign.center, style: TextStyle(fontSize: 14, color: _muted)),
          ),
        for (final (i, b) in buttons.indexed) ...[if (i > 0) const SizedBox(height: 10), b],
      ]),
    );
  }

  Widget _primary(String label, VoidCallback? onPressed) => FilledButton(
        onPressed: _busy ? null : onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: _teal,
          minimumSize: const Size.fromHeight(50),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
        ),
        child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5)) : Text(label),
      );

  Widget _outline(String label, VoidCallback onPressed, {bool red = false}) => OutlinedButton(
        onPressed: _busy ? null : onPressed,
        style: OutlinedButton.styleFrom(
          foregroundColor: red ? Colors.red.shade800 : _ink,
          side: BorderSide(color: red ? Colors.red.shade800 : const Color(0xFF94A3B8), width: 1.5),
          minimumSize: const Size.fromHeight(50),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
        ),
        child: Text(label),
      );
}

// ---------- potongan tampilan ----------

Widget _card(List<Widget> children) => Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: Colors.white, border: Border.all(color: _line), borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
    );

Widget _mintBox(String title, String text) => Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: _mint, border: Border.all(color: const Color(0xFF5EEAD4)), borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: const TextStyle(color: Color(0xFF115E59), fontWeight: FontWeight.bold, fontSize: 14)),
        const SizedBox(height: 4),
        Text(text, style: const TextStyle(fontSize: 16, height: 1.45, color: _ink)),
      ]),
    );

Widget _note(String text) => Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: Colors.amber.shade100, border: Border.all(color: Colors.amber.shade700), borderRadius: BorderRadius.circular(14)),
      child: Text(text, style: const TextStyle(fontSize: 15, height: 1.45, color: _ink)),
    );

Widget _row(String label, Object? value, {bool last = false}) => Container(
      padding: const EdgeInsets.symmetric(vertical: 10),
      decoration: last ? null : const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0xFFE2E8F0)))),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(width: 118, child: Text(label, style: const TextStyle(color: _muted, fontSize: 15))),
        Expanded(child: Text('${value ?? '-'}', textAlign: TextAlign.right, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15, height: 1.4))),
      ]),
    );

/// Satu butir pasal: "1. Isi" menjadi nomor yang menjorok.
Widget _paragraph(String line) {
  final m = RegExp(r'^(\d+\.)\s+(.*)$').firstMatch(line.trim());
  const style = TextStyle(fontSize: 16, height: 1.5, color: _ink);
  return Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: m == null
        ? Text(line.trim(), style: style)
        : Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 28, child: Text(m[1]!, style: style)),
            Expanded(child: Text(m[2]!, style: style)),
          ]),
  );
}

/// Alasan tidak setuju; dikembalikan lewat Navigator.pop.
class _ReasonScreen extends StatefulWidget {
  const _ReasonScreen({required this.title, required this.hint});
  final String title;
  final String hint;

  @override
  State<_ReasonScreen> createState() => _ReasonScreenState();
}

class _ReasonScreenState extends State<_ReasonScreen> {
  final _text = TextEditingController();

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(backgroundColor: _ink, foregroundColor: Colors.white, title: const Text('Kirim ke HR')),
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 560),
              child: ListView(padding: const EdgeInsets.all(16), children: [
                Text(widget.title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                const SizedBox(height: 6),
                const Text('Alasan ini dibaca HR. HR akan menjelaskan atau mengubahnya.', style: TextStyle(fontSize: 15, height: 1.45, color: _muted)),
                const SizedBox(height: 12),
                TextField(
                  controller: _text,
                  autofocus: true,
                  minLines: 4,
                  maxLines: 8,
                  maxLength: 500,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(hintText: widget.hint, border: const OutlineInputBorder(), filled: true, fillColor: Colors.white),
                ),
                const SizedBox(height: 8),
                const Text('Anda tetap bisa membaca pasal berikutnya. Kontrak belum bisa ditandatangani sampai bagian ini selesai dibahas.',
                    style: TextStyle(fontSize: 14, height: 1.45, color: _muted)),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: _text.text.trim().isEmpty ? null : () => Navigator.pop(context, _text.text.trim()),
                  style: FilledButton.styleFrom(
                    backgroundColor: _teal,
                    minimumSize: const Size.fromHeight(50),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  child: const Text('Kirim dan lanjut'),
                ),
              ]),
            ),
          ),
        ),
      );
}
