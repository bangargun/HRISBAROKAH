import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';
import '../services/api_service.dart';

/// Slip gaji kru: gaji bulan berjalan (dihitung ulang tiap dibuka, belum final) dan daftar periode
/// yang sudah difinalkan HR, dengan rincian per periode.
class PayslipScreen extends StatefulWidget {
  const PayslipScreen({super.key});

  @override
  State<PayslipScreen> createState() => _PayslipScreenState();
}

class _PayslipScreenState extends State<PayslipScreen> {
  List<dynamic>? _slips;
  Map<String, dynamic>? _current;
  String? _error;

  static final _rupiah = NumberFormat.currency(locale: 'id_ID', symbol: 'Rp ', decimalDigits: 0);
  static const _months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final res = await Future.wait([ApiService.getMyPayslips(), ApiService.getMyCurrentPayroll()]);
      final c = res[1] as Map<String, dynamic>;
      if (mounted) {
        setState(() {
          _slips = res[0] as List<dynamic>;
          // Bentuk sama dengan slip final agar rinciannya memakai tampilan yang sama
          _current = c['payslip'] == null
              ? null
              : {
                  ...(c['payslip'] as Map<String, dynamic>),
                  'outlet': {'name': c['outlet']},
                  'periodYear': c['periodYear'],
                  'periodMonth': c['periodMonth'],
                  'periodStart': c['period']['start'],
                  'periodEnd': c['period']['end'],
                  'asOf': c['asOf'],
                  'joinDate': c['joinDate'],
                  'skipBreaks': c['skipBreaks'],
                };
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    }
  }

  static double _num(dynamic v) => v == null ? 0 : double.tryParse(v.toString()) ?? 0;
  static String _period(Map slip) => '${_months[(slip['periodMonth'] as int) - 1]} ${slip['periodYear']}';
  static String _date(String ymd) => DateFormat('d MMM yyyy', 'id_ID').format(DateTime.parse(ymd));

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Slip Gaji', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: const Color(0xFF0F172A),
        foregroundColor: Colors.white,
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _error != null
            ? ListView(children: [Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center))])
            : _slips == null
                ? const Center(child: CircularProgressIndicator())
                : ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      if (_current != null) _currentCard(context, _current!),
                      const SizedBox(height: 16),
                      const Text('Slip final', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      const SizedBox(height: 8),
                      if (_slips!.isEmpty)
                        const Padding(
                          padding: EdgeInsets.all(16),
                          child: Text(
                            'Belum ada slip final. Slip muncul setelah HR memfinalkan gaji periode Anda.',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: Colors.grey),
                          ),
                        ),
                      for (final s in _slips!) ...[
                        Builder(builder: (context) {
                          final slip = s as Map;
                          final paid = slip['isPaid'] == true;
                          return Card(
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            child: ListTile(
                              title: Text(_period(slip), style: const TextStyle(fontWeight: FontWeight.bold)),
                              subtitle: Text(_rupiah.format(_num(slip['netSalary']))),
                              trailing: Text(
                                paid ? 'Sudah dibayar' : 'Belum dibayar',
                                style: TextStyle(fontSize: 12, color: paid ? Colors.green : Colors.orange.shade800),
                              ),
                              onTap: () => Navigator.push(
                                context,
                                MaterialPageRoute(builder: (_) => _PayslipDetail(slip: slip)),
                              ),
                            ),
                          );
                        }),
                        const SizedBox(height: 10),
                      ],
                    ],
                  ),
      ),
    );
  }

  Widget _currentCard(BuildContext context, Map slip) => Card(
        color: const Color(0xFF0F172A),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => _PayslipDetail(slip: slip))),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Gaji ${_period(slip)} (berjalan)', style: const TextStyle(color: Colors.white70, fontSize: 13)),
                const SizedBox(height: 4),
                Text(_rupiah.format(_num(slip['netSalary'])),
                    style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.bold)),
                const SizedBox(height: 4),
                Text(
                  'Perkiraan sampai ${_date(slip['asOf'])}, belum final. Berubah tiap hari sesuai absen, potongan dan kasbon.',
                  style: const TextStyle(color: Colors.white70, fontSize: 12),
                ),
                const SizedBox(height: 8),
                const Text('Lihat rincian ›', style: TextStyle(color: Color(0xFFE5B84B), fontWeight: FontWeight.w600)),
              ],
            ),
          ),
        ),
      );
}

class _PayslipDetail extends StatelessWidget {
  final Map slip;
  const _PayslipDetail({required this.slip});

