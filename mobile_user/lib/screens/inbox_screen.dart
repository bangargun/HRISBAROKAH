import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';

const _ink = Color(0xFF0F172A);

/// Kotak masuk: pengumuman HR dan pemberitahuan hasil pengajuan.
class InboxScreen extends StatefulWidget {
  const InboxScreen({super.key, this.openId});

  /// Dibuka dari teks berjalan: langsung tampilkan pesan ini
  final String? openId;

  @override
  State<InboxScreen> createState() => _InboxScreenState();
}

class _InboxScreenState extends State<InboxScreen> {
  List<dynamic>? _items;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load().then((_) {
      final target = _items?.where((m) => m['id'] == widget.openId).firstOrNull;
      if (target != null && mounted) _open(target as Map);
    });
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final items = await ApiService.getInbox();
      if (mounted) setState(() => _items = items);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    }
  }

  Future<void> _open(Map m) async {
    if (m['readAt'] == null) {
      ApiService.markInboxRead(m['id']).then((_) {
        if (mounted) setState(() => m['readAt'] = DateTime.now().toIso8601String());
      }).catchError((_) {});
    }
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.6,
        maxChildSize: 0.95,
        builder: (_, controller) => ListView(
          controller: controller,
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          children: [
            Text(_date(m), style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
            const SizedBox(height: 4),
            Text(m['title'], style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            const SizedBox(height: 12),
            SelectableText(m['body'], style: const TextStyle(fontSize: 15, height: 1.5)),
          ],
        ),
      ),
    );
  }

  static String _date(Map m) =>
      DateFormat('EEEE, d MMM yyyy HH:mm', 'id_ID').format(DateTime.parse(m['startsAt']).toLocal());

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Kotak Masuk', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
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
            : _items == null
                ? const Center(child: CircularProgressIndicator())
                : _items!.isEmpty
                    ? ListView(children: const [
                        Padding(
                          padding: EdgeInsets.all(32),
                          child: Text('Belum ada pesan.', textAlign: TextAlign.center, style: TextStyle(color: Colors.grey)),
                        ),
                      ])
                    : ListView.separated(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        itemCount: _items!.length,
                        separatorBuilder: (_, _) => const Divider(height: 1),
                        itemBuilder: (_, i) {
                          final m = _items![i] as Map;
                          final unread = m['readAt'] == null;
                          final announcement = m['kind'] == 'ANNOUNCEMENT';
                          return ListTile(
                            onTap: () => _open(m),
                            leading: CircleAvatar(
                              backgroundColor: announcement ? Colors.amber.shade100 : Colors.blue.shade50,
                              child: Icon(announcement ? Icons.campaign : Icons.notifications,
                                  color: announcement ? Colors.amber.shade900 : Colors.blue.shade800),
                            ),
                            title: Text(m['title'], style: TextStyle(fontWeight: unread ? FontWeight.bold : FontWeight.normal)),
                            subtitle: Text('${announcement ? 'Pengumuman HR' : 'Pemberitahuan'} · ${_date(m)}\n${m['body']}',
                                maxLines: 3, overflow: TextOverflow.ellipsis),
                            isThreeLine: true,
                            trailing: unread
                                ? Container(width: 10, height: 10, decoration: const BoxDecoration(color: Colors.red, shape: BoxShape.circle))
                                : null,
                          );
                        },
                      ),
      ),
    );
  }
}
