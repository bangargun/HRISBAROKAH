import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';
import '../services/device.dart';

const _ink = Color(0xFF1F3242);
const _canvas = Color(0xFFEAEFF3);
String _hhmm(String iso) => DateFormat('HH.mm').format(DateTime.parse(iso).toLocal());
String _msg(Object e) => e.toString().replaceAll('Exception: ', '');

/// Tugas berfoto hari ini dan nilai tugas periode gaji berjalan.
class TasksScreen extends StatefulWidget {
  const TasksScreen({super.key});

  @override
  State<TasksScreen> createState() => _TasksScreenState();
}

class _TasksScreenState extends State<TasksScreen> {
  Map<String, dynamic>? _data;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await ApiService.getMyTasks();
      if (mounted) {
        setState(() {
          _data = d;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = _msg(e));
    }
  }

  (String, Color, Color) _badge(Map t) => switch (t['state']) {
        'OPEN' => ('Belum', Colors.grey.shade300, _ink),
        'RETAKE' => ('Foto ulang', const Color(0xFFFFD54A), _ink),
        'WAITING' => ('Menunggu nilai', const Color(0xFFFFD54A), _ink),
        'RATED' => ('Nilai ${t['score']}', const Color(0xFF1F7A4D), Colors.white),
        _ => ('Tidak dilaporkan', const Color(0xFFB3261E), Colors.white),
      };

  @override
  Widget build(BuildContext context) {
    final d = _data;
    final tasks = (d?['tasks'] as List?) ?? const [];
    final today = [for (final t in tasks) if (t['date'] == d?['today'] || t['state'] == 'RETAKE') t as Map];
    final earlier = [for (final t in tasks) if (!today.contains(t)) t as Map];
    final s = d?['summary'] as Map?;
    return Scaffold(
      backgroundColor: _canvas,
      appBar: AppBar(
        title: const Text('Tugas saya', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: _ink,
        foregroundColor: Colors.white,
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_error != null) ...[
              Text(_error!, textAlign: TextAlign.center),
              TextButton(onPressed: _load, child: const Text('Coba lagi')),
            ] else if (d == null)
              const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
            else ...[
              const Text('Hari ini', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
              const SizedBox(height: 8),
              if (today.isEmpty) const Text('Belum ada tugas hari ini.'),
              ...today.map(_tile),
              if (s != null) ...[
                const SizedBox(height: 16),
                Card(
                  color: Colors.white,
                  margin: EdgeInsets.zero,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          const Text('Nilai tugas periode ini', style: TextStyle(fontWeight: FontWeight.w600)),
                          const SizedBox(height: 2),
                          Text('${s['rated']} dinilai, ${s['waiting']} menunggu, ${s['missed']} tidak dilaporkan'),
                        ]),
                      ),
                      Text(s['value'] == null ? '–' : (s['value'] as num).toStringAsFixed(0), style: const TextStyle(fontSize: 28, fontWeight: FontWeight.bold)),
                    ]),
                  ),
                ),
              ],
              if (earlier.isNotEmpty) ...[
                const SizedBox(height: 20),
                const Text('Sebelumnya', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                const SizedBox(height: 8),
                ...earlier.map(_tile),
              ],
            ],
          ],
        ),
      ),
    );
  }

  Widget _tile(Map t) {
    final (label, bg, fg) = _badge(t);
    final due = t['state'] == 'RETAKE' ? t['retakeDueAt'] : t['dueAt'];
    final isToday = t['date'] == _data?['today'];
    return Card(
      color: Colors.white,
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        title: Text(t['title'], style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Text('${isToday ? '' : '${DateFormat('d MMM', 'id_ID').format(DateTime.parse(t['date']))}, '}batas ${_hhmm(due as String)}'),
        trailing: Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
          child: Text(label, style: TextStyle(color: fg, fontSize: 12, fontWeight: FontWeight.w600)),
        ),
        onTap: () async {
          await Navigator.push(context, MaterialPageRoute(builder: (_) => TaskDetailScreen(task: t)));
          _load();
        },
      ),
    );
  }
}

class TaskDetailScreen extends StatefulWidget {
  const TaskDetailScreen({super.key, required this.task});
  final Map task;

  @override
  State<TaskDetailScreen> createState() => _TaskDetailScreenState();
}

class _TaskDetailScreenState extends State<TaskDetailScreen> {
  final _picker = ImagePicker();
  final _note = TextEditingController();
  Uint8List? _before;
  Uint8List? _photo;
  bool _sending = false;

  Map get t => widget.task;
  Map? get type => t['type'] as Map?;
  bool get _open => t['state'] == 'OPEN' || t['state'] == 'RETAKE';
  bool get _needsBefore => type?['needsBefore'] == true;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _take({required bool before}) async {
    try {
      // Hanya kamera; diperkecil agar di bawah batas 2 MB server
      final file = await _picker.pickImage(source: ImageSource.camera, maxWidth: 1600, maxHeight: 1600, imageQuality: 80);
      final bytes = await file?.readAsBytes();
      if (bytes != null && mounted) setState(() => before ? _before = bytes : _photo = bytes);
    } catch (_) {
      _snack('Kamera tidak bisa dibuka. Izinkan kamera untuk aplikasi ini.');
    }
  }

