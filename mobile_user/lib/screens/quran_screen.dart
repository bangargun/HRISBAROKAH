import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/api_service.dart';
import 'mushaf_screen.dart';

const _ink = Color(0xFF0F172A);
const _gold = Color(0xFFE5B84B);
const _lastReadPref = 'quran_last_read'; // "surah:ayat:namaLatin"

/// Al-Qur'an: daftar 114 surah dan lanjutkan dari ayat terakhir yang ditandai.
class QuranScreen extends StatefulWidget {
  const QuranScreen({super.key});

  @override
  State<QuranScreen> createState() => _QuranScreenState();
}

class _QuranScreenState extends State<QuranScreen> {
  List<dynamic>? _surahs;
  String? _error;
  String _query = '';
  String? _lastRead;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    final prefs = await SharedPreferences.getInstance();
    try {
      final list = await ApiService.getSurahs();
      if (mounted) {
        setState(() {
          _surahs = list;
          _lastRead = prefs.getString(_lastReadPref);
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    }
  }

  Future<void> _openSurah(int number, String name, {int? ayah}) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => SurahScreen(number: number, nameLatin: name, startAyah: ayah)));
    final prefs = await SharedPreferences.getInstance();
    if (mounted) setState(() => _lastRead = prefs.getString(_lastReadPref));
  }

  @override
  Widget build(BuildContext context) {
    final q = _query.toLowerCase();
    final shown = (_surahs ?? [])
        .where((s) => q.isEmpty || (s['nameLatin'] as String).toLowerCase().contains(q) || '${s['number']}' == q)
        .toList();
    final last = _lastRead?.split(':');
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text("Al-Qur'an", style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: _ink,
        foregroundColor: Colors.white,
      ),
      body: _error != null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text(_error!, textAlign: TextAlign.center),
                  TextButton(onPressed: _load, child: const Text('Coba lagi')),
                ]),
              ),
            )
          : _surahs == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    const QuranTargetCard(),
                    if (last != null && last.length >= 3)
                      Card(
                        color: _ink,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        child: ListTile(
                          leading: const Icon(Icons.bookmark, color: _gold),
                          title: const Text('Penanda baca per surah', style: TextStyle(color: Colors.white70, fontSize: 13)),
                          subtitle: Text('${last.sublist(2).join(':')} · ayat ${last[1]}',
                              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16)),
                          trailing: const Icon(Icons.chevron_right, color: Colors.white70),
                          onTap: () => _openSurah(int.parse(last[0]), last.sublist(2).join(':'), ayah: int.parse(last[1])),
                        ),
                      ),
                    const SizedBox(height: 8),
                    TextField(
                      onChanged: (v) => setState(() => _query = v.trim()),
                      decoration: InputDecoration(
                        prefixIcon: const Icon(Icons.search),
                        hintText: 'Cari surah (nama atau nomor)',
                        filled: true,
                        fillColor: Colors.white,
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                    ),
                    const SizedBox(height: 8),
                    for (final s in shown)
                      ListTile(
                        onTap: () => _openSurah(s['number'], s['nameLatin']),
                        leading: CircleAvatar(backgroundColor: _gold.withValues(alpha: 0.2), child: Text('${s['number']}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: _ink))),
                        title: Text(s['nameLatin'], style: const TextStyle(fontWeight: FontWeight.w600)),
                        subtitle: Text('${s['meaning']} · ${s['place']} · ${s['ayahCount']} ayat'),
                        trailing: Text(s['name'], style: const TextStyle(fontSize: 20), textDirection: TextDirection.rtl),
                      ),
                  ],
                ),
    );
  }
}

class SurahScreen extends StatefulWidget {
  const SurahScreen({super.key, required this.number, required this.nameLatin, this.startAyah});
  final int number;
  final String nameLatin;
  final int? startAyah;

  @override
  State<SurahScreen> createState() => _SurahScreenState();
}