  @override
  Widget build(BuildContext context) {
    final n = _PayslipScreenState._num;
    final rp = _PayslipScreenState._rupiah.format;
    final date = _PayslipScreenState._date;
    final b = (slip['breakdown'] as Map?) ?? const {};
    final late = (b['late'] as List?) ?? const [];
    final breakLate = ((b['breakLate'] as List?) ?? const []).where((x) => (x['minutes'] ?? 0) > 0).toList();
    final kasbons = (slip['kasbonAllocations'] as List?) ?? const [];
    final skips = (slip['skipBreaks'] as List?) ?? const [];
    final daysPresent = (slip['daysPresent'] ?? 0) as int;
    final mealDays = b['mealDays'] as int?;
    final noMeal = mealDays != null && mealDays < daysPresent;
    final latePerDay = late.isEmpty ? 0.0 : n(slip['latePenalty']) / late.length;
    final breakCharged = (slip['breakLateCharged'] ?? 0) as int;
    final breakRate = breakCharged == 0 ? 0.0 : n(slip['breakLatePenalty']) / breakCharged;
    final tenureMonths = (slip['tenureMonths'] ?? 0) as int;
    final tenureText = [if (tenureMonths ~/ 12 > 0) '${tenureMonths ~/ 12} tahun', '${tenureMonths % 12} bulan'].join(' ');
    final dailyRate = b['dailyRate'];
    // Hanya baris yang berisi agar slip ringkas: (label, nilai, keterangan)
    final earnings = <(String, double, String?)>[
      (
        'Gaji pokok',
        n(slip['basicSalary']),
        dailyRate == null
            ? null
            : b['basicDays'] != null
                ? 'Gaji harian ${rp(n(dailyRate))} × ${b['basicDays']} hari berjalan; digenapkan di akhir periode'
                : 'Gaji harian ${rp(n(dailyRate))}; periode penuh, digenapkan',
      ),
      ('Uang makan', n(slip['mealAllowance']), mealDays == null ? null : '$mealDays hari masuk tepat waktu${noMeal ? '; hari telat tidak dapat uang makan' : ''}'),
      ('Tunjangan full hadir', n(slip['attendanceAllowance']), b['unusedOff'] == null ? null : '${b['unusedOff']} jatah off tidak diambil'),
      ('Lembur', n(slip['overtimePay']), '$daysPresent hari masuk'),
      (
        'Tunjangan masa kerja',
        n(slip['tenureAllowance']),
        slip['joinDate'] != null ? 'Masuk ${date(slip['joinDate'])}; $tenureText s.d. tutup buku ${date(slip['periodEnd'])}' : null,
      ),
      ('Tunjangan transportasi', n(slip['transportAllowance']), null),
      ('Tunjangan keluarga', n(slip['familyAllowance']), 'Status menikah'),
      ('Tunjangan prestasi (KPI)', n(slip['bonusIncentive']), slip['kpiScore'] != null ? 'KPI ${slip['kpiScore']}${slip['kpiGrade'] != null ? ', nilai ${slip['kpiGrade']}' : ''}' : null),
      ('Service charge', n(slip['serviceCharge']), null),
      ('Pendapatan lain', n(slip['otherEarning']), null),
    ].where((e) => e.$1 == 'Gaji pokok' || e.$2 != 0).toList();
    final deductions = <(String, double, String?)>[
      ('Potongan tidak masuk (${slip['unpaidLeaveDays']} hari)', n(slip['unpaidDeduction']), null),
      ('Denda terlambat masuk (${late.length} hari)', n(slip['latePenalty']), null),
      ('Denda terlambat istirahat', n(slip['breakLatePenalty']), '${slip['breakLateCharged']} dari ${slip['breakLateMinutes']} menit dipotong'),
      ('Denda off (akhir pekan, libur nasional, melebihi jatah)', n(slip['offFine']), null),
      ('Denda SOP', n(slip['sopFineDeduction']), null),
      ('Denda stok', n(slip['stockFineDeduction']), null),
      ('Tidak masuk tanpa keterangan (${slip['absentDays']} hari)', n(slip['officeAbsentDeduction']), null),
      (
        'Cicilan kasbon',
        n(slip['kasbonDeduction']),
        kasbons.isEmpty
            ? null
            : kasbons
                .map((k) => 'Kasbon${k['disbursedAt'] != null ? ' ${date(k['disbursedAt'])}' : ''}${k['loanAmount'] != null ? ' sebesar ${rp(n(k['loanAmount']))}' : ''}: cicilan ${rp(n(k['amount']))}')
                .join('\n'),
      ),
      ('Denda / sanksi', n(slip['sanctionDeduction']), null),
      ('BPJS Kesehatan', n(slip['bpjsKesehatan']), null),
      ('BPJS Ketenagakerjaan', n(slip['bpjsKetenagakerjaan']), null),
      ('Potongan lain', n(slip['otherDeduction']), null),
    ].where((e) => e.$2 != 0).toList();

    Widget line(String label, double value, {bool minus = false, bool bold = false, String? note}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(child: Text(label, style: TextStyle(fontWeight: bold ? FontWeight.bold : null))),
                  Text(
                    '${minus ? '- ' : ''}${rp(value)}',
                    style: TextStyle(fontWeight: bold ? FontWeight.bold : null, color: minus ? Colors.red.shade700 : null),
                  ),
                ],
              ),
              if (note != null) Text(note, style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
            ],
          ),
        );
    Widget small(String left, String right, {bool red = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Row(
            children: [
              Expanded(child: Text(left, style: const TextStyle(fontSize: 13))),
              Text(right, style: TextStyle(fontSize: 13, color: red ? Colors.red.shade700 : null)),
            ],
          ),
        );

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: Text('${slip['asOf'] != null ? 'Gaji berjalan' : 'Slip'} ${_PayslipScreenState._period(slip)}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: const Color(0xFF0F172A),
        foregroundColor: Colors.white,
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(slip['outlet']?['name'] ?? '-', style: const TextStyle(fontWeight: FontWeight.bold)),
                  Text(
                    'Periode ${_PayslipScreenState._date(slip['periodStart'])} – ${_PayslipScreenState._date(slip['periodEnd'])}',
                    style: TextStyle(color: Colors.grey.shade700),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Hadir ${slip['daysPresent']} hari · tidak masuk ${slip['absentDays']} hari · terlambat ${slip['lateMinutes']} menit',
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                  ),
                  const Divider(height: 24),
                  const Text('Pendapatan', style: TextStyle(fontWeight: FontWeight.bold)),
                  for (final e in earnings) line(e.$1, e.$2, note: e.$3),
                  if (deductions.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    const Text('Potongan', style: TextStyle(fontWeight: FontWeight.bold)),
                    for (final d in deductions) line(d.$1, d.$2, minus: true, note: d.$3),
                  ],
                  if (late.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    const Text('Terlambat masuk', style: TextStyle(fontWeight: FontWeight.bold)),
                    for (final l in late)
                      small(
                        '${date(l['date'])}${l['clockIn'] != null ? ' · masuk ${l['clockIn']}' : ''}',
                        [
                          '${l['minutes']} menit',
                          if (noMeal) 'tanpa uang makan',
                          if (latePerDay > 0) 'denda ${rp(latePerDay)}',
                        ].join(' · '),
                        red: true,
                      ),
                  ],
                  if (breakLate.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    const Text('Terlambat istirahat', style: TextStyle(fontWeight: FontWeight.bold)),
                    for (final l in breakLate)
                      small(
                        date(l['date']),
                        (l['charged'] ?? 0) > 0
                            ? '${l['minutes']} menit · ${l['charged']} dipotong${breakRate > 0 ? ' = ${rp(l['charged'] * breakRate)}' : ''}'
                            : '${l['minutes']} menit · ditoleransi',
                        red: (l['charged'] ?? 0) > 0,
                      ),
                  ],
                  const Divider(height: 24),
                  line('A. Gaji ditransfer (gaji bersih)', n(slip['netSalary']), bold: true),
                  if (n(slip['monthlyBonus']) + n(slip['dailyBonus']) != 0) ...[
                    line('B. Di luar gaji: bonus bulanan', n(slip['monthlyBonus'])),
                    line('B. Di luar gaji: bonus harian', n(slip['dailyBonus'])),
                    line('Total pendapatan (A + B)', n(slip['netSalary']) + n(slip['monthlyBonus']) + n(slip['dailyBonus']), bold: true),
                  ],
                  if (skips.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    const Text('Lembur tanpa istirahat (tunai dari kasir, tidak masuk gaji)', style: TextStyle(fontWeight: FontWeight.bold)),
                    for (final s in skips)
                      small(
                        date(s['date']),
                        [
                          '${s['hours']} jam',
                          rp(n(s['amount'])),
                          if (s['manual'] != true) s['paidAt'] != null ? 'sudah dibayar' : 'belum dibayar',
                        ].join(' · '),
                      ),
                  ],
                  if ((slip['adjustmentNote'] ?? '').toString().isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text('Catatan: ${slip['adjustmentNote']}', style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
                    ),
                  const SizedBox(height: 8),
                  if (slip['asOf'] != null)
                    Text(
                      'Perkiraan sampai ${_PayslipScreenState._date(slip['asOf'])}. Angka final mengikuti hitung gaji HR di akhir periode.',
                      style: TextStyle(fontSize: 12, color: Colors.orange.shade900),
                    )
                  else
                  Text(
                    slip['isPaid'] == true && slip['paidAt'] != null
                        ? 'Dibayar ${DateFormat('d MMM yyyy', 'id_ID').format(DateTime.parse(slip['paidAt']).toLocal())}'
                        : 'Belum dibayar',
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
                  ),
                ],
              ),
            ),
          ),
          if (slip['asOf'] == null && slip['id'] != null) ...[
            const SizedBox(height: 12),
            Builder(
              builder: (ctx) => ElevatedButton.icon(
                icon: const Icon(Icons.picture_as_pdf_outlined),
                label: const Text('Unduh slip PDF'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0F172A),
                  foregroundColor: Colors.white,
                  minimumSize: const Size.fromHeight(48),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                onPressed: () async {
                  final messenger = ScaffoldMessenger.of(ctx);
                  try {
                    final url = await ApiService.getPayslipPdfUrl(slip['id'].toString());
                    final ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
                    if (!ok) messenger.showSnackBar(const SnackBar(content: Text('PDF tidak bisa dibuka di HP ini')));
                  } catch (e) {
                    messenger.showSnackBar(SnackBar(content: Text(e.toString().replaceAll('Exception: ', ''))));
                  }
                },
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'Slip PDF berisi rincian off, terlambat, dan jenis potongan.',
              style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
              textAlign: TextAlign.center,
            ),
          ],
        ],
      ),
    );
  }
}
