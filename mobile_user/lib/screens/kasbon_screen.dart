import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';

const _ink = Color(0xFF0F172A);

/// Pengajuan kasbon: dipotong sekaligus di gaji berikutnya setelah disetujui Kepala Cabang dan HR
/// di web admin. Nominal di atas batas persen gaji pokok tercatat langsung ditolak oleh server.
class KasbonScreen extends StatefulWidget {
  const KasbonScreen({super.key});

  @override
  State<KasbonScreen> createState() => _KasbonScreenState();
}

class _KasbonScreenState extends State<KasbonScreen> {
  final _amountController = TextEditingController();
  final _reasonController = TextEditingController();
  DateTime? _neededDate;
  bool _isLoading = false;
  List<dynamic>? _requests;
  Map<String, dynamic>? _limit;
  String? _loadError;

  static final _rupiah = NumberFormat.currency(locale: 'id_ID', symbol: 'Rp ', decimalDigits: 0);

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _amountController.dispose();
    _reasonController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loadError = null);
    try {
      final results = await Future.wait([ApiService.getMyRequests(), ApiService.getKasbonLimit()]);
      if (!mounted) return;
      setState(() {
        _requests = (results[0] as List).where((item) => item['type'] == 'KASBON').toList();
        _limit = results[1] as Map<String, dynamic>;
      });
    } catch (e) {
      if (mounted) setState(() => _loadError = e.toString().replaceAll('Exception: ', ''));
    }
  }

  double get _amount => double.tryParse(_amountController.text.replaceAll(RegExp(r'[^0-9]'), '')) ?? 0;
  // Tanggal dari server (YYYY-MM-DD); null bila server lama belum mengirimnya
  String? get _open => (_limit?['window'] as Map?)?['open'] as String?;
  String? get _close => (_limit?['window'] as Map?)?['close'] as String?;
  String? get _eligibleFrom => _limit?['eligibleFrom'] as String?;
  static String _tgl(String ymd) => DateFormat('d MMMM yyyy', 'id_ID').format(DateTime.parse(ymd));

  /// Alasan belum bisa mengajukan hari ini, atau null bila boleh.
  String? get _closedReason {
    final today = DateFormat('yyyy-MM-dd').format(DateTime.now());
    if (_eligibleFrom != null && today.compareTo(_eligibleFrom!) < 0) {
      return 'Kasbon bisa diajukan setelah masa kerja cukup, mulai ${_tgl(_eligibleFrom!)}.';
    }
    if (_open != null && _close != null && (today.compareTo(_open!) < 0 || _open!.compareTo(_close!) > 0)) {
      return 'Pengajuan kasbon belum dibuka. Berikutnya ${_tgl(_open!)} s.d. ${_tgl(_close!)}.';
    }
    return null;
  }

  double get _maxAmount => (_limit?['maxAmount'] as num?)?.toDouble() ?? double.infinity;

  void _snack(String text, {Color? color}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text), backgroundColor: color));
  }

  Future<void> _pickDate() async {
    final today = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _neededDate ?? today,
      firstDate: DateTime(today.year, today.month, today.day),
      lastDate: today.add(const Duration(days: 60)),
      helpText: 'Tanggal uang dibutuhkan',
    );
    if (picked != null) setState(() => _neededDate = picked);
  }

  Future<void> _handleSubmit() async {
    if (_amount < 100000) return _snack('Nominal minimal kasbon Rp 100.000');
    if (_neededDate == null) return _snack('Pilih tanggal uang dibutuhkan');
    if (_reasonController.text.trim().isEmpty) return _snack('Tulis alasan pengajuan');

    setState(() => _isLoading = true);
    try {
      final res = await ApiService.submitKasbon(
        amount: _amount,
        neededDate: DateFormat('yyyy-MM-dd').format(_neededDate!),
        reason: _reasonController.text.trim(),
      );
      final rejected = res['request']?['status'] == 'REJECTED';
      _snack(
        rejected ? 'Pengajuan ditolak otomatis: melebihi batas kasbon' : 'Pengajuan kasbon dikirim ke Kepala Cabang',
        color: rejected ? Colors.red : Colors.green,
      );
      _amountController.clear();
      _reasonController.clear();
      setState(() => _neededDate = null);
      await _load();
    } catch (e) {
      _snack(e.toString().replaceAll('Exception: ', ''), color: Colors.red);
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  static (String, Color) _status(String status) => switch (status) {
        'PENDING_STORE_MANAGER' => ('Menunggu Kepala Cabang', Colors.orange),
        'PENDING_HR' => ('Menunggu HR', Colors.blue),
        'APPROVED' => ('Disetujui', Colors.teal),
        'DISBURSED' => ('Sudah dicairkan', Colors.green),
        'REJECTED' => ('Ditolak', Colors.red),
        'CANCELLED' => ('Dibatalkan', Colors.grey),
        _ => (status, Colors.grey),
      };

  InputDecoration _field(String hint) => InputDecoration(
        hintText: hint,
        filled: true,
        fillColor: Colors.grey.shade50,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
      );

  @override
  Widget build(BuildContext context) {
    final over = _limit != null && _amount > _maxAmount;
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Pengajuan Kasbon', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: _ink,
        foregroundColor: Colors.white,
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.blue.shade50,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.blue.shade200),
              ),
              child: Text(
                'Kasbon dipotong sekaligus dari gaji berikutnya setelah disetujui Kepala Cabang dan HR.'
                '${_limit != null ? ' Batas kasbon Anda ${_rupiah.format(_maxAmount)} (${_limit!['percent']}% gaji pokok).' : ''}',
                style: TextStyle(fontSize: 13, color: Colors.blue.shade900),
              ),
            ),
            if (_open != null && _close != null) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: _closedReason == null ? Colors.green.shade50 : Colors.amber.shade50,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: _closedReason == null ? Colors.green.shade200 : Colors.amber.shade300),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(_closedReason == null ? Icons.event_available : Icons.event_busy,
                        size: 20, color: _closedReason == null ? Colors.green.shade800 : Colors.amber.shade900),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        _closedReason ?? 'Pengajuan kasbon dibuka sampai ${_tgl(_close!)} (dibuka sejak ${_tgl(_open!)}).',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: _closedReason == null ? Colors.green.shade900 : Colors.amber.shade900,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
            Card(
              elevation: 1,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Nominal kasbon', style: TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _amountController,
                      keyboardType: TextInputType.number,
                      onChanged: (_) => setState(() {}),
                      decoration: _field('500.000').copyWith(prefixText: 'Rp '),
                    ),
                    if (over)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text(
                          'Melebihi batas ${_rupiah.format(_maxAmount)}. Bila dikirim, pengajuan otomatis ditolak.',
                          style: TextStyle(fontSize: 12, color: Colors.red.shade700, fontWeight: FontWeight.w600),
                        ),
                      ),
                    const SizedBox(height: 16),
                    const Text('Tanggal uang dibutuhkan', style: TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    InkWell(
                      onTap: _pickDate,
                      borderRadius: BorderRadius.circular(12),
                      child: InputDecorator(
                        decoration: _field('').copyWith(suffixIcon: const Icon(Icons.calendar_today, size: 18)),
                        child: Text(
                          _neededDate == null ? 'Pilih tanggal' : DateFormat('EEEE, d MMMM yyyy', 'id_ID').format(_neededDate!),
                          style: TextStyle(color: _neededDate == null ? Colors.grey.shade600 : null),
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    const Text('Alasan pengajuan', style: TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _reasonController,
                      maxLines: 3,
                      decoration: _field('Misalnya: biaya berobat keluarga, biaya sekolah anak'),
                    ),
                    const SizedBox(height: 20),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: _ink,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        onPressed: _isLoading || _closedReason != null ? null : _handleSubmit,
                        child: Text(_isLoading ? 'Mengirim…' : _closedReason != null ? 'Belum bisa mengajukan' : 'Kirim pengajuan kasbon'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 24),
            const Text('Riwayat pengajuan kasbon', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
            const SizedBox(height: 10),
            if (_loadError != null)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 16),
                child: Column(children: [
                  Text(_loadError!, textAlign: TextAlign.center),
                  TextButton(onPressed: _load, child: const Text('Coba lagi')),
                ]),
              )
            else if (_requests == null)
              const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
            else if (_requests!.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(child: Text('Belum ada pengajuan kasbon', style: TextStyle(color: Colors.grey))),
              )
            else
              ..._requests!.map(_historyCard),
          ],
        ),
      ),
    );
  }

  Widget _historyCard(dynamic item) {
    final (label, color) = _status(item['status'] as String);
    final kasbon = item['kasbonLoan'];
    final amount = kasbon != null ? double.parse(kasbon['amount'].toString()) : 0.0;
    final needed = kasbon?['neededDate'] as String?;
    final note = (item['hrNotes'] ?? item['managerNotes']) as String?;
    final createdAt = DateTime.parse(item['createdAt']).toLocal();
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      elevation: 1,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Expanded(child: Text(_rupiah.format(amount), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16))),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(8)),
                child: Text(label, style: TextStyle(color: color, fontWeight: FontWeight.bold, fontSize: 11)),
              ),
            ]),
            const SizedBox(height: 4),
            Text(item['reason'] ?? '', maxLines: 2, overflow: TextOverflow.ellipsis),
            const SizedBox(height: 4),
            Text(
              [
                'Diajukan ${DateFormat('d MMM yyyy', 'id_ID').format(createdAt)}',
                if (needed != null) 'dibutuhkan ${DateFormat('d MMM yyyy', 'id_ID').format(DateTime.parse(needed.substring(0, 10)))}',
              ].join(' · '),
              style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
            ),
            if (item['status'] == 'REJECTED' && note != null) ...[
              const SizedBox(height: 6),
              Text(note, style: TextStyle(fontSize: 12, color: Colors.red.shade700)),
            ],
          ],
        ),
      ),
    );
  }
}
