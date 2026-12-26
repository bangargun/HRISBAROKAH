import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';

const _ink = Color(0xFF1F3242);
String _hhmm(String iso) => DateFormat('HH.mm').format(DateTime.parse(iso).toLocal());
String _msg(Object e) => e.toString().replaceAll('Exception: ', '');

/// Shalat hari ini yang tercatat dari tablet outlet (staf Kantor: dari HP ini), dan pengaturan berhalangan.
class PrayerLogScreen extends StatefulWidget {
  const PrayerLogScreen({super.key});

  @override
  State<PrayerLogScreen> createState() => _PrayerLogScreenState();
}

class _PrayerLogScreenState extends State<PrayerLogScreen> {
  Map<String, dynamic>? _d;
  String? _error;
  bool _saving = false;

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

  Future<void> _excuse(bool on) async {
    setState(() => _saving = true);
    try {
      await ApiService.setWorshipExcuse(on);
      await _load();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(_msg(e))));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _tap() async {
    setState(() => _saving = true);
    String text;
    try {
      final r = await ApiService.tapPrayer();
      text = r['state'] == 'RETURNED' ? 'Selesai shalat, ${r['minutes']} menit' : 'Shalat tercatat. Kembali sebelum ${_hhmm(r['backBy'])}, lalu tekan Sudah kembali.';
      await _load();
    } catch (e) {
      text = _msg(e);
    }
    if (!mounted) return;
    setState(() => _saving = false);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  /// Kantor: satu tombol untuk mulai dan kembali, hanya saat bisa dipakai.
  Widget _tapButton(List<Map> today) {
    final now = DateTime.now();
    bool away(Map p) => p['log'] != null && p['log']['returnedAt'] == null && now.difference(DateTime.parse(p['log']['startedAt'])) < const Duration(minutes: 90);
    final back = today.any(away);
    final canStart = today.any((p) => p['log'] == null && !now.isBefore(DateTime.parse(p['start'])) && now.isBefore(DateTime.parse(p['end'])));
    if (!back && !canStart) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: FilledButton(
        style: FilledButton.styleFrom(backgroundColor: const Color(0xFF1F7A4D), minimumSize: const Size.fromHeight(52)),
        onPressed: _saving ? null : _tap,
        child: Text(back ? 'Sudah kembali' : 'Mulai shalat'),
      ),
    );
  }

  (String, String, Color, Color) _status(Map p) {
    final log = p['log'] as Map?;
    final now = DateTime.now();
    if (log != null) {
      final back = log['returnedAt'] as String?;
      return ('Tercatat', 'Mulai ${_hhmm(log['startedAt'])}${back == null ? ', belum tekan kembali' : ', kembali ${_hhmm(back)}'}', const Color(0xFF1F7A4D), Colors.white);
    }
    if (now.isBefore(DateTime.parse(p['start']))) return ('Nanti', 'Belum masuk waktu', Colors.grey.shade300, _ink);
    if (now.isBefore(DateTime.parse(p['end']))) return ('Sekarang', 'Bisa dicatat sampai ${_hhmm(p['end'])}', const Color(0xFFFFD54A), _ink);
    return ('Lewat', 'Tidak tercatat. Hanya dihitung bila di jam kerja.', Colors.grey.shade300, _ink);
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    return Scaffold(
      backgroundColor: const Color(0xFFEAEFF3),
      appBar: AppBar(title: const Text('Shalat hari ini', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)), backgroundColor: _ink, foregroundColor: Colors.white),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          if (_error != null) ...[
            Text(_error!, textAlign: TextAlign.center),
            TextButton(onPressed: _load, child: const Text('Coba lagi')),
          ] else if (d == null)
            const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
          else if (d['applies'] != true)
            Text(d['religionMissing'] == true ? 'Agama Anda belum diisi. Minta HR melengkapinya supaya shalat bisa dicatat.' : 'Catatan shalat tidak berlaku untuk Anda dan tidak mengurangi nilai.')
          else
            ..._content(d),
        ]),
      ),
    );
  }

  List<Widget> _content(Map d) {
    final prayer = d['prayer'] as Map;
    final excuse = d['excuse'] as Map?;
    final today = d['today'] as List?;
    return [
      if (today == null) const Text('Jadwal shalat cabang ini belum diatur oleh HR.'),
      if (d['byPhone'] == true && today != null) _tapButton(today.cast<Map>()),
      for (final p in (today ?? const []).cast<Map>())
        Builder(builder: (_) {
          final (label, text, bg, fg) = _status(p);
          final name = p['prayer'] as String;
          return Card(
            color: Colors.white,
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              title: Text('${name[0].toUpperCase()}${name.substring(1)}  ${_hhmm(p['start'])}', style: const TextStyle(fontWeight: FontWeight.w600)),
              subtitle: Text(text),
              trailing: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
                child: Text(label, style: TextStyle(color: fg, fontSize: 12, fontWeight: FontWeight.w600)),
              ),
            ),
          );
        }),
      const SizedBox(height: 8),
      const Text('Caranya', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
      const SizedBox(height: 4),
      Text(d['byPhone'] == true
          ? 'Sesudah absen masuk kantor, tekan Mulai shalat sebelum shalat, lalu Sudah kembali setelah selesai.'
          : 'Sebelum ke mushalla, absen di tablet outlet lalu tekan tombol Shalat. Selesai shalat, tekan tombol yang sama sekali lagi. Tidak memotong jatah istirahat.'),
      const SizedBox(height: 16),
      Text('Periode ini ${prayer['recorded']} dari ${prayer['due']} waktu shalat di jam kerja', style: const TextStyle(fontWeight: FontWeight.w600)),
      if (excuse != null) ...[
        const SizedBox(height: 16),
        Card(
          color: Colors.white,
          margin: EdgeInsets.zero,
          child: SwitchListTile(
            title: const Text('Sedang berhalangan hari ini', style: TextStyle(fontWeight: FontWeight.w600)),
            subtitle: Text('Hari itu tidak dihitung. Alasan tidak ditampilkan ke siapa pun. Terpakai ${excuse['used']} dari ${excuse['max']} hari periode ini.'),
            value: excuse['today'] == true,
            onChanged: _saving ? null : _excuse,
          ),
        ),
      ],
    ];
  }
}