  Future<void> _send() async {
    setState(() => _sending = true);
    try {
      final at = await currentPosition();
      await ApiService.submitTask(t['id'], {
        'photoBase64': base64Encode(_photo!),
        if (_before != null) 'beforeBase64': base64Encode(_before!),
        if (_note.text.trim().isNotEmpty) 'note': _note.text.trim(),
        if (at != null) 'latitude': at.latitude,
        if (at != null) 'longitude': at.longitude,
      });
      _snack(at == null ? 'Tugas terkirim. Lokasi HP tidak terbaca, ini akan terlihat oleh penilai.' : 'Tugas terkirim, menunggu dinilai');
      if (mounted) Navigator.pop(context);
    } catch (e) {
      _snack(_msg(e));
      if (mounted) setState(() => _sending = false);
    }
  }

  void _snack(String text) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  @override
  Widget build(BuildContext context) {
    final fromReport = type?['proof'] == 'DAILY_REPORT';
    final example = type?['exampleUrl'] as String?;
    final score = t['score'] as int?;
    final ready = _photo != null && (!_needsBefore || _before != null || t['beforePhotoUrl'] != null);
    return Scaffold(
      backgroundColor: _canvas,
      appBar: AppBar(title: Text(t['title'], style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)), backgroundColor: _ink, foregroundColor: Colors.white),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (score != null)
          _card([
            Text('Nilai $score dari 5', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold)),
            Text('Dihitung ${score * 20} dari 100. Dinilai oleh ${t['ratedByName']}.'),
            if (t['reviewNote'] != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text('Catatan: ${t['reviewNote']}')),
          ])
        else if (t['state'] == 'WAITING')
          _card([Text('Terkirim ${_hhmm(t['submittedAt'])}, menunggu dinilai.', style: const TextStyle(fontWeight: FontWeight.w600))])
        else if (t['state'] == 'MISSED')
          _card([const Text('Tidak dilaporkan sampai batas waktu. Dihitung 0, kecuali Anda libur, sakit, atau tidak masuk hari itu.')])
        else if (t['state'] == 'RETAKE')
          _card([
            const Text('Diminta foto ulang', style: TextStyle(fontWeight: FontWeight.bold)),
            Text('${t['retakeNote']}'),
            Text('Kirim paling lambat ${_hhmm(t['retakeDueAt'])}. Hanya sekali kesempatan.'),
          ]),
        for (final url in [t['beforePhotoUrl'], t['photoUrl']].whereType<String>())
          if (_photo == null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.network('${ApiService.backendOrigin}$url', semanticLabel: 'Foto yang dikirim')),
            ),
        _card([
          Text('Batas ${_hhmm(t['dueAt'])}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 10),
          if (example != null) ...[
            const Text('Contoh foto yang benar', style: TextStyle(fontWeight: FontWeight.w600)),
            const SizedBox(height: 6),
            ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.network('${ApiService.backendOrigin}$example', semanticLabel: 'Contoh foto')),
            const SizedBox(height: 10),
          ],
          const Text('Yang harus terlihat di foto', style: TextStyle(fontWeight: FontWeight.w600)),
          for (final g in (t['photoGuide'] as String).split('\n').where((g) => g.isNotEmpty))
            Padding(padding: const EdgeInsets.only(top: 4), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Text('•  '), Expanded(child: Text(g))])),
          if (type != null) ...[
            const SizedBox(height: 12),
            const Text('Cara penilaian', style: TextStyle(fontWeight: FontWeight.w600)),
            for (final n in [5, 3, 1])
              if ((type!['score$n'] as String).isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text('$n: ${type!['score$n']}')),
          ],
        ]),
        if (_open && fromReport)
          _card([const Text('Tugas ini dinilai dari Laporan Harian. Kirim fotonya lewat menu Laporan Harian, tidak perlu memotret dua kali.')])
        else if (_open) ...[
          if (_needsBefore) _shot('Foto sebelum', _before, () => _take(before: true)),
          _shot(_needsBefore ? 'Foto sesudah' : 'Foto', _photo, () => _take(before: false)),
          const Text('Hanya dari kamera. Foto galeri tidak bisa dipakai. Jam dan lokasi ikut dikirim.', style: TextStyle(fontSize: 13)),
          const SizedBox(height: 12),
          TextField(
            controller: _note,
            maxLength: 300,
            decoration: const InputDecoration(labelText: 'Catatan (opsional)', filled: true, fillColor: Colors.white, border: OutlineInputBorder()),
          ),
          FilledButton(
            onPressed: ready && !_sending ? _send : null,
            style: FilledButton.styleFrom(backgroundColor: const Color(0xFFC0602A), minimumSize: const Size.fromHeight(52)),
            child: _sending ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Text('Kirim laporan', style: TextStyle(fontSize: 16)),
          ),
        ],
      ]),
    );
  }

  Widget _card(List<Widget> children) => Card(
        color: Colors.white,
        margin: const EdgeInsets.only(bottom: 12),
        child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children)),
      );

  Widget _shot(String label, Uint8List? bytes, VoidCallback onTake) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (bytes != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.memory(bytes, semanticLabel: label))),
          OutlinedButton.icon(
            onPressed: _sending ? null : onTake,
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52), backgroundColor: Colors.white, foregroundColor: _ink, side: const BorderSide(color: _ink)),
            icon: const Icon(Icons.photo_camera),
            label: Text(bytes == null ? 'Ambil ${label.toLowerCase()}' : 'Ulangi ${label.toLowerCase()}'),
          ),
        ]),
      );
}
