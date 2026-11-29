import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';

const _ink = Color(0xFF0F172A);
const _typeLabel = {
  'TEGURAN_LISAN': 'Teguran lisan',
  'SP_1': 'Surat Peringatan 1',
  'SP_2': 'Surat Peringatan 2',
  'SP_3': 'Surat Peringatan 3',
  'SUSPENSION': 'Skorsing',
};

/// Kedisiplinan kru sendiri: keterlambatan bulan ini dan surat teguran / SP yang pernah diterima.
class DisciplineScreen extends StatefulWidget {
  const DisciplineScreen({super.key});

  @override
  State<DisciplineScreen> createState() => _DisciplineScreenState();
}

class _DisciplineScreenState extends State<DisciplineScreen> {
  List<dynamic>? _sanctions;
  List<dynamic>? _attendance;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final now = DateTime.now();
      final res = await Future.wait([ApiService.getMySanctions(), ApiService.getAttendanceHistory(now.year, now.month)]);
      if (mounted) {
        setState(() {
          _sanctions = res[0];
          _attendance = res[1];
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    }
  }

  static String _date(String ymd) => DateFormat('d MMM yyyy', 'id_ID').format(DateTime.parse(ymd));

  @override
  Widget build(BuildContext context) {
    final late = (_attendance ?? []).where((r) => (r['lateMinutes'] ?? 0) > 0).toList();
    final lateMinutes = late.fold<int>(0, (n, r) => n + (r['lateMinutes'] as int));
    final active = (_sanctions ?? []).where((s) => s['active'] == true).length;

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Kedisiplinan', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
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
            : _sanctions == null
                ? const Center(child: CircularProgressIndicator())
                : ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      Row(children: [
                        _summary('Terlambat bulan ini', '${late.length} kali', '$lateMinutes menit',
                            late.isEmpty ? Colors.green : Colors.orange.shade800),
                        const SizedBox(width: 10),
                        _summary('Sanksi berlaku', '$active', active == 0 ? 'tidak ada' : 'surat',
                            active == 0 ? Colors.green : Colors.red.shade700),
                      ]),
                      const SizedBox(height: 20),
                      const Text('Surat teguran & peringatan', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      const SizedBox(height: 10),
                      if (_sanctions!.isEmpty)
                        const Padding(
                          padding: EdgeInsets.all(24),
                          child: Text('Belum pernah menerima teguran atau SP. Pertahankan!',
                              textAlign: TextAlign.center, style: TextStyle(color: Colors.grey)),
                        )
                      else
                        ..._sanctions!.map(_card),
                    ],
                  ),
      ),
    );
  }

  Widget _summary(String label, String value, String unit, Color color) => Expanded(
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: Colors.grey.shade200),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
            const SizedBox(height: 4),
            Text(value, style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: color)),
            Text(unit, style: TextStyle(fontSize: 11, color: Colors.grey.shade600)),
          ]),
        ),
      );

  Widget _card(dynamic s) {
    final active = s['active'] == true;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      elevation: 0,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: Colors.grey.shade200)),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Expanded(
                child: Text(_typeLabel[s['type']] ?? s['type'], style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: (active ? Colors.red : Colors.grey).withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(active ? 'Masih berlaku' : 'Sudah berakhir',
                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: active ? Colors.red.shade700 : Colors.grey.shade700)),
              ),
            ]),
            Text(s['letterNumber'], style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
            const SizedBox(height: 8),
            Text(s['violationDesc']),
            if (s['actionTaken'] != null) ...[
              const SizedBox(height: 4),
              Text('Tindakan: ${s['actionTaken']}', style: const TextStyle(fontSize: 13)),
            ],
            const SizedBox(height: 6),
            Text(
              'Kejadian ${_date(s['incidentDate'])} · berlaku sampai ${_date(s['validUntil'])}',
              style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
            ),
          ],
        ),
      ),
    );
  }
}
