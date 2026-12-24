import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';

const _ink = Color(0xFF0F172A);
final _rupiah = NumberFormat.currency(locale: 'id_ID', symbol: 'Rp ', decimalDigits: 0);

Color _gradeColor(String? grade) => switch (grade) {
      'A' => Colors.green.shade700,
      'B' => Colors.teal,
      'C' => Colors.orange.shade800,
      'D' => Colors.red.shade700,
      _ => Colors.grey,
    };

const _crewLabel = {
  'tasks': 'Tugas berfoto',
  'survey': 'Survei 360°',
  'disciplineIn': 'Disiplin masuk',
  'disciplineBreak': 'Disiplin istirahat',
  'quiz': 'Kuis mingguan',
  'quran': "Al-Qur'an",
  'prayer': 'Shalat di jam kerja',
  'training': 'Pelatihan',
};

/// Penilaian kinerja (KPI) bulan berjalan dan peringkat kru di cabang yang sama.
/// Angka sama dengan layar KPI di web admin.
class PerformanceScreen extends StatefulWidget {
  const PerformanceScreen({super.key});

  @override
  State<PerformanceScreen> createState() => _PerformanceScreenState();
}

class _PerformanceScreenState extends State<PerformanceScreen> {
  Map<String, dynamic>? _data;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final d = await ApiService.getMyCurrentPayroll();
      if (mounted) setState(() => _data = d);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _data;
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Kinerja', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: _ink,
        foregroundColor: Colors.white,
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _error != null
            ? ListView(children: [
                Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(children: [
                    Text(_error!, textAlign: TextAlign.center),
                    TextButton(onPressed: _load, child: const Text('Coba lagi')),
                  ]),
                ),
              ])
            : d == null
                ? const Center(child: CircularProgressIndicator())
                : ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      Text(
                        'Periode ${_date(d['period']['start'])} – ${_date(d['period']['end'])} · data sampai ${_date(d['asOf'])}',
                        style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                      ),
                      const SizedBox(height: 10),
                      if (d['head'] != null)
                        _headCard(d['head'] as Map)
                      else if (d['kpi'] == null)
                        const Card(
                          child: Padding(
                            padding: EdgeInsets.all(16),
                            child: Text('Nilai kinerja Anda belum dihitung untuk periode ini.'),
                          ),
                        )
                      else
                        _myKpi(d['kpi'] as Map),
                      const SizedBox(height: 20),
                      Text('Peringkat kru di ${d['outlet']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      const SizedBox(height: 4),
                      Text('Kru dengan data belum lengkap ada di bawah tanpa nomor.',
                          style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
                      const SizedBox(height: 10),
                      ...(d['ranking'] as List).map(_rankRow),
                    ],
                  ),
      ),
    );
  }

  static String _date(String ymd) => DateFormat('d MMM yyyy', 'id_ID').format(DateTime.parse(ymd));

  /// Kepala Cabang dinilai dari hasil outlet (scorecard final), bukan KPI kru.
  Widget _headCard(Map head) {
    final last = head['lastFinal'] as Map?;
    final grade = last?['grade'] as String?;
    final notes = <(String, dynamic)>[
      ('Disiplin masuk', head['disciplineIn']),
      ('Disiplin istirahat', head['disciplineBreak']),
      ('Sikap menurut survei 360°', head['attitude']),
    ];
    return Card(
      elevation: 1,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Penilaian Kepala Cabang', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 4),
          Text('Anda dinilai dari hasil outlet, bukan dari KPI kru.', style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
          const SizedBox(height: 14),
          if (last == null)
            const Text('Belum ada penilaian yang final.')
          else
            Row(children: [
              Container(
                width: 64,
                height: 64,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: _gradeColor(grade).withValues(alpha: 0.12), shape: BoxShape.circle),
                child: Text(grade ?? '–', style: TextStyle(fontSize: 28, fontWeight: FontWeight.bold, color: _gradeColor(grade))),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(last['score'] == null ? 'Belum ada nilai' : 'Nilai ${(last['score'] as num).toStringAsFixed(1)}',
                      style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                  Text(DateFormat('MMMM yyyy', 'id_ID').format(DateTime(last['year'] as int, last['month'] as int)),
                      style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
                ]),
              ),
            ]),
          const Divider(height: 24),
          Text('Catatan pribadi periode ini, tidak masuk nilai', style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
          const SizedBox(height: 6),
          for (final n in notes)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(children: [
                Expanded(child: Text(n.$1, style: const TextStyle(fontWeight: FontWeight.w600))),
                Text(n.$2 == null ? 'Belum ada data' : (n.$2 as num).toStringAsFixed(0)),
              ]),
            ),
        ]),
      ),
    );
  }

  Widget _myKpi(Map kpi) {
    // Rumus baru (tugas, ibadah, kuis); null = periode ini masih memakai rumus lama
    final crew = kpi['crew'] as Map?;
    final trial = crew != null && crew['pays'] != true;
    final grade = (crew ?? kpi)['grade'] as String?;
    final parts = crew != null
        ? [for (final p in crew['parts'] as List) ('${_crewLabel[p['key']]} (${p['weight']}%)', p['detail'] as String, p['value'])]
        : <(String, String, dynamic)>[
            ('Disiplin masuk', 'hari tepat waktu', kpi['disciplineIn']),
            ('Disiplin istirahat', 'istirahat sesuai batas', kpi['disciplineBreak']),
            ('Sikap', 'survei 360° rekan', kpi['attitude']),
            ('Bebas kasbon', 'tidak ada sisa kasbon', kpi['kasbon']),
          ];
    final note = trial
        ? 'Masa percobaan: insentif periode ini masih memakai penilaian lama'
        : grade == null
            ? crew != null
                ? 'Nilai huruf muncul bila 70% penilaian sudah terisi (sekarang ${crew['filled']}%)'
                : 'Belum ada nilai huruf: butuh data absen dan survei 360°'
            : (kpi['incentive'] as num) > 0
                ? 'Dapat insentif ${_rupiah.format(kpi['incentive'])}'
                : 'Nilai A (90 ke atas) mendapat insentif';
    return Card(
      elevation: 1,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Container(
                width: 64,
                height: 64,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: _gradeColor(grade).withValues(alpha: 0.12), shape: BoxShape.circle),
                child: Text(grade ?? '–', style: TextStyle(fontSize: 28, fontWeight: FontWeight.bold, color: _gradeColor(grade))),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Nilai ${((crew ?? kpi)['score'] as num).toStringAsFixed(1)}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                  Text(
                    note,
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                  ),
                ]),
              ),
            ]),
            const Divider(height: 24),
            for (final p in parts)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(child: Text(p.$1, style: const TextStyle(fontWeight: FontWeight.w600))),
                    Text(p.$3 == null ? (crew != null ? 'Tidak dihitung' : 'Belum ada data') : (p.$3 as num).toStringAsFixed(0)),
                  ]),
                  const SizedBox(height: 4),
                  LinearProgressIndicator(
                    value: p.$3 == null ? 0 : (p.$3 as num) / 100,
                    minHeight: 6,
                    borderRadius: BorderRadius.circular(3),
                    backgroundColor: Colors.grey.shade200,
                    color: _ink,
                  ),
                  Text(p.$2, style: TextStyle(fontSize: 11, color: Colors.grey.shade600)),
                ]),
              ),
          ],
        ),
      ),
    );
  }

  Widget _rankRow(dynamic r) {
    final me = r['isMe'] == true;
    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: me ? Colors.amber.shade50 : Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: me ? Colors.amber.shade400 : Colors.grey.shade200),
      ),
      child: Row(children: [
        SizedBox(
          width: 32,
          child: Text(r['rank'] == null ? '–' : '#${r['rank']}', style: const TextStyle(fontWeight: FontWeight.bold)),
        ),
        Expanded(child: Text(me ? '${r['fullName']} (Anda)' : r['fullName'], style: TextStyle(fontWeight: me ? FontWeight.bold : null))),
        r['rank'] == null
            ? Text('belum lengkap', style: TextStyle(fontSize: 12, color: Colors.grey.shade600))
            : Text((r['score'] as num).toStringAsFixed(1)),
        const SizedBox(width: 10),
        SizedBox(
          width: 20,
          child: Text(r['grade'] ?? '', style: TextStyle(fontWeight: FontWeight.bold, color: _gradeColor(r['grade']))),
        ),
      ]),
    );
  }
}
