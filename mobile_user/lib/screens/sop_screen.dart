import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';
import '../services/api_service.dart';

const _ink = Color(0xFF0F172A);

/// SOP perusahaan (PDF dari HR). Kru membuka PDF lalu menandai "Sudah saya baca".
class SopScreen extends StatefulWidget {
  const SopScreen({super.key});

  @override
  State<SopScreen> createState() => _SopScreenState();
}

class _SopScreenState extends State<SopScreen> {
  List<dynamic>? _sops;
  String? _error;
  String? _busyId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final list = await ApiService.getMySops();
      if (mounted) setState(() => _sops = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    }
  }

  void _snack(String text) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _open(Map sop) async {
    setState(() => _busyId = sop['id']);
    try {
      final url = await ApiService.getSopFileUrl(sop['id']);
      final ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
      if (!ok) _snack('PDF tidak bisa dibuka di HP ini');
    } catch (e) {
      _snack(e.toString().replaceAll('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _markRead(Map sop) async {
    setState(() => _busyId = sop['id']);
    try {
      await ApiService.markSopRead(sop['id']);
      _snack('Tercatat sudah dibaca');
      await _load();
    } catch (e) {
      _snack(e.toString().replaceAll('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final unread = (_sops ?? []).where((s) => s['readAt'] == null).length;
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('SOP', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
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
            : _sops == null
                ? const Center(child: CircularProgressIndicator())
                : _sops!.isEmpty
                    ? ListView(children: const [
                        Padding(
                          padding: EdgeInsets.all(24),
                          child: Text('Belum ada SOP dari HR.', textAlign: TextAlign.center, style: TextStyle(color: Colors.grey)),
                        ),
                      ])
                    : ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          Text(
                            unread == 0 ? 'Semua SOP sudah Anda baca.' : '$unread SOP belum Anda baca. Buka, baca, lalu tekan "Sudah saya baca".',
                            style: TextStyle(color: Colors.grey.shade700),
                          ),
                          const SizedBox(height: 12),
                          ..._sops!.map((s) => _card(s as Map)),
                        ],
                      ),
      ),
    );
  }

  Widget _card(Map s) {
    final readAt = s['readAt'] as String?;
    final busy = _busyId == s['id'];
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      elevation: 0,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: Colors.grey.shade200)),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(s['category'], style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
            const SizedBox(height: 2),
            Text(s['title'], style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
            const SizedBox(height: 10),
            Row(children: [
              OutlinedButton.icon(
                onPressed: busy ? null : () => _open(s),
                icon: const Icon(Icons.picture_as_pdf_outlined, size: 18),
                label: const Text('Buka SOP'),
              ),
              const SizedBox(width: 8),
              if (readAt != null)
                Expanded(
                  child: Row(children: [
                    Icon(Icons.check_circle, size: 18, color: Colors.green.shade700),
                    const SizedBox(width: 4),
                    Flexible(
                      child: Text(
                        'Dibaca ${DateFormat('d MMM yyyy', 'id_ID').format(DateTime.parse(readAt).toLocal())}',
                        style: TextStyle(fontSize: 12, color: Colors.green.shade700),
                      ),
                    ),
                  ]),
                )
              else
                FilledButton(
                  onPressed: busy ? null : () => _markRead(s),
                  style: FilledButton.styleFrom(backgroundColor: _ink),
                  child: const Text('Sudah saya baca'),
                ),
            ]),
          ],
        ),
      ),
    );
  }
}
