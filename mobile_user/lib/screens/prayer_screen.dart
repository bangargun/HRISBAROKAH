import 'dart:async';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/alarm_sound.dart';
import '../services/api_service.dart';

const _ink = Color(0xFF0F172A);
const _gold = Color(0xFFE5B84B);
const _alarmPref = 'prayer_alarm_on';
const _labels = {
  'imsak': 'Imsak',
  'subuh': 'Subuh',
  'terbit': 'Terbit',
  'dzuhur': 'Dzuhur',
  'ashar': 'Ashar',
  'maghrib': 'Maghrib',
  'isya': 'Isya',
};
// Waktu sholat (imsak dan terbit hanya informasi)
const _prayers = {'subuh', 'dzuhur', 'ashar', 'maghrib', 'isya'};
// Pengingat 10 menit sebelum masuk waktu: sholat di jam kerja
const _preAlarm = {'dzuhur', 'ashar', 'maghrib'};

class _Slot {
  final String key;
  final DateTime at;
  final String time;
  _Slot(this.key, this.at, this.time);
}

List<_Slot> _slots(Map<String, dynamic> data) => [
      for (final day in data['days'] as List)
        for (final t in day['times'] as List) _Slot(t['key'], DateTime.parse(t['at']).toLocal(), t['time']),
    ];

String _countdown(Duration d) {
  final h = d.inHours;
  final m = d.inMinutes % 60;
  return h > 0 ? '$h jam $m menit lagi' : '${d.inMinutes < 1 ? 'kurang dari 1' : m} menit lagi';
}

Future<bool> prayerAlarmEnabled() async => (await SharedPreferences.getInstance()).getBool(_alarmPref) ?? true;

/// Kartu jadwal sholat di beranda: waktu sholat berikutnya dengan hitung mundur, dan alarm selama
/// aplikasi terbuka (10 menit sebelum Dzuhur, Ashar, Maghrib, dan saat masuk waktu).
class PrayerCard extends StatefulWidget {
  const PrayerCard({super.key});

  @override
  State<PrayerCard> createState() => _PrayerCardState();
}

class _PrayerCardState extends State<PrayerCard> {
  Map<String, dynamic>? _data;
  Timer? _timer;
  final _fired = <String>{};
  DateTime _now = DateTime.now();

  @override
  void initState() {
    super.initState();
    _load();
    _timer = Timer.periodic(const Duration(seconds: 20), (_) => _tick());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final d = await ApiService.getPrayerTimes();
      if (mounted) setState(() => _data = d);
    } catch (_) {
      // Tanpa data karyawan / offline: kartu tidak tampil
    }
  }

  Future<void> _tick() async {
    if (!mounted) return;
    setState(() => _now = DateTime.now());
    final data = _data;
    if (data == null) return;
    // Hari berganti: muat jadwal baru
    if (_slots(data).every((s) => s.at.isBefore(_now))) return _load();
    if (!await prayerAlarmEnabled()) return;
    for (final s in _slots(data).where((s) => _prayers.contains(s.key))) {
      final before = s.at.difference(_now);
      final pre = _preAlarm.contains(s.key) && before > const Duration(minutes: 9) && before <= const Duration(minutes: 10);
      final now = before <= Duration.zero && before > const Duration(minutes: -1);
      final key = '${s.at.toIso8601String()}-${pre ? 'pre' : 'now'}';
      if ((pre || now) && _fired.add(key)) _alarm(s, pre);
    }
  }

  void _alarm(_Slot s, bool pre) {
    playAlarm(adhan: !pre);
    final messenger = ScaffoldMessenger.of(context);
    messenger.clearMaterialBanners();
    messenger.showMaterialBanner(MaterialBanner(
      backgroundColor: _ink,
      leading: const Icon(Icons.mosque, color: _gold),
      content: Text(
        pre ? 'Waktu ${_labels[s.key]} ${s.time}, 10 menit lagi. Atur giliran sholat dengan rekan.' : 'Telah masuk waktu ${_labels[s.key]} (${s.time}).',
        style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
      ),
      actions: [TextButton(onPressed: messenger.hideCurrentMaterialBanner, child: const Text('Tutup', style: TextStyle(color: _gold)))],
    ));
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    if (data == null) return const SizedBox.shrink();
    final next = _slots(data).where((s) => _prayers.contains(s.key) && s.at.isAfter(_now)).firstOrNull;
    return InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PrayerScreen())),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: Colors.grey.shade200),
        ),
        child: Row(children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: _gold.withValues(alpha: 0.18), borderRadius: BorderRadius.circular(12)),
            child: const Icon(Icons.mosque, color: Color(0xFF8A6A12)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: next == null
                ? const Text('Jadwal sholat')
                : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('${_labels[next.key]} ${next.time} ${data['zone']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                    Text('${_countdown(next.at.difference(_now))} · ${data['location']}',
                        style: TextStyle(fontSize: 12, color: Colors.grey.shade700)),
                  ]),
          ),
          const Icon(Icons.chevron_right, color: Colors.grey),
        ]),
      ),
    );
  }
}

