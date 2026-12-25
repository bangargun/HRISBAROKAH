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

  static const _ink = Color(0xFF15181E);
  static const _muted = Color(0xFF526070);
  static const _red = Color(0xFFBE123C);

  /// (latar, tulisan) per status hari; sama dengan PDF dan web admin.
  static const _tones = <String, (Color, Color)>{
    'HADIR': (Color(0xFFD1FAE5), Color(0xFF022C22)),
    'TELAT': (Color(0xFFFDE047), _ink),
    'ISTIRAHAT': (Color(0xFFFED7AA), _ink),
    'OFF': (Color(0xFF5B21B6), Colors.white),
    'CUTI': (Color(0xFF1E40AF), Colors.white),
    'ABSEN': (_red, Colors.white),
    'KOSONG': (Color(0xFFE2E8F0), _muted),
  };
  static (Color, Color) _tone(dynamic t) => _tones[t] ?? _tones['KOSONG']!;

  @override
  Widget build(BuildContext context) {
    final n = _PayslipScreenState._num;
    final rp = _PayslipScreenState._rupiah.format;
    final date = _PayslipScreenState._date;
    // Isi slip disusun backend agar sama dengan PDF dan web admin
    final view = slip['slip'] as Map;
    final days = view['days'] as List;
    final special = days.where((d) => d['tone'] != 'HADIR' && d['tone'] != 'KOSONG').toList();
    final outside = view['outside'] as List;
    final skips = (slip['skipBreaks'] as List?) ?? const [];
    final running = slip['asOf'] != null;

    const heading = TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: _ink);
    Widget section(List<Widget> children) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
        );
    Widget ruled(Widget child) => Container(
          padding: const EdgeInsets.symmetric(vertical: 8),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0xFFCBD5E1)))),
          child: child,
        );

    Widget amounts(String title, dynamic total, List lines, {bool minus = false}) {
      final color = minus ? _red : const Color(0xFF065F46);
      String money(dynamic v) => '${minus && n(v) != 0 ? '−' : ''}${rp(n(v))}';
      return section([
        Row(children: [
          Expanded(child: Text(title, style: heading.copyWith(color: color))),
          Text(money(total), style: heading.copyWith(color: color)),
        ]),
        if (lines.isEmpty) const Padding(padding: EdgeInsets.only(top: 8), child: Text('Tidak ada potongan.', style: TextStyle(color: _muted))),
        for (final l in lines)
          ruled(Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(l['label'], style: TextStyle(fontWeight: FontWeight.w600, color: n(l['amount']) == 0 ? _muted : _ink)),
                  if (l['note'] != null) Text(l['note'], style: const TextStyle(fontSize: 12, color: _muted)),
                ]),
              ),
              const SizedBox(width: 12),
              Text(money(l['amount']), style: TextStyle(fontWeight: FontWeight.w600, color: n(l['amount']) == 0 ? _muted : (minus ? _red : _ink))),
            ],
          )),
      ]);
    }

    Widget cell(Map d) {
      final (bg, fg) = _tone(d['tone']);
      return Semantics(
        label: [date(d['date']), d['label'], ...(d['notes'] as List)].where((x) => x != '').join(', '),
        excludeSemantics: true,
        child: Container(
          height: 38,
          alignment: Alignment.center,
          decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(4)),
          child: Text('${DateTime.parse(d['date']).day}', style: TextStyle(fontWeight: FontWeight.bold, color: fg)),
        ),
      );
    }

    final lead = DateTime.parse(days.first['date']).weekday - 1;
    final cells = <Widget>[for (var i = 0; i < lead; i++) const SizedBox(), for (final d in days) cell(d as Map)];
    while (cells.length % 7 != 0) {
      cells.add(const SizedBox());
    }
    Widget week(List<Widget> items) => Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Row(children: [
            for (final (i, c) in items.indexed) ...[if (i > 0) const SizedBox(width: 4), Expanded(child: c)],
          ]),
        );

    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: Text('${running ? 'Gaji berjalan' : 'Slip'} ${_PayslipScreenState._period(slip)}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: const Color(0xFF1E40AF),
        foregroundColor: Colors.white,
      ),
      body: ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          Container(
            color: const Color(0xFFFDE047),
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(running ? 'Perkiraan sampai ${date(slip['asOf'])}, belum final' : (slip['isPaid'] == true ? 'Gaji yang ditransfer' : 'Gaji yang akan ditransfer'), style: const TextStyle(color: _ink)),
                Text(rp(n(view['net'])), style: const TextStyle(fontSize: 32, fontWeight: FontWeight.bold, color: _ink)),
                Text('${rp(n(view['gross']))} dikurangi ${rp(n(view['totalDeductions']))}', style: const TextStyle(color: _ink)),
                if (!running)
                  Text(
                    slip['isPaid'] == true && slip['paidAt'] != null
                        ? 'Dibayar ${DateFormat('d MMM yyyy', 'id_ID').format(DateTime.parse(slip['paidAt']).toLocal())}'
                        : 'Belum dibayar',
                    style: const TextStyle(color: _ink),
                  ),
              ],
            ),
          ),
          section([
            const Text('Kehadiran', style: heading),
            Text('${slip['outlet']?['name'] ?? '-'}, ${date(slip['periodStart'])} sampai ${date(slip['periodEnd'])}', style: const TextStyle(color: _muted)),
            const SizedBox(height: 8),
            week([
              for (final d in const ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'])
                Text(d, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: _muted)),
            ]),
            for (var i = 0; i < cells.length; i += 7) week(cells.sublist(i, i + 7)),
            if (view['daysNote'] != null)
              Padding(padding: const EdgeInsets.only(top: 8), child: Text(view['daysNote'], style: const TextStyle(fontSize: 12, color: _muted))),
            const SizedBox(height: 8),
            for (final d in special)
              ruled(Row(children: [
                Container(width: 14, height: 14, decoration: BoxDecoration(color: _tone(d['tone']).$1, borderRadius: BorderRadius.circular(3))),
                const SizedBox(width: 8),
                Text(DateFormat('EEE, d MMM', 'id_ID').format(DateTime.parse(d['date']))),
                const SizedBox(width: 12),
                Expanded(child: Text([d['label'], ...(d['notes'] as List)].join(', '), textAlign: TextAlign.right, style: const TextStyle(color: _ink))),
              ])),
            const SizedBox(height: 12),
            Wrap(spacing: 24, runSpacing: 12, children: [
              for (final s in view['stats'] as List)
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(s['label'], style: const TextStyle(fontSize: 12, color: _muted)),
                  Text(s['value'], style: const TextStyle(fontWeight: FontWeight.bold, color: _ink)),
                ]),
            ]),
          ]),
          amounts('Pendapatan', view['gross'], view['earnings'] as List),
          amounts('Potongan', view['totalDeductions'], view['deductions'] as List, minus: true),
          if (outside.isNotEmpty || skips.isNotEmpty)
            section([
              const Text('Di luar gaji ini', style: heading),
              for (final o in outside)
                ruled(Row(children: [
                  Expanded(child: Text([o['label'], ?o['note']].join('\n'))),
                  const SizedBox(width: 12),
                  Text(rp(n(o['amount']))),
                ])),
              for (final s in skips)
                ruled(Row(children: [
                  Expanded(child: Text('Lembur tanpa istirahat ${date(s['date'])}')),
                  const SizedBox(width: 12),
                  Text([
                    '${s['hours']} jam',
                    rp(n(s['amount'])),
                    if (s['manual'] != true) s['paidAt'] != null ? 'sudah dibayar' : 'belum dibayar',
                  ].join(', ')),
                ])),
            ]),
          if ((slip['adjustmentNote'] ?? '').toString().isNotEmpty) section([Text('Catatan HR: ${slip['adjustmentNote']}')]),
          if (running)
            section([const Text('Angka final mengikuti hitung gaji HR di akhir periode.', style: TextStyle(color: _muted))]),
          if (!running && slip['id'] != null)
            section([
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
            ]),
        ],
      ),
    );
  }
}
