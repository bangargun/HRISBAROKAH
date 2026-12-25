import 'package:flutter/material.dart';
import '../services/api_service.dart';
import 'contract_screen.dart' show contractDate;

const _ink = Color(0xFF0F172A);

/// Peraturan perusahaan cabang kru: dibuka per bab, isinya versi yang diterbitkan HR.
class CompanyRulesScreen extends StatefulWidget {
  const CompanyRulesScreen({super.key});

  @override
  State<CompanyRulesScreen> createState() => _CompanyRulesScreenState();
}

class _CompanyRulesScreenState extends State<CompanyRulesScreen> {
  Map<String, dynamic>? _rules;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final rules = await ApiService.getCompanyRules();
      if (mounted) setState(() => _rules = rules);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: const Color(0xFFF8FAFC),
        appBar: AppBar(
          title: const Text('Peraturan Perusahaan', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          backgroundColor: _ink,
          foregroundColor: Colors.white,
        ),
        body: RefreshIndicator(
          onRefresh: _load,
          child: _error == null && _rules == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(padding: const EdgeInsets.all(16), children: _error != null ? _failed() : _content(_rules!)),
        ),
      );

  List<Widget> _failed() => [
        Text(_error!, textAlign: TextAlign.center),
        TextButton(onPressed: _load, child: const Text('Coba lagi')),
      ];

  List<Widget> _content(Map<String, dynamic> rules) {
    final chapters = (rules['chapters'] as List).cast<Map<String, dynamic>>();
    if (chapters.isEmpty) {
      return [Text('Peraturan perusahaan ${rules['outletName']} belum diterbitkan HR.', textAlign: TextAlign.center, style: const TextStyle(fontSize: 15))];
    }
    var number = 0;
    return [
      Text(rules['outletName'] as String, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
      const SizedBox(height: 2),
      Text('Berlaku mulai ${contractDate(rules['effectiveDate'] as String)}', style: const TextStyle(fontSize: 15, color: Color(0xFF475569))),
      const SizedBox(height: 14),
      for (final (i, c) in chapters.indexed)
        Card(
          margin: const EdgeInsets.only(bottom: 10),
          elevation: 0,
          clipBehavior: Clip.antiAlias,
          color: Colors.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: const BorderSide(color: Color(0xFFCBD5E1))),
          child: ExpansionTile(
            shape: const Border(),
            title: Text('Bab ${i + 1}. ${c['title']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
            childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
            children: [for (final a in c['articles'] as List) ..._article(++number, a as Map<String, dynamic>)],
          ),
        ),
    ];
  }

  List<Widget> _article(int number, Map<String, dynamic> a) {
    const body = TextStyle(fontSize: 15, height: 1.45);
    final table = a['table'] as Map<String, dynamic>?;
    return [
      const SizedBox(height: 12),
      Text('Pasal $number. ${a['title']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
      // Tabel dibuat menurun supaya terbaca di layar sempit
      if (table != null)
        for (final row in table['rows'] as List)
          Container(
            margin: const EdgeInsets.only(top: 8),
            padding: const EdgeInsets.only(left: 10),
            decoration: const BoxDecoration(border: Border(left: BorderSide(color: Color(0xFFC2410C), width: 3))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text((row as List).first as String, style: body.copyWith(fontWeight: FontWeight.w600)),
              for (var i = 1; i < row.length; i++) Text('${(table['head'] as List)[i]}: ${row[i]}', style: body),
            ]),
          ),
      for (final (i, text) in (a['items'] as List).indexed)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 24, child: Text('${i + 1}.', style: body)),
            Expanded(child: Text(text as String, style: body)),
          ]),
        ),
    ];
  }
}
