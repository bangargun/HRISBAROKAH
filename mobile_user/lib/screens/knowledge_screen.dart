import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';

const _ink = Color(0xFF0F172A);

/// Knowledge: artikel dari HR, per kategori, dengan pencarian.
class KnowledgeScreen extends StatefulWidget {
  const KnowledgeScreen({super.key});

  @override
  State<KnowledgeScreen> createState() => _KnowledgeScreenState();
}

class _KnowledgeScreenState extends State<KnowledgeScreen> {
  List<dynamic>? _items;
  String? _error;
  String _query = '';
  String? _category;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final items = await ApiService.getKnowledge();
      if (mounted) setState(() => _items = items);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    }
  }

  @override
  Widget build(BuildContext context) {
    final all = _items ?? [];
    final categories = {for (final a in all) a['category'] as String}.toList()..sort();
    final shown = all.where((a) {
      if (_category != null && a['category'] != _category) return false;
      return _query.isEmpty || (a['title'] as String).toLowerCase().contains(_query.toLowerCase());
    }).toList();

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Knowledge', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: _ink,
        foregroundColor: Colors.white,
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            TextField(
              onChanged: (v) => setState(() => _query = v.trim()),
              decoration: InputDecoration(
                prefixIcon: const Icon(Icons.search),
                hintText: 'Cari artikel',
                filled: true,
                fillColor: Colors.white,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
              ),
            ),
            if (categories.length > 1) ...[
              const SizedBox(height: 10),
              Wrap(spacing: 8, runSpacing: 4, children: [
                ChoiceChip(label: const Text('Semua'), selected: _category == null, onSelected: (_) => setState(() => _category = null)),
                for (final c in categories)
                  ChoiceChip(label: Text(c), selected: _category == c, onSelected: (_) => setState(() => _category = c)),
              ]),
            ],
            const SizedBox(height: 12),
            if (_error != null)
              Column(children: [Text(_error!, textAlign: TextAlign.center), TextButton(onPressed: _load, child: const Text('Coba lagi'))])
            else if (_items == null)
              const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()))
            else if (shown.isEmpty)
              Padding(
                padding: const EdgeInsets.all(24),
                child: Text(all.isEmpty ? 'Belum ada artikel dari HR.' : 'Tidak ada artikel yang cocok.',
                    textAlign: TextAlign.center, style: const TextStyle(color: Colors.grey)),
              )
            else
              ...shown.map((a) => _card(a as Map)),
          ],
        ),
      ),
    );
  }

  Widget _card(Map a) => Card(
        margin: const EdgeInsets.only(bottom: 12),
        clipBehavior: Clip.antiAlias,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: Colors.grey.shade200)),
        child: InkWell(
          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => KnowledgeArticleScreen(id: a['id'], title: a['title']))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (a['coverUrl'] != null)
              Image.network('${ApiService.backendOrigin}${a['coverUrl']}', height: 140, width: double.infinity, fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => const SizedBox.shrink()),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(a['category'], style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
                const SizedBox(height: 2),
                Text(a['title'], style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
              ]),
            ),
          ]),
        ),
      );
}

class KnowledgeArticleScreen extends StatefulWidget {
  const KnowledgeArticleScreen({super.key, required this.id, required this.title});
  final String id;
  final String title;

  @override
  State<KnowledgeArticleScreen> createState() => _KnowledgeArticleScreenState();
}

class _KnowledgeArticleScreenState extends State<KnowledgeArticleScreen> {
  Map<String, dynamic>? _article;
  String? _error;

  @override
  void initState() {
    super.initState();
    ApiService.getKnowledgeArticle(widget.id).then(
      (a) => mounted ? setState(() => _article = a) : null,
      onError: (e) => mounted ? setState(() => _error = e.toString().replaceAll('Exception: ', '')) : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    final a = _article;
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: Text(widget.title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
        backgroundColor: _ink,
        foregroundColor: Colors.white,
      ),
      body: _error != null
          ? Center(child: Text(_error!))
          : a == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(
                  children: [
                    if (a['coverUrl'] != null)
                      Image.network('${ApiService.backendOrigin}${a['coverUrl']}', height: 200, fit: BoxFit.cover,
                          errorBuilder: (_, _, _) => const SizedBox.shrink()),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 16, 20, 32),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${a['category']} · ${DateFormat('d MMM yyyy', 'id_ID').format(DateTime.parse(a['updatedAt']).toLocal())}',
                            style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
                        const SizedBox(height: 6),
                        Text(a['title'], style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold)),
                        const SizedBox(height: 16),
                        ...articleBody(a['body'] as String),
                      ]),
                    ),
                  ],
                ),
    );
  }
}

/// Isi artikel: paragraf dipisah baris kosong, baris "- " jadi butir daftar, **teks** jadi tebal.
List<Widget> articleBody(String body) {
  const style = TextStyle(fontSize: 15, height: 1.55, color: Color(0xFF1E293B));
  TextSpan rich(String text) {
    final parts = text.split('**');
    return TextSpan(style: style, children: [
      for (var i = 0; i < parts.length; i++)
        TextSpan(text: parts[i], style: i.isOdd ? const TextStyle(fontWeight: FontWeight.bold) : null),
    ]);
  }

  final widgets = <Widget>[];
  for (final block in body.replaceAll('\r\n', '\n').split(RegExp(r'\n\s*\n'))) {
    final lines = block.trim().split('\n');
    if (lines.every((l) => l.trimLeft().startsWith('- '))) {
      for (final l in lines) {
        widgets.add(Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 4),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('•  ', style: style),
            Expanded(child: Text.rich(rich(l.trimLeft().substring(2)))),
          ]),
        ));
      }
    } else if (block.trim().isNotEmpty) {
      widgets.add(Text.rich(rich(lines.join('\n'))));
    }
    widgets.add(const SizedBox(height: 12));
  }
  return widgets;
}
