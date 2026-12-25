import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../attendance_only.dart';
import '../services/api_service.dart';

const _ink = Color(0xFF0F172A);
const _statusLabel = {
  'PRESENT': 'Tepat waktu',
  'LATE': 'Terlambat',
  'EARLY_LEAVE': 'Pulang awal',
  'ABSENT': 'Tidak hadir',
  'ON_LEAVE': 'Cuti / izin',
};

/// Riwayat kehadiran dan keterlambatan per bulan, dari absen di tablet cabang.
class AttendanceHistoryScreen extends StatefulWidget {
  const AttendanceHistoryScreen({super.key});

  @override
  State<AttendanceHistoryScreen> createState() => _AttendanceHistoryScreenState();
}

class _AttendanceHistoryScreenState extends State<AttendanceHistoryScreen> {
  late DateTime _month = DateTime(DateTime.now().year, DateTime.now().month);
  List<dynamic>? _rows;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _rows = null;
      _error = null;
    });
    try {
      final rows = await ApiService.getAttendanceHistory(_month.year, _month.month);
      if (mounted) setState(() => _rows = rows);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    }
  }

  void _shift(int delta) {
    final next = DateTime(_month.year, _month.month + delta);
    if (next.isAfter(DateTime.now())) return;
    setState(() => _month = next);
    _load();
  }

  static final _rupiah = NumberFormat.currency(locale: 'id_ID', symbol: 'Rp ', decimalDigits: 0);
  static String _time(String? iso) => iso == null ? '--:--' : DateFormat('HH:mm').format(DateTime.parse(iso).toLocal());

  @override
  Widget build(BuildContext context) {
    final rows = _rows ?? const [];
    final present = rows.where((r) => r['clockInTime'] != null).toList();
    final late = present.where((r) => (r['lateMinutes'] ?? 0) > 0).toList();
    final lateMinutes = late.fold<int>(0, (n, r) => n + (r['lateMinutes'] as int));
    final absent = rows.where((r) => r['status'] == 'ABSENT').length;
    final isCurrentMonth = _month.year == DateTime.now().year && _month.month == DateTime.now().month;

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Riwayat Kehadiran', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: _ink,
        foregroundColor: Colors.white,
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Row(
              children: [
                IconButton(onPressed: () => _shift(-1), icon: const Icon(Icons.chevron_left), tooltip: 'Bulan sebelumnya'),
                Expanded(
                  child: Text(
                    DateFormat('MMMM yyyy', 'id_ID').format(_month),
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                  ),
                ),
                IconButton(
                  onPressed: isCurrentMonth ? null : () => _shift(1),
                  icon: const Icon(Icons.chevron_right),
                  tooltip: 'Bulan berikutnya',
                ),
              ],
            ),
            const SizedBox(height: 8),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.all(24),
                child: Column(children: [
                  Text(_error!, textAlign: TextAlign.center),
                  TextButton(onPressed: _load, child: const Text('Coba lagi')),
                ]),
              )
            else if (_rows == null)
              const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()))
            else ...[
              Row(children: [
                _stat('Hadir', '${present.length}', 'hari', Colors.green),
                const SizedBox(width: 8),
                _stat('Terlambat', '${late.length}', 'kali · $lateMinutes mnt', Colors.orange.shade800),
                const SizedBox(width: 8),
                _stat('Tidak hadir', '$absent', 'hari', Colors.red.shade700),
              ]),
              const SizedBox(height: 16),
              if (rows.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(24),
                  child: Text('Belum ada absen di bulan ini.', textAlign: TextAlign.center, style: TextStyle(color: Colors.grey)),
                )
              else
                ...rows.map(_dayCard),
            ],
          ],
        ),
      ),
    );
  }

  Widget _stat(String label, String value, String unit, Color color) => Expanded(
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: Colors.grey.shade200),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
              const SizedBox(height: 4),
              Text(value, style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: color)),
              Text(unit, style: TextStyle(fontSize: 11, color: Colors.grey.shade600)),
            ],
          ),
        ),
      );

  Widget _dayCard(dynamic r) {
    final lateMin = (r['lateMinutes'] ?? 0) as int;
    final status = r['status'] as String;
    final color = status == 'ABSENT'
        ? Colors.red.shade700
        : lateMin > 0
            ? Colors.orange.shade800
            : status == 'ON_LEAVE'
                ? Colors.blue
                : Colors.green;
    final date = DateTime.parse((r['date'] as String).substring(0, 10));
    final breaks = ((r['breaks'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final outside = breaks.where((b) => b['outsideRoster'] == true).length;
    final over = breaks.where((b) => b['isOverLimit'] == true).length;
    // Rincian istirahat hari itu dengan denda (rumus gaji); null di server lama
    final day = r['breakDay'] as Map<String, dynamic>?;
    final dayBreaks = ((day?['breaks'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final penalty = (day?['penalty'] as num?) ?? 0;
    final breakLate = (day?['lateMinutes'] as num?) ?? 0;
    final notes = [
      for (final b in dayBreaks) 'Istirahat ${b['start']}–${b['end'] ?? 'sedang'} (${b['minutes']} menit)',
      if (breakLate > 0)
        attendanceOnly
            ? 'Telat istirahat $breakLate menit'
            : penalty > 0
            ? 'Telat istirahat $breakLate menit · denda ${_rupiah.format(penalty)}'
            : 'Telat istirahat $breakLate menit · masuk toleransi',
      if (outside > 0) 'istirahat di luar giliran',
      if (day == null && over > 0) 'istirahat lewat batas',
    ];
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      elevation: 0,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: Colors.grey.shade200)),
      child: ListTile(
        title: Text(DateFormat('EEEE, d MMM', 'id_ID').format(date), style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Text(
          'Masuk ${_time(r['clockInTime'])} · Pulang ${_time(r['clockOutTime'])}${notes.isEmpty ? '' : '\n${notes.join('\n')}'}',
        ),
        trailing: Text(
          lateMin > 0 ? 'Terlambat\n$lateMin menit' : _statusLabel[status] ?? status,
          textAlign: TextAlign.right,
          style: TextStyle(color: color, fontWeight: FontWeight.bold, fontSize: 12),
        ),
      ),
    );
  }
}
