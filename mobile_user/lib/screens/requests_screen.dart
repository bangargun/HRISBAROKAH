import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';

class RequestsScreen extends StatefulWidget {
  final int initialTab;
  /// Staf kantor libur Minggu & tanggal merah keagamaan, jadi tidak mengajukan Off
  final bool isOffice;
  const RequestsScreen({super.key, this.initialTab = 0, this.isOffice = false});

  @override
  State<RequestsScreen> createState() => _RequestsScreenState();
}

class _RequestsScreenState extends State<RequestsScreen> with SingleTickerProviderStateMixin {
  static const _statusInfo = {
    'PENDING_STORE_MANAGER': ('Menunggu kepala cabang', Colors.orange),
    'PENDING_HR': ('Menunggu HR', Colors.blue),
    'APPROVED': ('Disetujui', Colors.green),
    'REJECTED': ('Ditolak', Colors.red),
    'CANCELLED': ('Dibatalkan', Colors.grey),
  };
  static const _typeLabels = {
    'CUTI_TAHUNAN': 'Cuti Tahunan',
    'CUTI_KHUSUS': 'Cuti Khusus',
    'SAKIT': 'Sakit',
    'IZIN': 'Izin',
    'TUKAR_SHIFT': 'Tukar Jadwal',
    'LEMBUR': 'Lembur',
    'OFF': 'Off',
  };
  late TabController _tabController;
  final _reasonController = TextEditingController();
  String _selectedType = 'CUTI_TAHUNAN';
  String? _sickType;
  DateTime? _startDate;
  DateTime? _endDate;
  bool _isLoading = false;
  List<dynamic> _historyList = [];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this, initialIndex: widget.initialTab);
    _loadHistory();
  }

  Future<void> _loadHistory() async {
    try {
      final list = await ApiService.getMyRequests();
      setState(() {
        _historyList = list.where((item) => item['type'] != 'KASBON').toList();
      });
    } catch (_) {}
  }

  // Sakit, izin dan lembur boleh diajukan setelah kejadian (maks. 30 hari ke belakang)
  static const _backdatable = {'SAKIT', 'IZIN', 'LEMBUR'};

  Future<void> _pickDateRange() async {
    final today = DateUtils.dateOnly(DateTime.now());
    // Off paling lambat H-3 (pengajuan lebih mendadak ditolak server)
    final firstDate = _backdatable.contains(_selectedType)
        ? today.subtract(const Duration(days: 30))
        : _selectedType == 'OFF'
            ? today.add(const Duration(days: 3))
            : today;
    final picked = await showDateRangePicker(
      context: context,
      firstDate: firstDate,
      lastDate: today.add(const Duration(days: 90)),
      initialDateRange: _startDate != null && _endDate != null && !_startDate!.isBefore(firstDate)
          ? DateTimeRange(start: _startDate!, end: _endDate!)
          : null,
    );
    if (picked != null) {
      setState(() {
        _startDate = picked.start;
        _endDate = picked.end;
      });
    }
  }

  Future<void> _handleSubmit() async {
    if (_startDate == null || _endDate == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Pilih tanggal pengajuan terlebih dahulu')),
      );
      return;
    }
    if (_selectedType == 'SAKIT' && _sickType == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Pilih jenis sakit: rawat inap atau rawat jalan')),
      );
      return;
    }
    if (_reasonController.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Harap masukkan keterangan/alasan pengajuan')),
      );
      return;
    }

    setState(() => _isLoading = true);
    try {
      await ApiService.submitGeneralRequest(
        type: _selectedType,
        startDate: DateFormat('yyyy-MM-dd').format(_startDate!),
        endDate: DateFormat('yyyy-MM-dd').format(_endDate!),
        reason: _reasonController.text.trim(),
        sickType: _selectedType == 'SAKIT' ? _sickType : null,
      );

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Pengajuan berhasil dikirim!'),
            backgroundColor: Colors.green,
          ),
        );
        _reasonController.clear();
        setState(() {
          _startDate = null;
          _endDate = null;
        });
        _loadHistory();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(e.toString().replaceAll('Exception: ', '')),
            backgroundColor: Colors.red,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Pengajuan Cuti & Perizinan', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: const Color(0xFF0F172A),
        foregroundColor: Colors.white,
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: Colors.amber,
          labelColor: Colors.amber,
          unselectedLabelColor: Colors.white70,
          tabs: const [
            Tab(icon: Icon(Icons.edit_calendar), text: 'Buat Pengajuan'),
            Tab(icon: Icon(Icons.history), text: 'Riwayat'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          // Tab 1: Form Pengajuan
          SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              child: Padding(
                padding: const EdgeInsets.all(16.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Jenis Pengajuan', style: TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    DropdownButtonFormField<String>(
                      initialValue: _selectedType,
                      decoration: InputDecoration(
                        filled: true,
                        fillColor: Colors.grey.shade50,
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      items: [
                        if (!widget.isOffice) const DropdownMenuItem(value: 'OFF', child: Text('Off (paling lambat H-3)')),
                        const DropdownMenuItem(value: 'CUTI_TAHUNAN', child: Text('Cuti Tahunan')),
                        const DropdownMenuItem(value: 'SAKIT', child: Text('Sakit (Surat Dokter)')),
                        const DropdownMenuItem(value: 'IZIN', child: Text('Izin Urusan Pribadi')),
                        const DropdownMenuItem(value: 'TUKAR_SHIFT', child: Text('Tukar Jadwal Shift')),
                        const DropdownMenuItem(value: 'LEMBUR', child: Text('Pengajuan Lembur')),
                      ],
                      onChanged: (val) {
                        // Rentang tanggal yang boleh dipilih bergantung jenisnya, jadi pilih ulang
                        if (val != null) {
                          setState(() {
                            _selectedType = val;
                            _startDate = null;
                            _endDate = null;
                          });
                        }
                      },
                    ),
                    if (_selectedType == 'OFF') ...[
                      const SizedBox(height: 8),
                      Text(
                        'Off paling lambat diajukan 3 hari sebelumnya. Pengajuan lebih mendadak ditolak, dan bila tetap tidak masuk dihitung mangkir.',
                        style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                      ),
                    ],
                    if (_selectedType == 'SAKIT') ...[
                      const SizedBox(height: 16),
                      const Text('Jenis sakit', style: TextStyle(fontWeight: FontWeight.bold)),
                      const SizedBox(height: 8),
                      SegmentedButton<String>(
                        emptySelectionAllowed: true,
                        segments: const [
                          ButtonSegment(value: 'RAWAT_INAP', label: Text('Inap (RS)')),
                          ButtonSegment(value: 'RAWAT_JALAN', label: Text('Jalan (surat)')),
                          ButtonSegment(value: 'TANPA_SURAT', label: Text('Tanpa surat')),
                        ],
                        selected: {?_sickType},
                        onSelectionChanged: (v) => setState(() => _sickType = v.isEmpty ? null : v.first),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Rawat inap (surat RS) dibayar 3 hari pertama; rawat jalan (surat dokter) dan tanpa surat tidak dibayar (SOP-HR-006).',
                        style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                      ),
                    ],
                    const SizedBox(height: 16),

                    const Text('Tanggal', style: TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      icon: const Icon(Icons.calendar_today),
                      label: Text(
                        _startDate != null && _endDate != null
                            ? '${DateFormat('d MMM').format(_startDate!)} - ${DateFormat('d MMM yyyy').format(_endDate!)}'
                            : 'Pilih Rentang Tanggal',
                      ),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(50),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      onPressed: _pickDateRange,
                    ),
                    const SizedBox(height: 16),

                    const Text('Keterangan / Alasan', style: TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _reasonController,
                      maxLines: 3,
                      decoration: InputDecoration(
                        hintText: 'Jelaskan alasan pengajuan...',
                        filled: true,
                        fillColor: Colors.grey.shade50,
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                    ),
                    const SizedBox(height: 24),

                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF0F172A),
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        onPressed: _isLoading ? null : _handleSubmit,
                        child: _isLoading
                            ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(color: Colors.white))
                            : const Text('Kirim Pengajuan', style: TextStyle(fontWeight: FontWeight.bold)),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),

          // Tab 2: Riwayat
          _historyList.isEmpty
              ? const Center(child: Text('Belum ada riwayat pengajuan', style: TextStyle(color: Colors.grey)))
              : ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: _historyList.length,
                  itemBuilder: (context, idx) {
                    final item = _historyList[idx];
                    final status = item['status'] as String;
                    final (label, color) = _statusInfo[status] ?? (status, Colors.grey);
                    final start = item['startDate'] != null ? DateTime.parse(item['startDate']).toLocal() : null;
                    final end = item['endDate'] != null ? DateTime.parse(item['endDate']).toLocal() : null;
                    final period = start == null
                        ? null
                        : end == null || DateUtils.isSameDay(start, end)
                            ? DateFormat('d MMM yyyy').format(start)
                            : '${DateFormat('d MMM').format(start)} – ${DateFormat('d MMM yyyy').format(end)}';
                    // Alasan penolakan / catatan atasan agar kru tahu kenapa
                    final note = item['hrNotes'] ?? item['managerNotes'];
                    return Card(
                      margin: const EdgeInsets.only(bottom: 10),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      child: ListTile(
                        title: Text(
                          _typeLabels[item['type']] ?? item['type'].toString().replaceAll('_', ' '),
                          style: const TextStyle(fontWeight: FontWeight.bold),
                        ),
                        subtitle: Text(
                          [?period, item['reason'] ?? '', if (note != null) 'Catatan: $note'].join('\n'),
                        ),
                        isThreeLine: note != null,
                        trailing: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: color.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            label,
                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: color),
                          ),
                        ),
                      ),
                    );
                  },
                ),
        ],
      ),
    );
  }
}
