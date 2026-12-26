import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../attendance_only.dart';
import '../screens/face_camera_screen.dart';
import '../screens/prayer_log_screen.dart';
import '../screens/quran_screen.dart';
import '../services/api_service.dart';
import '../services/device.dart';

const _ink = Color(0xFF1F3242);
const _green = Color(0xFF1F7A4D);
const _title = TextStyle(fontWeight: FontWeight.bold, fontSize: 16);
String _hhmm(String iso) => DateFormat('HH.mm').format(DateTime.parse(iso).toLocal());
String _day(String ymd) => DateFormat('EEEE d MMMM', 'id_ID').format(DateTime.parse(ymd));
String _msg(Object e) => e.toString().replaceAll('Exception: ', '');
String _long(int m) => m < 60 ? '$m menit' : '${m ~/ 60} jam${m % 60 == 0 ? '' : ' ${m % 60} menit'}';

/// Pekerjaan admin Kantor yang dinilai: kunjungan resto, laporan yang ditunggu, Al-Qur'an, dan shalat.
/// Tidak menampilkan apa pun untuk staf yang tidak mengawasi resto.
class OfficeWorkCard extends StatefulWidget {
  const OfficeWorkCard({super.key, required this.now});
  final DateTime now;

  @override
  State<OfficeWorkCard> createState() => _OfficeWorkCardState();
}

class _OfficeWorkCardState extends State<OfficeWorkCard> {
  Map<String, dynamic>? _d;
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await ApiService.getMyOfficeKpi();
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

  int _minutesSince(String iso) => widget.now.difference(DateTime.parse(iso)).inMinutes.clamp(0, 1440);