class _SurahScreenState extends State<SurahScreen> {
  Map<String, dynamic>? _surah;
  String? _error;
  int? _marked;
  final _keys = <int, GlobalKey>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final s = await ApiService.getSurah(widget.number);
      final prefs = await SharedPreferences.getInstance();
      final last = prefs.getString(_lastReadPref)?.split(':');
      if (!mounted) return;
      setState(() {
        _surah = s;
        _marked = last != null && last[0] == '${widget.number}' ? int.tryParse(last[1]) : null;
      });
      final start = widget.startAyah;
      if (start != null) {
        WidgetsBinding.instance.addPostFrameCallback((_) async {
          // Ayat yang jauh di bawah belum dibangun: gulir bertahap sampai terlihat
          for (var i = 0; i < 40 && _keys[start]?.currentContext == null; i++) {
            await _scroll.animateTo(_scroll.offset + 1200, duration: const Duration(milliseconds: 60), curve: Curves.linear);
          }
          final ctx = _keys[start]?.currentContext;
          if (ctx != null && ctx.mounted) Scrollable.ensureVisible(ctx, alignment: 0.1);
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    }
  }

  final _scroll = ScrollController();

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _mark(int ayah) async {
    await (await SharedPreferences.getInstance()).setString(_lastReadPref, '${widget.number}:$ayah:${widget.nameLatin}');
    setState(() => _marked = ayah);
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Ditandai: ${widget.nameLatin} ayat $ayah')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = _surah;
    final ayahs = (s?['ayahs'] as List?) ?? const [];
    // Basmalah sebelum surah, kecuali Al-Fatihah (sudah ayat pertama) dan At-Taubah
    final basmalah = widget.number != 1 && widget.number != 9;
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: Text(widget.nameLatin, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: _ink,
        foregroundColor: Colors.white,
      ),
      body: _error != null
          ? Center(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)),
                TextButton(onPressed: _load, child: const Text('Coba lagi')),
              ]),
            )
          : s == null
              ? const Center(child: CircularProgressIndicator())
              : ListView.builder(
                  controller: _scroll,
                  itemCount: ayahs.length + 1,
                  itemBuilder: (_, i) {
                    if (i == 0) {
                      return Padding(
                        padding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
                        child: Column(children: [
                          Text(s['name'], style: const TextStyle(fontSize: 28), textDirection: TextDirection.rtl),
                          Text('${s['meaning']} · ${s['place']} · ${s['ayahCount']} ayat', style: TextStyle(color: Colors.grey.shade700)),
                          if (basmalah) ...[
                            const SizedBox(height: 16),
                            const Text('بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ', style: TextStyle(fontSize: 24), textDirection: TextDirection.rtl),
                          ],
                          const Divider(height: 32),
                          Text('Ketuk lama sebuah ayat untuk menandai terakhir dibaca.', style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
                        ]),
                      );
                    }
                    final a = ayahs[i - 1] as Map;
                    final n = a['n'] as int;
                    final marked = _marked == n;
                    return InkWell(
                      key: _keys.putIfAbsent(n, () => GlobalKey()),
                      onLongPress: () => _mark(n),
                      child: Container(
                        color: marked ? _gold.withValues(alpha: 0.12) : null,
                        padding: const EdgeInsets.fromLTRB(20, 14, 20, 14),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                          Row(children: [
                            CircleAvatar(radius: 14, backgroundColor: _ink, child: Text('$n', style: const TextStyle(fontSize: 11, color: Colors.white))),
                            if (marked) ...[const SizedBox(width: 8), const Icon(Icons.bookmark, size: 18, color: Color(0xFF8A6A12))],
                            const Spacer(),
                          ]),
                          const SizedBox(height: 10),
                          Text(a['arab'], textAlign: TextAlign.right, textDirection: TextDirection.rtl, style: const TextStyle(fontSize: 26, height: 1.9)),
                          const SizedBox(height: 8),
                          Text(a['latin'], style: TextStyle(fontStyle: FontStyle.italic, color: Colors.teal.shade800)),
                          const SizedBox(height: 4),
                          Text(a['id'], style: const TextStyle(fontSize: 15, height: 1.5)),
                          const Divider(height: 24),
                        ]),
                      ),
                    );
                  },
                ),
    );
  }
}
