import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mobile_user/screens/contract_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Kontrak uji: Pasal 2 panjang sehingga harus digulir.
Map<String, dynamic> contract(Map<String, Map<String, dynamic>> answers, {bool edited = false}) {
  final articles = [
    for (final (i, text) in ['1. Pendek.', List.generate(40, (n) => '${n + 1}. Butir panjang nomor ${n + 1} dari pasal ini.').join('\n')].indexed)
      {'n': i + 1, 'title': 'Judul ${i + 1}', 'text': text, 'hash': 'h${i + 1}', 'summary': null, 'answer': answers['h${i + 1}']},
  ];
  return {
    'id': 'k1', 'docNumber': '001', 'code': 'A', 'stage': answers.values.any((a) => a['agreed'] != true && a['reply'] == null) ? 'OBJECTION' : 'READING', 'edited': edited, 'sentAt': '2026-12-25T03:00:00.000Z', 'crewSignedAt': null,
    'complete': ['d', 'h1', 'h2'].every((h) => answers[h]?['agreed'] == true),
    'permanent': true, 'effectiveDate': '2027-01-02', 'expiredDate': null, 'probationEnd': '2027-02-09', 'wage': 'Gaji uji', 'signatory': 'Contoh, Manager',
    'data': {
      'hash': 'd', 'answer': answers['d'], 'name': 'Contoh Kru', 'birthDate': '2003-01-01', 'address': 'Jl. Contoh', 'position': 'Cook',
      'outlet': 'Outlet Contoh', 'joinDate': '2026-11-10', 'monthsWorked': 1,
    },
    'articles': articles, 'files': [],
  };
}

void main() {
  setUpAll(() => initializeDateFormatting('id_ID'));
  setUp(() => SharedPreferences.setMockInitialValues({'access_token': 't'}));

  testWidgets('setuju per pasal setelah digulir, tidak setuju wajib alasan, lalu menunggu HR dan ringkasan', (tester) async {
    tester.view.physicalSize = const Size(400, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final answers = <String, Map<String, dynamic>>{};
    final client = MockClient((req) async {
      final b = jsonDecode(req.body) as Map<String, dynamic>;
      answers[b['hash'] as String] = {'agreed': b['agreed'], 'reason': b['reason'], 'reply': null};
      return http.Response(jsonEncode({'pending': contract(answers), 'signed': null}), 201);
    });
    await http.runWithClient(() async {
      await tester.pumpWidget(MaterialApp(home: ContractScreen(contract: contract(answers))));
      await tester.pumpAndSettle();
      expect(find.text('Karyawan tetap, dengan sisa masa percobaan sampai 9 Februari 2027. Berlaku mulai 2 Januari 2027.'), findsOneWidget);
      Future<void> toEnd() async {
        await tester.drag(find.byType(ListView), const Offset(0, -5000));
        await tester.pumpAndSettle();
      }

      await toEnd();
      await tester.tap(find.text('Data saya benar'));
      await tester.pumpAndSettle();
      expect(find.text('Pasal 1 dari 2'), findsOneWidget);
      await tester.tap(find.text('Setuju, lanjut'));
      await tester.pumpAndSettle();

      expect(find.text('Pasal 2 dari 2'), findsOneWidget);
      FilledButton agree() => tester.widget<FilledButton>(find.ancestor(of: find.text('Setuju, lanjut'), matching: find.byType(FilledButton)));
      expect(agree().onPressed, isNull, reason: 'belum digulir sampai bawah');
      await toEnd();
      expect(agree().onPressed, isNotNull);

      await tester.tap(find.text('Tidak setuju'));
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(find.byType(FilledButton)).onPressed, isNull, reason: 'alasan wajib');
      await tester.enterText(find.byType(TextField), 'Libur belum jelas');
      await tester.pump();
      await tester.tap(find.text('Kirim dan lanjut'));
      await tester.pumpAndSettle();
      expect(find.text('Menunggu HR'), findsOneWidget);
      expect(find.text('Alasan Anda: Libur belum jelas'), findsOneWidget);

      await tester.tap(find.text('Baca lagi'));
      await tester.pumpAndSettle();
      await toEnd();
      await tester.tap(find.text('Setuju, lanjut'));
      await tester.pumpAndSettle();
      expect(find.text('Ringkasan'), findsOneWidget);
      expect(find.text('Ambil selfie'), findsOneWidget);
    }, () => client);
  });

  testWidgets('dilanjutkan dari pasal yang belum dijawab, dengan tanda bila diubah HR', (tester) async {
    final ok = {'agreed': true, 'reason': null, 'reply': null};
    await tester.pumpWidget(MaterialApp(home: ContractScreen(contract: contract({'d': ok, 'h1': ok}, edited: true))));
    await tester.pumpAndSettle();
    expect(find.text('Pasal 2 dari 2'), findsOneWidget);
    expect(find.textContaining('diubah HR'), findsOneWidget);
  });
}
