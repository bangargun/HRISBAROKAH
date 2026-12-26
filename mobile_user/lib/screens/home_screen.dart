import 'dart:async';
import 'package:flutter/material.dart';
import '../attendance_only.dart';
import 'face_camera_screen.dart';
import '../services/api_service.dart';
import 'kasbon_screen.dart';
import 'requests_screen.dart';
import 'payslip_screen.dart';
import 'training_screen.dart';
import 'daily_report_screen.dart';
import 'survey360_screen.dart';
import 'tasks_screen.dart';
import 'change_password_dialog.dart';
import 'attendance_pin_dialog.dart';
import 'login_screen.dart';
import 'profile_screen.dart';
import 'attendance_history_screen.dart';
import 'performance_screen.dart';
import 'discipline_screen.dart';
import 'company_rules_screen.dart';
import 'sop_screen.dart';
import 'inbox_screen.dart';
import 'prayer_log_screen.dart';
import 'prayer_screen.dart';
import 'knowledge_screen.dart';
import 'quran_screen.dart';
import '../widgets/ticker_bar.dart';
import '../widgets/today_card.dart';
import '../widgets/office_work_card.dart';
import '../widgets/photo_request_card.dart';
import '../widgets/contract_card.dart';
import 'training_bond_screen.dart';
import 'break_swap_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  bool _isLoading = true;
  Map<String, dynamic>? _attendanceData;
  DateTime _now = DateTime.now();
  Timer? _timer;
  String? _role;
  int _unread = 0;
  List<Map<String, dynamic>> _ticker = const [];

  @override
  void initState() {
    super.initState();
    _startClock();
    _loadTodayAttendance();
    ApiService.getCurrentUser().then((user) {
      if (mounted) setState(() => _role = user?['role'] as String?);
    });
    _askForMissingProfile();
    _loadInboxSummary();
    _loadContract();
    _loadBonds();
  }

  // Kontrak kerja yang menunggu dibaca atau ditandatangani (null: tidak ada)
  Map<String, dynamic>? _contract;

  Future<void> _loadContract() async {
    if (attendanceOnly) return;
    try {
      final c = await ApiService.getMyContract();
      if (mounted) setState(() => _contract = c['pending'] as Map<String, dynamic>?);
    } catch (_) {
      // Offline: beranda tetap jalan tanpa kartu kontrak
    }
  }

  // Surat training eksternal yang menunggu jawaban
  List<Map<String, dynamic>> _bonds = [];

  Future<void> _loadBonds() async {
    if (attendanceOnly) return;
    try {
      final rows = (await ApiService.getMyTrainingBonds()).cast<Map<String, dynamic>>();
      if (mounted) setState(() => _bonds = rows.where((b) => b['state'] == 'PENDING').toList());
    } catch (_) {
      // Offline: beranda tetap jalan tanpa kartu surat
    }
  }

  Future<void> _loadInboxSummary() async {
    if (attendanceOnly) return;
    try {
      final s = await ApiService.getInboxSummary();
      if (!mounted) return;
      setState(() {
        _unread = s['unread'] as int;
        _ticker = (s['ticker'] as List).cast<Map<String, dynamic>>();
      });
    } catch (_) {
      // Offline: beranda tetap jalan tanpa angka kotak masuk
    }
  }

  Future<void> _openInbox({String? openId}) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => InboxScreen(openId: openId)));
    _loadInboxSummary();
  }

  // Permintaan foto profil baru dari HR (null: tidak ada)
  Map<String, dynamic>? _photoRequest;

  /// Data diri belum lengkap (tanggal lahir, jenis kelamin, alamat): minta dilengkapi dulu.
  Future<void> _askForMissingProfile() async {
    if (attendanceOnly) return;
    try {
      final profile = await ApiService.getMyProfile();
      if (!mounted) return;
      setState(() => _photoRequest = profile['photoRequest'] as Map<String, dynamic>?);
      if (profile['needsCompletion'] != true) return;
      await Navigator.push(context, MaterialPageRoute(fullscreenDialog: true, builder: (_) => const ProfileScreen(firstTime: true)));
    } catch (_) {
      // Akun tanpa data karyawan atau sedang offline: tidak menghalangi beranda
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _startClock() {
    _updateTime();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) => _updateTime());
  }

  void _updateTime() {
    final now = DateTime.now();
    setState(() {
      _now = now;
    });
  }

  Future<void> _loadTodayAttendance() async {
    setState(() => _isLoading = true);
    try {
      final data = await ApiService.getTodayAttendance();
      setState(() {
        _attendanceData = data;
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString().replaceAll('Exception: ', ''))));
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  bool _officeBusy = false;

  void _snack(String text, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(text), backgroundColor: error ? Colors.red : Colors.green),
    );
  }

  Future<void> _officeClock(bool clockIn) async {
    setState(() => _officeBusy = true);
    try {
      final photo = await FaceCameraScreen.capture(context, title: clockIn ? 'Selfie absen masuk' : 'Selfie absen pulang');
      if (photo == null) return;
      await ApiService.officeClock(clockIn: clockIn, photoBase64: photo);
      _snack(clockIn ? 'Absen masuk tercatat' : 'Absen pulang tercatat. Terima kasih!');
      await _loadTodayAttendance();
    } catch (e) {
      _snack(e.toString().replaceAll('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _officeBusy = false);
    }
  }

  Widget _officeActions() {
    final att = _attendanceData?['attendance'] as Map<String, dynamic>?;
    final hasIn = att?['clockInTime'] != null;
    final hasOut = att?['clockOutTime'] != null;
    final style = ElevatedButton.styleFrom(
      foregroundColor: Colors.white,
      padding: const EdgeInsets.symmetric(vertical: 14),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: ElevatedButton.icon(
                icon: const Icon(Icons.login),
                label: const Text('Absen masuk'),
                style: style.copyWith(backgroundColor: const WidgetStatePropertyAll(Colors.teal)),
                onPressed: hasIn || _officeBusy ? null : () => _officeClock(true),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: ElevatedButton.icon(
                icon: const Icon(Icons.logout),
                label: const Text('Absen pulang'),
                style: style.copyWith(backgroundColor: const WidgetStatePropertyAll(Colors.deepOrange)),
                onPressed: !hasIn || hasOut || _officeBusy ? null : () => _officeClock(false),
              ),
            ),
          ],
        ),
        const SizedBox(height: 6),
        Text(
          _officeBusy ? 'Memproses…' : 'Absen dengan selfie, lokasi tidak dicek.',
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 12, color: Colors.black54),
        ),
      ],
    );
  }

  Future<void> _phoneClock(String type, String title, String done) async {
    setState(() => _officeBusy = true);
    try {
      final photo = await FaceCameraScreen.capture(context, title: title);
      if (photo == null) return;
      await ApiService.phoneAttendance(type: type, photoBase64: photo);
      _snack(done);
      await _loadTodayAttendance();
    } catch (e) {
      _snack(e.toString().replaceAll('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _officeBusy = false);
    }
  }

  /// Kru resto di cabang yang membuka absen HP: tombol yang sama dengan tablet.
  Widget _crewPhoneActions() {
    final att = _attendanceData?['attendance'] as Map<String, dynamic>?;
    final open = att?['clockInTime'] != null && att?['clockOutTime'] == null;
    final onBreak = _attendanceData?['isOnBreak'] == true;
    final style = ElevatedButton.styleFrom(
      foregroundColor: Colors.white,
      padding: const EdgeInsets.symmetric(vertical: 14),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    );
    Widget btn(IconData icon, String label, Color color, VoidCallback? onTap) => Expanded(
          child: ElevatedButton.icon(
            icon: Icon(icon),
            label: Text(label),
            style: style.copyWith(backgroundColor: WidgetStatePropertyAll(color)),
            onPressed: _officeBusy ? null : onTap,
          ),
        );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(children: [
          btn(Icons.login, 'Masuk', Colors.teal,
              att?['clockInTime'] == null ? () => _phoneClock('CLOCK_IN', 'Selfie absen masuk', 'Absen masuk tercatat') : null),
          const SizedBox(width: 12),
          btn(Icons.logout, 'Pulang', Colors.deepOrange,
              open ? () => _phoneClock('CLOCK_OUT', 'Selfie absen pulang', 'Absen pulang tercatat. Terima kasih!') : null),
        ]),
        const SizedBox(height: 8),
        Row(children: [
          btn(Icons.free_breakfast_outlined, 'Istirahat', Colors.indigo,
              open && !onBreak ? () => _phoneClock('BREAK_START', 'Selfie mulai istirahat', 'Istirahat dimulai') : null),
          const SizedBox(width: 12),
          btn(Icons.work_outline, 'Selesai istirahat', Colors.blueGrey,
              open && onBreak ? () => _phoneClock('BREAK_END', 'Selfie selesai istirahat', 'Istirahat selesai') : null),
        ]),
        const SizedBox(height: 6),
        Text(
          _officeBusy ? 'Memproses…' : 'Absen lewat HP dengan selfie, atau lewat tablet cabang. Sedang membantu cabang lain? Langsung absen di tablet cabang itu.',
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 12, color: Colors.black54),
        ),
      ],
    );
  }

  Widget _tabletNotice(String outletName) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.blue.shade50,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.blue.shade200),
      ),
      child: Row(
        children: [
          Icon(Icons.tablet_mac, color: Colors.blue.shade800),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              'Absen di tablet cabang $outletName. Sedang membantu cabang lain? Langsung absen di tablet cabang itu.',
              style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Colors.blue.shade900),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final outlet = _attendanceData?['outlet'];
    final outletName = (_attendanceData?['workingOutletName'] ?? outlet?['name'] ?? '').toString();

    return Scaffold(
      backgroundColor: const Color(0xFFF1F5F9),
      appBar: AppBar(
        title: const Text('Barokah Grup', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
        backgroundColor: const Color(0xFF0F172A),
        foregroundColor: Colors.white,
        actions: [
          if (!attendanceOnly) IconButton(
            tooltip: _unread > 0 ? 'Kotak masuk, $_unread belum dibaca' : 'Kotak masuk',
            onPressed: _openInbox,
            icon: Badge(isLabelVisible: _unread > 0, label: Text(_unread > 99 ? '99+' : '$_unread'), child: const Icon(Icons.mail_outline)),
          ),
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () {
              _loadTodayAttendance();
              _loadInboxSummary();
            },
          ),
          IconButton(
            icon: const Icon(Icons.key),
            tooltip: 'Ganti password',
            onPressed: () => showDialog(context: context, builder: (_) => const ChangePasswordDialog()),
          ),
          IconButton(
            icon: const Icon(Icons.pin_outlined),
            tooltip: 'PIN absen tablet',
            onPressed: () => showDialog(context: context, builder: (_) => const AttendancePinDialog()),
          ),
          IconButton(
            icon: const Icon(Icons.logout),
            onPressed: () async {
              final nav = Navigator.of(context);
              await ApiService.clearSession();
              if (mounted) {
                nav.pushReplacement(MaterialPageRoute(builder: (_) => const LoginScreen()));
              }
            },
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (_ticker.isNotEmpty)
                  TickerBar(
                    items: _ticker,
                    onTap: (id) => _openInbox(openId: id),
                  ),
                Expanded(
                  child: RefreshIndicator(
                    onRefresh: () async {
                      await Future.wait([_loadTodayAttendance(), _loadInboxSummary(), _loadContract(), _loadBonds()]);
                    },
                    child: SingleChildScrollView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(16.0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if (_contract != null) ...[
                            ContractCard(contract: _contract!, onClosed: _loadContract),
                            const SizedBox(height: 12),
                          ],
                          for (final b in _bonds) ...[
                            TrainingBondCard(bond: b, onClosed: _loadBonds),
                            const SizedBox(height: 12),
                          ],
                          if (_photoRequest != null) ...[
                            PhotoRequestCard(
                              note: _photoRequest!['note'] as String?,
                              onSent: () => setState(() => _photoRequest = null),
                            ),
                            const SizedBox(height: 12),
                          ],
                          // Outlet & Lokasi Info Card
                          Card(
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                            elevation: 1,
                            child: Padding(
                              padding: const EdgeInsets.all(16.0),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      const Icon(Icons.storefront_rounded, color: Colors.blueAccent),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: Text(
                                          outlet != null ? outlet['name'] : 'Outlet Tidak Ditentukan',
                                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                                        ),
                                      ),
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                        decoration: BoxDecoration(
                                          color: Colors.purple.shade50,
                                          borderRadius: BorderRadius.circular(8),
                                          border: Border.all(color: Colors.purple.shade200),
                                        ),
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Icon(Icons.face_retouching_natural_rounded, size: 13, color: Colors.purple.shade800),
                                            const SizedBox(width: 4),
                                            Text(
                                              'Verifikasi Wajah AI',
                                              style: TextStyle(fontSize: 11, color: Colors.purple.shade800, fontWeight: FontWeight.bold),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    outlet != null ? outlet['address'] : '-',
                                    style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),

                          TodayCard(data: _attendanceData, now: _now),
                          if (!attendanceOnly) Align(
                            alignment: Alignment.centerRight,
                            child: TextButton.icon(
                              icon: const Icon(Icons.swap_horiz, size: 18),
                              label: const Text('Tukar giliran istirahat'),
                              onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const BreakSwapScreen())),
                            ),
                          ),
                          const SizedBox(height: 8),

                          if (_attendanceData?['office']?['isOffice'] == true) ...[
                            _officeActions(),
                            OfficeWorkCard(now: _now),
                          ] else if (_attendanceData?['phoneAttendance'] == true)
                            _crewPhoneActions()
                          else
                            _tabletNotice(outletName),
                          const SizedBox(height: 12),
                          if (!attendanceOnly) const PrayerCard(),
                          const SizedBox(height: 20),

                          // Quick Action Menu F&B
                          Text(attendanceOnly ? 'Absensi' : 'Layanan Karyawan & SDM', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                          const SizedBox(height: 12),
                          GridView.count(
                            crossAxisCount: 3,
                            shrinkWrap: true,
                            physics: const NeverScrollableScrollPhysics(),
                            mainAxisSpacing: 12,
                            crossAxisSpacing: 12,
                            children: [
                              if (!attendanceOnly) ...[
                              _quickMenuCard(
                                icon: Icons.photo_camera_rounded,
                                title: 'Tugas saya',
                                color: Colors.deepOrange,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const TasksScreen())),
                              ),
                              _quickMenuCard(
                                icon: Icons.payments_rounded,
                                title: 'Kasbon',
                                color: Colors.green,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const KasbonScreen())),
                              ),
                              _quickMenuCard(
                                icon: Icons.event_note_rounded,
                                title: 'Cuti & Izin',
                                color: Colors.blue,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => RequestsScreen(canOff: _attendanceData?['office']?['isOffice'] != true || _attendanceData?['office']?['restoDays'] == true))),
                              ),
                              _quickMenuCard(
                                icon: Icons.receipt_long_rounded,
                                title: 'Slip Gaji',
                                color: Colors.indigo,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PayslipScreen())),
                              ),
                              _quickMenuCard(
                                icon: Icons.school_rounded,
                                title: 'Pelatihan',
                                color: Colors.teal,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const TrainingScreen())),
                              ),
                              ],
                              _quickMenuCard(
                                icon: Icons.event_available_rounded,
                                title: 'Kehadiran',
                                color: Colors.purple,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AttendanceHistoryScreen())),
                              ),
                              if (!attendanceOnly) ...[
                              _quickMenuCard(
                                icon: Icons.emoji_events_rounded,
                                title: 'Kinerja',
                                color: Colors.amber.shade800,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PerformanceScreen())),
                              ),
                              _quickMenuCard(
                                icon: Icons.gavel_rounded,
                                title: 'Kedisiplinan',
                                color: Colors.red,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const DisciplineScreen())),
                              ),
                              _quickMenuCard(
                                icon: Icons.lightbulb_rounded,
                                title: 'Knowledge',
                                color: Colors.orange,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const KnowledgeScreen())),
                              ),
                              _quickMenuCard(
                                icon: Icons.auto_stories_rounded,
                                title: "Al-Qur'an",
                                color: Colors.green.shade800,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const QuranScreen())),
                              ),
                              _quickMenuCard(
                                icon: Icons.mosque_rounded,
                                title: 'Shalat',
                                color: Colors.teal.shade700,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PrayerLogScreen())),
                              ),
                              _quickMenuCard(
                                icon: Icons.menu_book_rounded,
                                title: 'SOP',
                                color: Colors.brown,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SopScreen())),
                              ),
                              _quickMenuCard(
                                icon: Icons.policy_rounded,
                                title: 'Peraturan',
                                color: Colors.deepOrange.shade800,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const CompanyRulesScreen())),
                              ),
                              _quickMenuCard(
                                icon: Icons.badge_rounded,
                                title: 'Data Diri',
                                color: Colors.blueGrey,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ProfileScreen())),
                              ),
                              _quickMenuCard(
                                icon: Icons.groups_rounded,
                                title: 'Survei 360°',
                                color: Colors.pink,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const Survey360Screen())),
                              ),
                              if (_role == 'STORE_MANAGER')
                                _quickMenuCard(
                                  icon: Icons.fact_check_rounded,
                                  title: 'Laporan Harian',
                                  color: Colors.orange,
                                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const DailyReportScreen())),
                                ),
                              ],
                            ],
                          ),
                          if (attendanceOnly)
                            const Padding(
                              padding: EdgeInsets.only(top: 12),
                              child: Text('Menu lain sedang ditutup sementara.', style: TextStyle(color: Colors.black54)),
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
    );
  }

  Widget _quickMenuCard({required IconData icon, required String title, required Color color, required VoidCallback onTap}) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: Colors.grey.shade200),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: color.withValues(alpha: 0.12), shape: BoxShape.circle),
              child: Icon(icon, color: color, size: 26),
            ),
            const SizedBox(height: 8),
            Text(
              title,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}
