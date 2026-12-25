import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mobile_user/screens/training_bond_screen.dart';
import 'package:mobile_user/widgets/signature_pad.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, dynamic> bond(String state) => {
      'id': 'b1', 'docNumber': '001', 'state': state, 'title': 'Contoh Barista', 'provider': 'Contoh Lembaga', 'date': '2027-01-10', 'endDate': '2029-01-09',
      'cost': 2500000, 'penalty': 10000000, 'points': ['Butir satu.', 'Butir dua.'], 'signatoryName': 'Contoh', 'signatoryRole': 'Manager',
      'signedAt': state == 'PENDING' ? null : '2027-01-08T03:00:00.000Z',
    };

void main() {
  setUpAll(() => initializeDateFormatting('id_ID'));
  setUp(() => SharedPreferences.setMockInitialValues({'access_token': 't'}));

  testWidgets('tombol setuju terkunci sampai ditandatangani; menolak wajib alasan', (tester) async {
    tester.view.physicalSize = const Size(400, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final sent = <String, String>{};
    final client = MockClient((req) async {
      sent[req.url.path.split('/').last] = req.body;
      return http.Response('[]', 201);
    });
    await http.runWithClient(() async {
      await tester.pumpWidget(MaterialApp(home: TrainingBondScreen(bond: bond('PENDING'))));
      await tester.pumpAndSettle();
      expect(find.text('9 Januari 2029'), findsOneWidget);
      expect(find.text('bayar Rp 10.000.000'), findsOneWidget);
      FilledButton agree() => tester.widget(find.ancestor(of: find.text('Setuju dan kirim tanda tangan'), matching: find.byType(FilledButton)));
      expect(agree().onPressed, isNull);
      // Coretan tegak: tidak boleh dianggap menggulir halaman
      await tester.drag(find.byType(SignaturePad), const Offset(10, -120));
      await tester.pumpAndSettle();
      expect(agree().onPressed, isNotNull);

      await tester.tap(find.text('Tidak setuju, tulis alasan'));
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(find.ancestor(of: find.text('Kirim ke HR'), matching: find.byType(FilledButton))).onPressed, isNull);
      await tester.enterText(find.byType(TextField), 'Terlalu lama');
      await tester.pump();
      await tester.tap(find.text('Kirim ke HR'));
      await tester.pumpAndSettle();
      expect(jsonDecode(sent['decline']!), {'reason': 'Terlalu lama'});
    }, () => client);
  });

  testWidgets('surat yang sudah disetujui hanya untuk dibaca', (tester) async {
    await tester.pumpWidget(MaterialApp(home: TrainingBondScreen(bond: bond('ACTIVE'))));
    await tester.pumpAndSettle();
    await tester.drag(find.byType(ListView), const Offset(0, -2000));
    await tester.pumpAndSettle();
    expect(find.text('Anda menyetujui surat ini di HP pada 8 Januari 2027.'), findsOneWidget);
    expect(find.byType(SignaturePad), findsNothing);
  });
}