/// Jadwal sholat hari ini dan pengaturan alarm.
class PrayerScreen extends StatefulWidget {
  const PrayerScreen({super.key});

  @override
  State<PrayerScreen> createState() => _PrayerScreenState();
}

class _PrayerScreenState extends State<PrayerScreen> {
  Map<String, dynamic>? _data;
  String? _error;
  bool _alarmOn = true;

  @override
  void initState() {
    super.initState();
    prayerAlarmEnabled().then((v) => mounted ? setState(() => _alarmOn = v) : null);
    ApiService.getPrayerTimes().then(
      (d) => mounted ? setState(() => _data = d) : null,
      onError: (e) => mounted ? setState(() => _error = e.toString().replaceAll('Exception: ', '')) : null,
    );
  }

  Future<void> _setAlarm(bool on) async {
    await (await SharedPreferences.getInstance()).setBool(_alarmPref, on);
    setState(() => _alarmOn = on);
    if (on) playAlarm();
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    final now = DateTime.now();
    final today = data == null ? <_Slot>[] : _slots({'days': [(data['days'] as List).first]});
    final next = today.where((s) => _prayers.contains(s.key) && s.at.isAfter(now)).firstOrNull;
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Jadwal Sholat', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        backgroundColor: _ink,
        foregroundColor: Colors.white,
      ),
      body: _error != null
          ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)))
          : data == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Text('${data['location']} · ${data['zone']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                    Text('Metode ${data['method']}', style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
                    const SizedBox(height: 12),
                    Card(
                      elevation: 0,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: Colors.grey.shade200)),
                      child: Column(children: [
                        for (final s in today)
                          Container(
                            color: s == next ? _gold.withValues(alpha: 0.15) : null,
                            child: ListTile(
                              dense: !_prayers.contains(s.key),
                              title: Text(_labels[s.key]!,
                                  style: TextStyle(
                                    fontWeight: _prayers.contains(s.key) ? FontWeight.w600 : null,
                                    color: _prayers.contains(s.key) ? null : Colors.grey.shade600,
                                  )),
                              subtitle: s == next ? Text(_countdown(s.at.difference(now))) : null,
                              trailing: Text(s.time, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold, fontFeatures: [FontFeature.tabularFigures()])),
                            ),
                          ),
                      ]),
                    ),
                    const SizedBox(height: 12),
                    SwitchListTile(
                      value: _alarmOn,
                      onChanged: _setAlarm,
                      title: const Text('Alarm sholat'),
                      subtitle: const Text('Bunyi 10 menit sebelum Dzuhur, Ashar, Maghrib dan saat masuk waktu. Hanya saat aplikasi terbuka.'),
                    ),
                  ],
                ),
    );
  }
}
