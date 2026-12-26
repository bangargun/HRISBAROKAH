import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// Masuk dengan password awal: server meminta password baru dulu.
class PasswordChangeRequired implements Exception {}

class ApiService {
  // Alamat backend: --dart-define=API_URL=http://192.168.x.x:3000/api/v1 untuk HP fisik.
  // Tanpa itu: emulator Android memakai 10.0.2.2 (= komputer ini), lainnya localhost.
  static const String _configuredUrl = String.fromEnvironment('API_URL');
  static String get baseUrl {
    if (_configuredUrl.isNotEmpty) return _configuredUrl;
    final isAndroid = !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
    return isAndroid ? 'http://10.0.2.2:3000/api/v1' : 'http://localhost:3000/api/v1';
  }

  static Future<String?> getToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString('access_token');
  }

  static Future<void> saveToken(String token) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('access_token', token);
  }

  static Future<void> clearSession() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('access_token');
    await prefs.remove('user_data');
  }

  static String get backendOrigin => baseUrl.replaceFirst(RegExp(r'/api/v1/?$'), '');

  static Future<Map<String, String>> _headers() async {
    final token = await getToken();
    return {
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
  }

  // Auth: Login
  static Future<Map<String, dynamic>> login(String username, String password, {String? newPassword}) async {
    final url = Uri.parse('$baseUrl/auth/login');
    final response = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'username': username,
        'password': password,
        'newPassword': ?newPassword,
      }),
    );

    final data = jsonDecode(response.body);
    if (response.statusCode == 200 || response.statusCode == 201) {
      await saveToken(data['accessToken']);
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('user_data', jsonEncode(data['user']));
      return data;
    } else {
      if (data['mustChangePassword'] == true) throw PasswordChangeRequired();
      throw Exception(_errorMessage(data, 'Gagal masuk'));
    }
  }

  // Attendance: Status Hari Ini
  static Future<Map<String, dynamic>> getTodayAttendance() async {
    final url = Uri.parse('$baseUrl/attendance/today');
    final response = await http.get(url, headers: await _headers());
    if (response.statusCode == 200) {
      return jsonDecode(response.body);
    } else {
      throw Exception('Gagal memuat status absensi hari ini');
    }
  }

  // Absen staf kantor lewat HP: wajib di dalam radius kantor dan selfie cocok dengan wajah terdaftar
  static Future<Map<String, dynamic>> officeClock({
    required bool clockIn,
    required String photoBase64,
  }) async =>
      (await _postBody(
        clockIn ? '/attendance/clock-in' : '/attendance/clock-out',
        {'photoBase64': photoBase64},
        clockIn ? 'Gagal absen masuk' : 'Gagal absen pulang',
      )) as Map<String, dynamic>;

  // Absen kru resto lewat HP (cabang menyalakan absen HP): type CLOCK_IN / BREAK_START / BREAK_END / CLOCK_OUT
  static Future<Map<String, dynamic>> phoneAttendance({
    required String type,
    required String photoBase64,
  }) async =>
      (await _postBody('/attendance/phone', {'type': type, 'photoBase64': photoBase64}, 'Gagal mengirim absen'))
          as Map<String, dynamic>;

  // Requests: Ajukan Kasbon
  static Future<Map<String, dynamic>> submitKasbon({
    required double amount,
    required String neededDate,
    required String reason,
  }) async {
    final response = await http.post(
      Uri.parse('$baseUrl/requests/kasbon'),
      headers: await _headers(),
      body: jsonEncode({'amount': amount, 'neededDate': neededDate, 'reason': reason}),
    );
    final data = jsonDecode(response.body);
    if (response.statusCode == 200 || response.statusCode == 201) return data;
    throw Exception(_errorMessage(data, 'Gagal mengajukan kasbon'));
  }

  /// GET JSON milik kru yang login; galat server jadi Exception berpesan.
  static Future<dynamic> _getJson(String path, String fallback) async {
    final response = await http.get(Uri.parse('$baseUrl$path'), headers: await _headers());
    final data = jsonDecode(response.body);
    if (response.statusCode == 200) return data;
    throw Exception(_errorMessage(data, fallback));
  }

  static Future<dynamic> _postJson(String path, String fallback) async {
    final response = await http.post(Uri.parse('$baseUrl$path'), headers: await _headers());
    final data = jsonDecode(response.body);
    if (response.statusCode == 200 || response.statusCode == 201) return data;
    throw Exception(_errorMessage(data, fallback));
  }

  static Future<dynamic> _postBody(String path, Map<String, dynamic> body, String fallback) async {
    final response = await http.post(Uri.parse('$baseUrl$path'), headers: await _headers(), body: jsonEncode(body));
    final data = jsonDecode(response.body);
    if (response.statusCode == 200 || response.statusCode == 201) return data;
    throw Exception(_errorMessage(data, fallback));
  }

  // Tukar giliran istirahat: { days: [{date, mySlot, colleagues}], incoming, outgoing }
  static Future<Map<String, dynamic>> getBreakSwaps() async =>
      (await _getJson('/break-swaps', 'Gagal memuat giliran istirahat')) as Map<String, dynamic>;
  static Future<Map<String, dynamic>> requestBreakSwap(String date, String targetEmployeeId) async =>
      (await _postBody('/break-swaps', {'date': date, 'targetEmployeeId': targetEmployeeId}, 'Gagal mengirim ajakan')) as Map<String, dynamic>;
  static Future<Map<String, dynamic>> respondBreakSwap(String id, bool accept) async =>
      (await _postBody('/break-swaps/$id/respond', {'accept': accept}, 'Gagal menjawab ajakan')) as Map<String, dynamic>;
  static Future<Map<String, dynamic>> cancelBreakSwap(String id) async =>
      (await _postJson('/break-swaps/$id/cancel', 'Gagal membatalkan ajakan')) as Map<String, dynamic>;

  // Batas kasbon: { basicSalary, percent, maxAmount, window: { open, close }, eligibleFrom } (tanggal YYYY-MM-DD)
  static Future<Map<String, dynamic>> getKasbonLimit() async =>
      (await _getJson('/requests/kasbon/limit', 'Gagal memuat batas kasbon')) as Map<String, dynamic>;

  // Absen per bulan (dari tablet cabang)
  static Future<List<dynamic>> getAttendanceHistory(int year, int month) async =>
      (await _getJson('/attendance/history?year=$year&month=$month', 'Gagal memuat riwayat kehadiran')) as List<dynamic>;

  // Gaji & KPI bulan berjalan, plus peringkat KPI cabang
  static Future<Map<String, dynamic>> getMyCurrentPayroll() async =>
      (await _getJson('/payroll/my/current', 'Gagal menghitung gaji bulan ini')) as Map<String, dynamic>;

  // Surat teguran / SP milik sendiri
  static Future<List<dynamic>> getMySanctions() async =>
      (await _getJson('/sanctions/my', 'Gagal memuat data kedisiplinan')) as List<dynamic>;

  // SOP aktif + tanda sudah dibaca
  static Future<List<dynamic>> getMySops() async => (await _getJson('/sop/my', 'Gagal memuat SOP')) as List<dynamic>;
  static Future<String> getSopFileUrl(String id) async =>
      '$baseUrl${(await _postJson('/sop/$id/link', 'Gagal membuka SOP'))['path']}';
  static Future<void> markSopRead(String id) async => _postJson('/sop/$id/read', 'Gagal menyimpan tanda baca');

  // Peraturan perusahaan cabang yang sudah terbit: { outletName, effectiveDate, chapters } (chapters kosong = belum terbit)
  static Future<Map<String, dynamic>> getCompanyRules() async =>
      (await _getJson('/me/company-rules', 'Gagal memuat peraturan perusahaan')) as Map<String, dynamic>;

  // Kontrak kerja: { pending, signed }. Setiap jawaban mengembalikan keadaan terbaru.
  static Future<Map<String, dynamic>> getMyContract() async =>
      (await _getJson('/me/contract', 'Gagal memuat kontrak')) as Map<String, dynamic>;
  static Future<Map<String, dynamic>> answerContract(String id, String hash, {String? reason}) async =>
      (await _postBody('/me/contract/$id/answer', {'hash': hash, 'agreed': reason == null, 'reason': ?reason}, 'Gagal menyimpan jawaban'))
          as Map<String, dynamic>;
  static Future<Map<String, dynamic>> signContract(String id,
          {required String code, required String selfieBase64, required String signatureBase64}) async =>
      (await _postBody('/me/contract/$id/sign', {'code': code, 'selfieBase64': selfieBase64, 'signatureBase64': signatureBase64}, 'Gagal mengirim tanda tangan'))
          as Map<String, dynamic>;
  static Future<String> getContractFileUrl(String fileId) async =>
      '$baseUrl${(await _postJson('/me/contract/files/$fileId/link', 'Gagal membuka kontrak'))['path']}';

  // Surat training eksternal: yang menunggu jawaban (PENDING) dan yang sudah disetujui
  static Future<List<dynamic>> getMyTrainingBonds() async => (await _getJson('/training/my/bonds', 'Gagal memuat surat training')) as List<dynamic>;
  static Future<void> signTrainingBond(String id, String signatureBase64) async =>
      _postBody('/training/my/bonds/$id/sign', {'signatureBase64': signatureBase64}, 'Gagal mengirim tanda tangan');
  static Future<void> declineTrainingBond(String id, String reason) async =>
      _postBody('/training/my/bonds/$id/decline', {'reason': reason}, 'Gagal mengirim alasan');

  // Kotak masuk: pesan dan pengumuman; ringkasan = { unread, ticker: [{id, title}] }
  static Future<List<dynamic>> getInbox() async => (await _getJson('/inbox/my', 'Gagal memuat kotak masuk')) as List<dynamic>;
  static Future<Map<String, dynamic>> getInboxSummary() async =>
      (await _getJson('/inbox/my/summary', 'Gagal memuat kotak masuk')) as Map<String, dynamic>;
  static Future<void> markInboxRead(String id) async => _postJson('/inbox/$id/read', 'Gagal menandai dibaca');

  // Jadwal sholat cabang (hari ini dan besok)
  static Future<Map<String, dynamic>> getPrayerTimes() async =>
      (await _getJson('/prayer-times/my', 'Gagal memuat jadwal sholat')) as Map<String, dynamic>;

  // Knowledge
  static Future<List<dynamic>> getKnowledge() async => (await _getJson('/knowledge/my', 'Gagal memuat Knowledge')) as List<dynamic>;
  static Future<Map<String, dynamic>> getKnowledgeArticle(String id) async =>
      (await _getJson('/knowledge/my/$id', 'Gagal memuat artikel')) as Map<String, dynamic>;

  // Al-Qur'an (teks + terjemahan)
  static Future<List<dynamic>> getSurahs() async => (await _getJson('/quran', 'Gagal memuat daftar surah')) as List<dynamic>;
  static Future<Map<String, dynamic>> getSurah(int number) async =>
      (await _getJson('/quran/$number', 'Gagal memuat surah')) as Map<String, dynamic>;

  // Tugas berfoto milik sendiri
  static Future<Map<String, dynamic>> getMyTasks() async => (await _getJson('/my-tasks', 'Gagal memuat tugas')) as Map<String, dynamic>;
  static Future<void> submitTask(String id, Map<String, dynamic> body) async => _postBody('/my-tasks/$id/submit', body, 'Gagal mengirim tugas');

  // Target Al-Qur'an dan catatan shalat sendiri
  static Future<Map<String, dynamic>> getMyWorship() async => (await _getJson('/my-worship', 'Gagal memuat catatan ibadah')) as Map<String, dynamic>;
  static Future<Map<String, dynamic>> getMushafPage(int page) async =>
      (await _getJson('/my-worship/pages/$page', 'Gagal memuat halaman')) as Map<String, dynamic>;
  static Future<Map<String, dynamic>> finishMushafPage(int page) async =>
      (await _postJson('/my-worship/pages/$page/finish', 'Gagal menyimpan bacaan')) as Map<String, dynamic>;
  static Future<void> sendJuzRecording(String id, String audioBase64) async =>
      _postBody('/my-worship/juz/$id/recording', {'audioBase64': audioBase64}, 'Gagal mengirim rekaman');
  /// Staf Kantor menekan tombol Shalat di HP; tekan lagi saat kembali.
  static Future<Map<String, dynamic>> tapPrayer() async => (await _postJson('/my-worship/prayer', 'Gagal mencatat shalat')) as Map<String, dynamic>;

  // KPI admin Kantor: kunjungan resto dan laporan yang ditunggu
  static Future<Map<String, dynamic>> getMyOfficeKpi() async => (await _getJson('/my-office-kpi', 'Gagal memuat kunjungan')) as Map<String, dynamic>;
  static Future<void> officeVisit({required bool start, required String outletId, required double latitude, required double longitude, required String photoBase64}) async => _postBody(
      '/my-office-kpi/visit/${start ? 'start' : 'end'}', {'outletId': outletId, 'latitude': latitude, 'longitude': longitude, 'photoBase64': photoBase64}, 'Gagal menyimpan kunjungan');
  static Future<void> setWorshipExcuse(bool on) async => _postBody('/my-worship/excuse', {'on': on}, 'Gagal menyimpan');

  // Requests: Ajukan Cuti/Sakit
  static Future<Map<String, dynamic>> submitGeneralRequest({
    required String type,
    String? startDate,
    String? endDate,
    required String reason,
    String? attachmentUrl,
    String? sickType,
  }) async {
    final url = Uri.parse('$baseUrl/requests/general');
    final response = await http.post(
      url,
      headers: await _headers(),
      body: jsonEncode({
        'type': type,
        'startDate': startDate,
        'endDate': endDate,
        'reason': reason,
        'attachmentUrl': attachmentUrl,
        'sickType': ?sickType,
      }),
    );
    final data = jsonDecode(response.body);
    if (response.statusCode == 200 || response.statusCode == 201) {
      return data;
    } else {
      throw Exception(data['message'] ?? 'Gagal mengirim pengajuan');
    }
  }

  // Requests: Riwayat Pengajuan Saya
  static Future<List<dynamic>> getMyRequests() async {
    final url = Uri.parse('$baseUrl/requests/my');
    final response = await http.get(url, headers: await _headers());
    if (response.statusCode == 200) {
      return jsonDecode(response.body);
    } else {
      throw Exception('Gagal memuat riwayat pengajuan');
    }
  }

  // Slip gaji saya (hanya periode yang sudah difinalkan HR)
  /// Tautan PDF slip final (bertanda tangan, berlaku 10 menit).
  static Future<String> getPayslipPdfUrl(String id) async =>
      '$baseUrl${(await _postJson('/payroll/my/$id/slip-link', 'Gagal membuka slip PDF'))['path']}';

  static Future<List<dynamic>> getMyPayslips() async {
    final url = Uri.parse('$baseUrl/payroll/my');
    final response = await http.get(url, headers: await _headers());
    final data = jsonDecode(response.body);
    if (response.statusCode == 200) return data as List<dynamic>;
    throw Exception(_errorMessage(data, 'Gagal memuat slip gaji'));
  }

  // Pelatihan (milik kru sendiri): modul, kuis mingguan, jadwal sesi
  static Future<List<dynamic>> getTrainingList(String kind) async {
    final response = await http.get(Uri.parse('$baseUrl/training/my/$kind'), headers: await _headers());
    final data = jsonDecode(response.body);
    if (response.statusCode == 200) return data as List<dynamic>;
    throw Exception(_errorMessage(data, 'Gagal memuat pelatihan'));
  }

  static Future<Map<String, dynamic>> getTrainingItem(String kind, String id) async {
    final response = await http.get(Uri.parse('$baseUrl/training/my/$kind/$id'), headers: await _headers());
    final data = jsonDecode(response.body);
    if (response.statusCode == 200) return data as Map<String, dynamic>;
    throw Exception(_errorMessage(data, 'Gagal memuat pelatihan'));
  }

  static Future<Map<String, dynamic>> submitTrainingAnswers(String kind, String id, List<int> answers) async {
    final response = await http.post(
      Uri.parse('$baseUrl/training/my/$kind/$id/attempts'),
      headers: await _headers(),
      body: jsonEncode({'answers': answers}),
    );
    final data = jsonDecode(response.body);
    if (response.statusCode == 200 || response.statusCode == 201) return data as Map<String, dynamic>;
    throw Exception(_errorMessage(data, 'Jawaban gagal dikirim'));
  }

  // Laporan harian cabang: daftar item checklist
  static Future<Map<String, dynamic>> getDailyChecklist() async {
    final response = await http.get(Uri.parse('$baseUrl/daily-reports/checklist'), headers: await _headers());
    final data = jsonDecode(response.body);
    if (response.statusCode == 200) return data;
    throw Exception(_errorMessage(data, 'Gagal memuat daftar laporan'));
  }

  // Laporan harian cabang untuk satu tanggal (kepala cabang: cabangnya sendiri)
  static Future<Map<String, dynamic>> getDailyReport(String date) async {
    final url = Uri.parse('$baseUrl/daily-reports').replace(queryParameters: {'date': date});
    final response = await http.get(url, headers: await _headers());
    final data = jsonDecode(response.body);
    if (response.statusCode == 200) return data;
    throw Exception(_errorMessage(data, 'Gagal memuat laporan harian'));
  }

  // Kirim / ganti foto satu item laporan harian
  static Future<void> submitDailyReportPhoto(String date, String itemKey, String photoBase64, String? notes) async {
    final response = await http.put(
      Uri.parse('$baseUrl/daily-reports/$date/$itemKey'),
      headers: await _headers(),
      body: jsonEncode({'photoBase64': photoBase64, 'notes': ?notes}),
    );
    if (response.statusCode != 200) {
      throw Exception(_errorMessage(jsonDecode(response.body), 'Gagal mengirim foto'));
    }
  }

  // Survei 360°: pertanyaan, jendela & rekan yang bisa dinilai, kirim penilaian
  static Future<List<dynamic>> getSurveyQuestions() async {
    final response = await http.get(Uri.parse('$baseUrl/survey360/questions'), headers: await _headers());
    final data = jsonDecode(response.body);
    if (response.statusCode == 200) return data as List<dynamic>;
    throw Exception(_errorMessage(data, 'Gagal memuat pertanyaan survei'));
  }

  static Future<Map<String, dynamic>> getMySurvey() async {
    final response = await http.get(Uri.parse('$baseUrl/survey360/mine'), headers: await _headers());
    final data = jsonDecode(response.body);
    if (response.statusCode == 200) return data;
    throw Exception(_errorMessage(data, 'Gagal memuat survei'));
  }

  static Future<void> submitSurvey(String targetId, List<int> answers, String? comment) async {
    final response = await http.post(
      Uri.parse('$baseUrl/survey360'),
      headers: await _headers(),
      body: jsonEncode({'targetId': targetId, 'answers': answers, 'comment': ?comment}),
    );
    if (response.statusCode != 200 && response.statusCode != 201) {
      throw Exception(_errorMessage(jsonDecode(response.body), 'Gagal mengirim penilaian'));
    }
  }

  // Ganti password sendiri; token baru disimpan agar tetap masuk di HP ini
  static Future<void> changePassword(String oldPassword, String newPassword) async {
    final response = await http.post(
      Uri.parse('$baseUrl/auth/change-password'),
      headers: await _headers(),
      body: jsonEncode({'oldPassword': oldPassword, 'newPassword': newPassword}),
    );
    final data = jsonDecode(response.body);
    if (response.statusCode != 200 && response.statusCode != 201) {
      throw Exception(_errorMessage(data, 'Gagal mengganti password'));
    }
    await saveToken(data['accessToken'] as String);
  }

  // PIN absen tablet (6 digit); wajib konfirmasi password akun
  static Future<void> setAttendancePin(String pin, String password) async {
    final response = await http.put(
      Uri.parse('$baseUrl/me/attendance-pin'),
      headers: await _headers(),
      body: jsonEncode({'pin': pin, 'password': password}),
    );
    if (response.statusCode != 200 && response.statusCode != 201) {
      throw Exception(_errorMessage(jsonDecode(response.body), 'Gagal menyimpan PIN absen'));
    }
  }

  // Data diri sendiri: data pribadi langsung tersimpan, rekening baru menunggu HR
  static Future<Map<String, dynamic>> _profileCall(String method, String path, [Map<String, dynamic>? body]) async {
    final url = Uri.parse('$baseUrl/me/profile$path');
    final headers = await _headers();
    final encoded = body == null ? null : jsonEncode(body);
    final response = switch (method) {
      'PUT' => await http.put(url, headers: headers, body: encoded),
      'POST' => await http.post(url, headers: headers, body: encoded),
      'DELETE' => await http.delete(url, headers: headers),
      _ => await http.get(url, headers: headers),
    };
    final data = jsonDecode(response.body);
    if (response.statusCode == 200 || response.statusCode == 201) return data as Map<String, dynamic>;
    throw Exception(_errorMessage(data, method == 'GET' ? 'Gagal memuat data diri' : 'Gagal menyimpan'));
  }

  static Future<Map<String, dynamic>> getMyProfile() => _profileCall('GET', '');
  static Future<Map<String, dynamic>> updateMyProfile(Map<String, dynamic> body) => _profileCall('PUT', '', body);
  static Future<Map<String, dynamic>> requestBankChange(Map<String, dynamic> body) =>
      _profileCall('POST', '/bank-change', body);
  static Future<Map<String, dynamic>> cancelBankChange() => _profileCall('DELETE', '/bank-change');
  // Foto profil baru, setelah HR memintanya
  static Future<void> submitMyPhoto(String photoBase64) => _profileCall('POST', '/photo', {'photoBase64': photoBase64});

  // Notifikasi Telegram akun sendiri
  static Future<Map<String, dynamic>> _telegramCall(String method, [String path = '']) async {
    final url = Uri.parse('$baseUrl/me/telegram$path');
    final headers = await _headers();
    final response = switch (method) {
      'POST' => await http.post(url, headers: headers),
      'DELETE' => await http.delete(url, headers: headers),
      _ => await http.get(url, headers: headers),
    };
    final data = jsonDecode(response.body);
    if (response.statusCode == 200 || response.statusCode == 201) return data as Map<String, dynamic>;
    throw Exception(_errorMessage(data, 'Gagal menghubungi server'));
  }

  static Future<Map<String, dynamic>> getTelegramStatus() => _telegramCall('GET');
  static Future<String?> createTelegramLink() async => (await _telegramCall('POST', '/link'))['url'] as String?;
  static Future<Map<String, dynamic>> unlinkTelegram() => _telegramCall('DELETE');

  // Data user yang login (disimpan saat login)
  static Future<Map<String, dynamic>?> getCurrentUser() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('user_data');
    return raw == null ? null : jsonDecode(raw) as Map<String, dynamic>;
  }

  // Pesan error dari backend bisa berupa teks atau daftar (validasi)
  static String _errorMessage(dynamic data, String fallback) {
    final message = data is Map ? data['message'] : null;
    if (message is List) return message.join('\n');
    if (message is String) return message;
    return fallback;
  }

  // Karyawan: Daftar karyawan (untuk HR / Store Manager)
  static Future<List<dynamic>> getEmployees({String? outletId}) async {
    final url = Uri.parse('$baseUrl/employees').replace(
      queryParameters: outletId == null ? null : {'outletId': outletId},
    );
    final response = await http.get(url, headers: await _headers());
    if (response.statusCode == 200) {
      return jsonDecode(response.body);
    } else {
      throw Exception('Gagal memuat daftar karyawan');
    }
  }

}
