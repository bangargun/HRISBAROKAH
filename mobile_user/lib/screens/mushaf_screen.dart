import 'dart:async';
import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../services/device.dart';

const _ink = Color(0xFF1F3242);
const _green = Color(0xFF1F7A4D);
const _orange = Color(0xFFE08A45);
String _msg(Object e) => e.toString().replaceAll('Exception: ', '');

/// Target khatam per periode gaji: kemajuan juz, lanjut membaca, dan rekaman yang ditunggu.
class QuranTargetCard extends StatefulWidget {
  const QuranTargetCard({super.key});

  @override
  State<QuranTargetCard> createState() => _QuranTargetCardState();
}

class _QuranTargetCardState extends State<QuranTargetCard> {
  Map<String, dynamic>? _d;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await ApiService.getMyWorship();
      if (mounted) {
        setState(() {
          _d = d;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = _msg(e));
    }
  }

  Future<void> _open(Widget screen) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
    _load();
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null) return Padding(padding: const EdgeInsets.only(bottom: 12), child: Text('Target bacaan belum bisa dimuat: $_error'));
    final d = _d;
    if (d == null) return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
    if (d['applies'] != true) {
      return d['religionMissing'] == true
          ? const Padding(padding: EdgeInsets.only(bottom: 12), child: Text('Agama Anda belum diisi, jadi bacaan belum dihitung. Minta HR melengkapinya.'))
          : const SizedBox.shrink();
    }
    final q = d['quran'] as Map;
    final r = d['reading'] as Map;
    final juz = r['juz'] as int, page = r['nextPage'] as int, first = r['juzPages']['first'] as int, last = r['juzPages']['last'] as int;
    final done = q['done'] as int, full = q['targetFull'] as int, target = q['target'] as int;
    final daysLeft = DateTime.parse(d['period']['end']).difference(DateUtils.dateOnly(DateTime.now())).inDays + 1;
    final pagesLeft = (full - done) * 20 - (page - first);
    final perDay = daysLeft > 0 ? (pagesLeft / daysLeft).ceil() : pagesLeft;
    return Card(
      color: Colors.white,
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (final c in d['checks'] as List)
            Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: const Color(0xFFC0602A), minimumSize: const Size.fromHeight(52)),
                onPressed: () => _open(JuzRecordingScreen(check: c as Map)),
                icon: const Icon(Icons.mic),
                label: Text('Rekam satu ayat untuk juz ${c['juz']}'),
              ),
            ),
          Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Expanded(child: Text('Juz selesai\n$done dari $full', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold, height: 1.3))),
            Text('Seharusnya hari ini $target'),
          ]),
          const SizedBox(height: 8),
          LinearProgressIndicator(value: full == 0 ? 0 : (done / full).clamp(0, 1).toDouble(), minHeight: 8, color: _green, backgroundColor: Colors.grey.shade300),
          const SizedBox(height: 14),
          GridView.count(
            crossAxisCount: 10,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 4,
            crossAxisSpacing: 4,
            children: [
              for (var n = 1; n <= 30; n++)
                Container(
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: n < juz ? _green : n == juz ? _orange : Colors.grey.shade300, borderRadius: BorderRadius.circular(4)),
                  child: Text('$n', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: n < juz ? Colors.white : _ink)),
                ),
            ],
          ),
          const SizedBox(height: 14),
          Text('Juz $juz, halaman ${page - first + 1} dari ${last - first + 1}', style: const TextStyle(fontWeight: FontWeight.w600)),
          Text(pagesLeft > 0
              ? 'Agar tepat waktu: $perDay halaman sehari, atau sekitar ${(perDay / 5).ceil()} halaman setiap selesai shalat.'
              : 'Target periode ini sudah tercapai.'),
          const SizedBox(height: 12),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: _green, minimumSize: const Size.fromHeight(52)),
            onPressed: () => _open(MushafPageScreen(page: page)),
            child: const Text('Lanjutkan membaca', style: TextStyle(fontSize: 16)),
          ),
          const SizedBox(height: 8),
          const Text('Belum lancar? Minta target sendiri ke kepala cabang, misalnya 5 juz.', style: TextStyle(fontSize: 13)),
        ]),
      ),
    );
  }
}

/// Satu halaman mushaf. Selesai hanya setelah digulir sampai akhir dan dibuka cukup lama.
class MushafPageScreen extends StatefulWidget {
  const MushafPageScreen({super.key, required this.page});
  final int page;

  @override
  State<MushafPageScreen> createState() => _MushafPageScreenState();
}

