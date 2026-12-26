import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mobile_user/widgets/office_work_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUpAll(() => initializeDateFormatting('id_ID'));
  setUp(() => SharedPreferences.setMockInitialValues({'access_token': 't'}));

  Future<void> show(WidgetTester tester, Map<String, dynamic> body) async {
    final client = MockClient((_) async => http.Response(jsonEncode(body), 200));
    await http.runWithClient(() async {
      await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: OfficeWorkCard(now: DateTime.parse('2027-01-07T04:42:00Z'))))));
      await tester.pumpAndSettle();
    }, () => client);
  }

  testWidgets('kunjungan berjalan menghitung menit dan mengunci resto lain; pulang cepat diperingatkan', (tester) async {
    await show(tester, {
      'applies': true, 'workday': true, 'minVisitMins': 60, 'startDate': '2027-01-01', 'mrisError': null,
      'outlets': [
        {'id': 'a', 'name': 'Resto A', 'visits': [{'startAt': '2027-01-07T04:00:00Z', 'endAt': null, 'minutes': null}]},
        {'id': 'b', 'name': 'Resto B', 'visits': []},
      ],
      'waiting': [{'outlet': 'Resto A', 'date': '2027-01-06', 'deadline': '2027-01-07'}],
    });
    expect(find.text('42 menit'), findsOneWidget);
    expect(find.text('18 menit lagi genap 1 jam'), findsOneWidget);
    expect(tester.widget<FilledButton>(find.widgetWithText(FilledButton, 'Absen masuk kunjungan')).onPressed, isNull);
    expect(find.textContaining('Paling lambat Kamis 7 Januari'), findsOneWidget);
    await tester.tap(find.text('Absen pulang kunjungan'));
    await tester.pumpAndSettle();
    expect(find.text('Belum genap 1 jam'), findsOneWidget);
  });

  testWidgets('staf yang tidak mengawasi resto tidak melihat apa pun', (tester) async {
    await show(tester, {'applies': false});
    expect(find.byType(Text), findsNothing);
  });
}