  Future<void> _visit(Map outlet, {String? startedAt}) async {
    final starting = startedAt == null;
    final min = _d!['minVisitMins'] as int;
    if (!starting && _minutesSince(startedAt) < min) {
      final sure = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text('Belum genap ${_long(min)}'),
          content: const Text('Kalau pulang sekarang, kunjungan ini belum dihitung.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Tetap pulang')),
            FilledButton(onPressed: () => Navigator.pop(c, false), child: const Text('Lanjut kunjungan')),
          ],
        ),
      );
      if (sure != true || !mounted) return;
    }
    setState(() => _busy = true);
    try {
      final at = await currentPosition();
      if (at == null) throw Exception('Lokasi HP tidak terbaca. Nyalakan lokasi dan izinkan untuk aplikasi ini, lalu coba lagi.');
      if (!mounted) return;
      final photo = await FaceCameraScreen.capture(context, title: starting ? 'Selfie masuk kunjungan' : 'Selfie pulang kunjungan');
      if (photo == null) return;
      await ApiService.officeVisit(start: starting, outletId: outlet['id'], latitude: at.latitude, longitude: at.longitude, photoBase64: photo);
      _snack(starting ? 'Kunjungan dimulai' : 'Kunjungan selesai dicatat');
      await _load();
    } catch (e) {
      _snack(_msg(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _snack(String text, {bool error = false}) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text), backgroundColor: error ? Colors.red.shade800 : _green));
  }

  Widget _box(List<Widget> children) => Card(
        color: Colors.white,
        margin: const EdgeInsets.only(bottom: 8),
        child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children)),
      );

  Widget _button(String label, Color color, VoidCallback? onTap) => Padding(
        padding: const EdgeInsets.only(top: 12),
        child: FilledButton(
          style: FilledButton.styleFrom(backgroundColor: color, minimumSize: const Size.fromHeight(48)),
          onPressed: _busy ? null : onTap,
          child: Text(label),
        ),
      );

  Widget _outlet(Map o, bool otherOpen) {
    final min = _d!['minVisitMins'] as int;
    final visits = (o['visits'] as List).cast<Map>();
    final open = visits.where((v) => v['endAt'] == null).firstOrNull;
    final ended = visits.where((v) => v['endAt'] != null).toList();
    final done = ended.any((v) => (v['minutes'] as int) >= min);
    final spent = open == null ? 0 : _minutesSince(open['startAt']);
    return _box([
      Row(children: [
        Expanded(child: Text(o['name'], style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15))),
        if (done) const Text('Selesai', style: TextStyle(color: _green, fontWeight: FontWeight.bold)),
      ]),
      for (final v in ended) Text('${_hhmm(v['startAt'])} sampai ${_hhmm(v['endAt'])}, ${_long(v['minutes'])}${(v['minutes'] as int) < min ? ' (kurang dari ${_long(min)})' : ''}'),
      if (open != null) ...[
        const SizedBox(height: 4),
        Text('Masuk pukul ${_hhmm(open['startAt'])}'),
        Text(_long(spent), style: const TextStyle(fontSize: 28, fontWeight: FontWeight.bold, color: _ink)),
        const SizedBox(height: 6),
        LinearProgressIndicator(value: (spent / min).clamp(0, 1).toDouble(), minHeight: 8, color: _green, backgroundColor: Colors.grey.shade300, borderRadius: BorderRadius.circular(4)),
        const SizedBox(height: 6),
        Text(spent >= min ? 'Sudah genap ${_long(min)}. Jangan lupa absen pulang.' : '${_long(min - spent)} lagi genap ${_long(min)}'),
        _button('Absen pulang kunjungan', Colors.deepOrange.shade800, () => _visit(o, startedAt: open['startAt'])),
      ] else if (!done) ...[
        if (ended.isEmpty) Text('Belum dikunjungi. Minimal ${_long(min)}.'),
        _button('Absen masuk kunjungan', Colors.teal.shade800, otherOpen ? null : () => _visit(o)),
      ],
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    if (_error != null && d == null) {
      return _box([Text('Kunjungan resto gagal dimuat. $_error'), TextButton(onPressed: _load, child: const Text('Coba lagi'))]);
    }
    if (d == null || d['applies'] != true) return const SizedBox.shrink();
    final outlets = (d['outlets'] as List).cast<Map>();
    final waiting = (d['waiting'] as List).cast<Map>();
    final anyOpen = outlets.any((o) => (o['visits'] as List).any((v) => v['endAt'] == null));
    final start = d['startDate'] as String;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SizedBox(height: 12),
      const Text('Kunjungan resto hari ini', style: _title),
      const SizedBox(height: 8),
      if (d['workday'] != true) const Padding(padding: EdgeInsets.only(bottom: 8), child: Text('Hari ini libur, jadi tidak wajib berkunjung.')),
      if (DateFormat('yyyy-MM-dd').format(widget.now).compareTo(start) < 0) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('Penilaian mulai ${_day(start)}.')),
      for (final o in outlets) _outlet(o, anyOpen),
      Text(_busy ? 'Memproses…' : 'Waktunya bebas. Absen dengan selfie, dan HP harus berada di resto itu. Kunjungan tidak menggantikan absen kantor.', style: const TextStyle(fontSize: 12, color: Colors.black54)),
      const SizedBox(height: 16),
      const Text('Laporan harian', style: _title),
      const SizedBox(height: 8),
      _box([
        if (d['mrisError'] != null)
          const Text('Laporan di MRIS sedang tidak terbaca. Coba lagi nanti.')
        else if (waiting.isEmpty)
          const Text('Tidak ada laporan yang tertunda.')
        else
          for (final w in waiting) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text('${w['outlet']}, ${_day(w['date'])}\nPaling lambat ${_day(w['deadline'])} pukul 23.59')),
        const Text('Dikerjakan di MRIS, terbaca sendiri di sini.', style: TextStyle(fontSize: 12, color: Colors.black54)),
      ]),
      // Selama menu lain ditutup, bacaan dan shalat admin dibuka dari sini
      if (attendanceOnly)
        Row(children: [
          Expanded(child: _button("Al-Qur'an", Colors.green.shade800, () => Navigator.push(context, MaterialPageRoute(builder: (_) => const QuranScreen())))),
          const SizedBox(width: 12),
          Expanded(child: _button('Shalat', Colors.teal.shade800, () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PrayerLogScreen())))),
        ]),
    ]);
  }
}
