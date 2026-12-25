import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

const _dayTypeLabel = {'WEEKDAY': 'Hari kerja', 'WEEKEND': 'Akhir pekan', 'HOLIDAY': 'Libur nasional'};
const _green = Color(0xFF4ADE80);
const _amber = Color(0xFFFBBF24);
const _red = Color(0xFFF87171);

String _hhmm(String iso) => DateFormat('HH:mm').format(DateTime.parse(iso).toLocal());

/// Ringkasan hari ini di beranda: jam, jadwal, masuk (tepat waktu / terlambat), istirahat, pulang.
/// [data] = respons GET /attendance/today; [now] = jam HP (diperbarui tiap detik oleh beranda).
class TodayCard extends StatelessWidget {
  const TodayCard({super.key, required this.data, required this.now});
  final Map<String, dynamic>? data;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final att = data?['attendance'] as Map<String, dynamic>?;
    final schedule = data?['schedule'] as Map<String, dynamic>?;
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 8),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF1E293B), Color(0xFF0F172A)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: Text(
                  DateFormat('EEEE, d MMMM yyyy', 'id_ID').format(now),
                  style: const TextStyle(color: Colors.white70, fontSize: 13),
                ),
              ),
              Text(
                DateFormat('HH:mm:ss').format(now),
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 26,
                  fontWeight: FontWeight.bold,
                  fontFeatures: [FontFeature.tabularFigures()],
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          const Divider(color: Colors.white12, height: 16),
          if (data?['office']?['isOffice'] == true)
            ..._officeRows(att, data!['office'] as Map<String, dynamic>)
          else if (schedule != null)
            ..._rows(att, schedule)
          else
            _row(Icons.info_outline, 'Hari ini', 'Data absen belum termuat', null),
        ],
      ),
    );
  }

  /// Staf kantor: jam masuk/pulang pribadi, tanpa istirahat. Libur Minggu & tanggal merah keagamaan,
  /// atau (restoDays) masuk setiap hari dan libur lewat Off.
  List<Widget> _officeRows(Map<String, dynamic>? att, Map<String, dynamic> o) {
    final start = o['workStart'] as String?;
    final end = o['workEnd'] as String?;
    final workday = o['workday'] == true;
    final restoDays = o['restoDays'] == true;
    final hours = start != null && end != null ? '$start – $end' : 'Jam belum diatur HR';
    (String, String?, Color?) clockIn;
    if (att?['clockInTime'] != null) {
      final late = (att!['lateMinutes'] ?? 0) as int;
      clockIn = late > 0
          ? (_hhmm(att['clockInTime']), 'Terlambat $late menit (dicatat)', _amber)
          : (_hhmm(att['clockInTime']), 'Tepat waktu', _green);
    } else {
      clockIn = ('Belum absen', workday && start != null ? 'jam masuk $start' : null, null);
    }
    final clockOut = att?['clockOutTime'] != null
        ? (_hhmm(att!['clockOutTime']), null as String?)
        : ('Belum', workday && end != null ? 'jam pulang $end' : null);
    return [
      _row(Icons.event, 'Jadwal', workday ? hours : 'Libur', workday ? 'Kantor · ${restoDays ? 'setiap hari' : 'Senin–Sabtu'}' : (restoDays ? 'Off disetujui' : 'Minggu atau tanggal merah keagamaan')),
      _row(Icons.login, 'Masuk', clockIn.$1, clockIn.$2, color: clockIn.$3),
      _row(Icons.logout, 'Pulang', clockOut.$1, clockOut.$2),
    ];
  }

  List<Widget> _rows(Map<String, dynamic>? att, Map<String, dynamic> s) {
    final scheduled = s['scheduled'] as bool?;
    final start = s['workStart'] as String;
    final end = s['workEnd'] as String;
    final dayType = _dayTypeLabel[s['dayType']] ?? '';
    final breakLimit = s['breakLimitMins'] as int;
    final slot = s['breakSlot'] as Map<String, dynamic>?;
    final grace = (s['lateGraceMins'] ?? 0) as int;

    // Jadwal
    final (schedText, schedNote) = switch (scheduled) {
      true => ('$start – $end', dayType),
      false => ('Libur', 'tidak dijadwalkan masuk hari ini'),
      null => ('$start – $end', '$dayType · jadwal belum dibuat'),
    };

    // Masuk
    (String, String?, Color?) clockIn;
    if (att?['clockInTime'] != null) {
      final late = (att!['lateMinutes'] ?? 0) as int;
      clockIn = late > grace
          ? (_hhmm(att['clockInTime']), 'Terlambat $late menit', _red)
          : (_hhmm(att['clockInTime']), 'Tepat waktu', _green);
    } else {
      final overdue = now.difference(DateTime.parse(s['workStartAt']).toLocal()).inMinutes;
      clockIn = scheduled == true && overdue > 0
          ? ('Belum absen', 'jam masuk $start, sudah lewat $overdue menit', _amber)
          : ('Belum absen', scheduled == false ? null : 'jam masuk $start', null);
    }

    // Giliran istirahat yang dibagikan cabang
    final slotText = slot == null ? null : '${slot['start']} – ${slot['end']}';
    final slotNote = slot == null
        ? null
        : now.isBefore(DateTime.parse(slot['startAt']).toLocal())
            ? 'mulai ${DateTime.parse(slot['startAt']).toLocal().difference(now).inMinutes + 1} menit lagi'
            : now.isBefore(DateTime.parse(slot['endAt']).toLocal())
                ? 'giliran Anda sekarang'
                : 'giliran sudah lewat';

    // Istirahat
    final breaks = ((att?['breaks'] as List?) ?? const []).cast<Map<String, dynamic>>();
    var usedMins = 0;
    final breakLines = <(String, String?, Color?)>[];
    for (final b in breaks) {
      final from = DateTime.parse(b['startBreak']).toLocal();
      final outsideNote = b['outsideRoster'] == true ? 'di luar giliran' : null;
      if (b['endBreak'] == null) {
        final mins = now.difference(from).inMinutes;
        usedMins += mins;
        final left = breakLimit - usedMins;
        breakLines.add(
          left >= 0
              ? ('Mulai ${_hhmm(b['startBreak'])} · sedang istirahat', ['sisa $left menit', ?outsideNote].join(' · '), _amber)
              : ('Mulai ${_hhmm(b['startBreak'])} · sedang istirahat', ['lewat batas ${-left} menit', ?outsideNote].join(' · '), _red),
        );
      } else {
        final mins = (b['totalMinutes'] ?? DateTime.parse(b['endBreak']).difference(from).inMinutes) as int;
        usedMins += mins;
        final over = (b['overLimitMins'] ?? 0) as int;
        final notes = [if (b['isOverLimit'] == true) 'lewat batas $over menit', ?outsideNote];
        breakLines.add((
          '${_hhmm(b['startBreak'])} – ${_hhmm(b['endBreak'])} ($mins menit)',
          notes.isEmpty ? null : notes.join(' · '),
          notes.isEmpty ? null : (b['isOverLimit'] == true ? _red : _amber),
        ));
      }
    }

    // Pulang
    final clockOut = att?['clockOutTime'] != null
        ? (_hhmm(att!['clockOutTime']), null as String?)
        : ('Belum', scheduled == false ? null : 'jadwal pulang $end');

    return [
      _row(Icons.event, 'Jadwal', schedText, schedNote),
      _row(Icons.login, 'Masuk', clockIn.$1, clockIn.$2, color: clockIn.$3),
      if (slotText != null) _row(Icons.schedule, 'Giliran', slotText, 'istirahat ${slotNote!}', color: slotNote == 'giliran Anda sekarang' ? _green : null),
      _row(
        Icons.free_breakfast_outlined,
        'Istirahat',
        breakLines.isEmpty ? 'Belum istirahat' : breakLines.first.$1,
        breakLines.isEmpty ? 'jatah $breakLimit menit' : breakLines.first.$2 ?? 'jatah $breakLimit menit',
        color: breakLines.isEmpty ? null : breakLines.first.$3,
      ),
      for (final b in breakLines.skip(1)) _row(null, '', b.$1, b.$2, color: b.$3),
      _row(Icons.logout, 'Pulang', clockOut.$1, clockOut.$2),
    ];
  }

  Widget _row(IconData? icon, String label, String value, String? note, {Color? color}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(width: 22, child: icon == null ? null : Icon(icon, size: 18, color: Colors.white54)),
        const SizedBox(width: 8),
        SizedBox(
          width: 72,
          child: Text(label, style: const TextStyle(color: Colors.white60, fontSize: 13)),
        ),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                value,
                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 15),
              ),
              if (note != null)
                Text(
                  note,
                  style: TextStyle(color: color ?? Colors.white60, fontSize: 12, fontWeight: color != null ? FontWeight.w600 : null),
                ),
            ],
          ),
        ),
      ],
    ),
  );
}