class _MushafPageScreenState extends State<MushafPageScreen> {
  final _scroll = ScrollController();
  late int _page = widget.page;
  Map<String, dynamic>? _d;
  DateTime? _openedAt;
  bool _atEnd = false, _saving = false;
  String? _error;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _scroll.addListener(_checkEnd);
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && _left > -2) setState(() {});
    });
    _load();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _scroll.dispose();
    super.dispose();
  }

  int get _left => _d == null || _openedAt == null ? 0 : (_d!['minSeconds'] as int) - DateTime.now().difference(_openedAt!).inSeconds;

  void _checkEnd() {
    if (!_atEnd && _scroll.hasClients && _scroll.position.extentAfter < 40) setState(() => _atEnd = true);
  }

  Future<void> _load() async {
    setState(() {
      _d = null;
      _error = null;
      _atEnd = false;
    });
    try {
      final d = await ApiService.getMushafPage(_page);
      if (!mounted) return;
      setState(() {
        _d = d;
        _openedAt = DateTime.now();
      });
      // Halaman pendek yang muat satu layar tidak perlu digulir
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _checkEnd();
      });
    } catch (e) {
      if (mounted) setState(() => _error = _msg(e));
    }
  }

  Future<void> _finish() async {
    setState(() => _saving = true);
    try {
      final r = await ApiService.finishMushafPage(_page);
      if (!mounted) return;
      if (r['juzDone'] != null) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Alhamdulillah, juz ${r['juzDone']} selesai. Rekam satu ayat supaya dihitung.')));
        Navigator.pop(context);
        return;
      }
      _page = r['nextPage'] as int;
      await _load();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(_msg(e))));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: Text(d == null ? 'Halaman $_page' : 'Juz ${d['juz']}, halaman $_page', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: _ink,
        foregroundColor: Colors.white,
      ),
      body: _error != null
          ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)), TextButton(onPressed: _load, child: const Text('Coba lagi'))]))
          : d == null
              ? const Center(child: CircularProgressIndicator())
              : SingleChildScrollView(
                  controller: _scroll,
                  padding: const EdgeInsets.all(20),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    for (final p in d['parts'] as List) ...[
                      Text('${p['nameLatin']}', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      const SizedBox(height: 12),
                      for (final a in p['ayahs'] as List) ...[
                        Text(a['arab'], textAlign: TextAlign.right, textDirection: TextDirection.rtl, style: const TextStyle(fontSize: 26, height: 1.9)),
                        const SizedBox(height: 6),
                        Text('${a['n']}. ${a['id']}', style: const TextStyle(fontSize: 14, height: 1.5)),
                        const Divider(height: 28),
                      ],
                    ],
                  ]),
                ),
      bottomNavigationBar: d == null
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                child: FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: _green, minimumSize: const Size.fromHeight(52)),
                  onPressed: d['isNext'] == true && _atEnd && _left <= 0 && !_saving ? _finish : null,
                  child: Text(!_atEnd ? 'Gulir sampai ayat terakhir' : _left > 0 ? 'Selesai halaman ini ($_left detik lagi)' : 'Selesai halaman ini', style: const TextStyle(fontSize: 16)),
                ),
              ),
            ),
    );
  }
}

/// Rekam satu ayat acak dari juz yang baru selesai.
class JuzRecordingScreen extends StatefulWidget {
  const JuzRecordingScreen({super.key, required this.check});
  final Map check;

  @override
  State<JuzRecordingScreen> createState() => _JuzRecordingScreenState();
}

class _JuzRecordingScreenState extends State<JuzRecordingScreen> {
  static const _maxSeconds = 60;
  final _recorder = VoiceRecorder();
  Timer? _timer;
  int _seconds = 0;
  bool _recording = false, _busy = false;
  String? _audio;

  @override
  void dispose() {
    _timer?.cancel();
    _recorder.dispose();
    super.dispose();
  }

  void _snack(Object e) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(_msg(e))));
  }

  Future<void> _start() async {
    setState(() => _busy = true);
    try {
      await _recorder.start();
      if (!mounted) return _recorder.dispose();
      setState(() {
        _recording = true;
        _audio = null;
        _seconds = 0;
      });
      _timer = Timer.periodic(const Duration(seconds: 1), (_) {
        setState(() => _seconds++);
        if (_seconds >= _maxSeconds) _stop();
      });
    } catch (e) {
      _snack(e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _stop() async {
    _timer?.cancel();
    final audio = await _recorder.stop();
    if (mounted) {
      setState(() {
        _recording = false;
        _audio = audio;
      });
    }
  }

  Future<void> _send() async {
    setState(() => _busy = true);
    try {
      await ApiService.sendJuzRecording(widget.check['id'], _audio!);
      _snack('Rekaman terkirim, juz ${widget.check['juz']} dihitung');
      if (mounted) Navigator.pop(context);
    } catch (e) {
      _snack(e);
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.check;
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(title: Text('Rekaman juz ${c['juz']}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)), backgroundColor: _ink, foregroundColor: Colors.white),
      body: ListView(padding: const EdgeInsets.all(20), children: [
        Text('Baca ayat ini dengan suara jelas', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
        Text('${c['surah']} ayat ${c['ayah']}'),
        const SizedBox(height: 20),
        Text(c['arab'], textAlign: TextAlign.right, textDirection: TextDirection.rtl, style: const TextStyle(fontSize: 28, height: 1.9)),
        const SizedBox(height: 24),
        if (_recording) Text('Merekam, $_seconds detik', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.bold)),
        if (!_recording && _audio != null) Text('Rekaman $_seconds detik siap dikirim', textAlign: TextAlign.center),
        const SizedBox(height: 12),
        FilledButton.icon(
          style: FilledButton.styleFrom(backgroundColor: const Color(0xFFC0602A), minimumSize: const Size.fromHeight(52)),
          onPressed: _busy ? null : _recording ? _stop : _start,
          icon: Icon(_recording ? Icons.stop : Icons.mic),
          label: Text(_recording ? 'Selesai merekam' : _audio == null ? 'Mulai merekam' : 'Rekam ulang'),
        ),
        if (_audio != null && !_recording) ...[
          const SizedBox(height: 10),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: _green, minimumSize: const Size.fromHeight(52)),
            onPressed: _busy ? null : _send,
            child: const Text('Kirim rekaman'),
          ),
        ],
        const SizedBox(height: 16),
        const Text('Kepala cabang mendengarkan sebagian rekaman sebagai uji petik. Rekaman dihapus setelah 1 bulan.', style: TextStyle(fontSize: 13)),
      ]),
    );
  }
}
