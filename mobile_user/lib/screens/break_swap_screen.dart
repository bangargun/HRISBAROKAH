import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';

/// Tukar giliran istirahat dengan rekan (hari ini / besok). Cukup disetujui rekan yang diajak;
/// Kepala Cabang diberi tahu. Hanya sebelum sesi keduanya dimulai.
class BreakSwapScreen extends StatefulWidget {
  const BreakSwapScreen({super.key});

  @override
  State<BreakSwapScreen> createState() => _BreakSwapScreenState();
}

class _BreakSwapScreenState extends State<BreakSwapScreen> {
  Map<String, dynamic>? _data;
  String? _error;
  bool _busy = false;

  static const _statusLabel = {
    'PENDING': 'Menunggu jawaban',
    'ACCEPTED': 'Disetujui',
    'REJECTED': 'Ditolak',
    'CANCELLED': 'Dibatalkan',
    'EXPIRED': 'Kedaluwarsa',
  };

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await ApiService.getBreakSwaps();
      if (mounted) setState(() => (_data = d, _error = null));
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    }
  }

  Future<void> _run(Future<Map<String, dynamic>> Function() call, String done) async {
    setState(() => _busy = true);
    try {
      final d = await call();
      if (!mounted) return;
      setState(() => _data = d);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(done)));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString().replaceAll('Exception: ', ''))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String _dayLabel(String ymd) {
    final today = DateFormat('yyyy-MM-dd').format(DateTime.now());
    final d = DateFormat('EEEE, d MMM', 'id_ID').format(DateTime.parse(ymd));
    return ymd == today ? 'Hari ini · $d' : 'Besok · $d';
  }

  @override
  Widget build(BuildContext context) {
    final d = _data;
    final incoming = (d?['incoming'] as List?) ?? [];
    final outgoing = (d?['outgoing'] as List?) ?? [];
    final days = (d?['days'] as List?) ?? [];
    final pendingOut = outgoing.where((o) => o['status'] == 'PENDING').map((o) => o['date']).toSet();
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Tukar Giliran Istirahat', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: const Color(0xFF0F172A),
        foregroundColor: Colors.white,
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_error != null) Text(_error!, style: const TextStyle(color: Colors.red)),
            if (d == null && _error == null) const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator())),
            if (incoming.isNotEmpty) ...[
              const Text('Ajakan untuk Anda', style: TextStyle(fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              for (final r in incoming)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('${r['requester']} mengajak tukar giliran', style: const TextStyle(fontWeight: FontWeight.w600)),
                        Text(_dayLabel(r['date']), style: TextStyle(color: Colors.grey.shade700, fontSize: 12)),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton(
                                onPressed: _busy ? null : () => _run(() => ApiService.respondBreakSwap(r['id'], false), 'Ajakan ditolak'),
                                child: const Text('Tolak'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: ElevatedButton(
                                style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0F172A), foregroundColor: Colors.white),
                                onPressed: _busy ? null : () => _run(() => ApiService.respondBreakSwap(r['id'], true), 'Giliran sudah ditukar'),
                                child: const Text('Setuju'),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              const SizedBox(height: 16),
            ],
            for (final day in days) ...[
              Text(_dayLabel(day['date']), style: const TextStyle(fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              if (day['mySlot'] == null)
                Text('Anda tidak punya giliran istirahat pada hari ini.', style: TextStyle(color: Colors.grey.shade700))
              else ...[
                Text(
                  'Giliran Anda ${day['mySlot']['start']}–${day['mySlot']['end']}${day['mySlot']['started'] == true ? ' (sudah dimulai)' : ''}',
                  style: TextStyle(color: Colors.grey.shade800),
                ),
                const SizedBox(height: 6),
                if ((day['colleagues'] as List).isEmpty)
                  Text('Tidak ada rekan di sesi lain yang bisa diajak tukar.', style: TextStyle(color: Colors.grey.shade600, fontSize: 12))
                else
                  for (final c in day['colleagues'] as List)
                    Card(
                      child: ListTile(
                        title: Text(c['fullName']),
                        subtitle: Text('${c['position']} · giliran ${c['start']}–${c['end']}'),
                        trailing: TextButton(
                          onPressed: _busy || pendingOut.contains(day['date'])
                              ? null
                              : () => _run(() => ApiService.requestBreakSwap(day['date'], c['employeeId']), 'Ajakan dikirim ke ${c['fullName']}'),
                          child: const Text('Ajak tukar'),
                        ),
                      ),
                    ),
              ],
              const SizedBox(height: 16),
            ],
            if (outgoing.isNotEmpty) ...[
              const Text('Ajakan Anda', style: TextStyle(fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              for (final o in outgoing)
                Card(
                  child: ListTile(
                    title: Text('Dengan ${o['target']}'),
                    subtitle: Text('${_dayLabel(o['date'])} · ${_statusLabel[o['status']] ?? o['status']}'),
                    trailing: o['status'] == 'PENDING'
                        ? TextButton(
                            onPressed: _busy ? null : () => _run(() => ApiService.cancelBreakSwap(o['id']), 'Ajakan dibatalkan'),
                            child: const Text('Batalkan'),
                          )
                        : null,
                  ),
                ),
            ],
            const SizedBox(height: 8),
            Text(
              'Tukar giliran cukup disetujui rekan yang diajak; Kepala Cabang diberi tahu. Hanya bisa sebelum sesi keduanya dimulai.',
              style: TextStyle(color: Colors.grey.shade600, fontSize: 12),
            ),
          ],
        ),
      ),
    );
  }
}
