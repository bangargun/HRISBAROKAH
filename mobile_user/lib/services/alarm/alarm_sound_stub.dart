import 'package:flutter/services.dart';

/// Bunyi pengingat. [adhan] = masuk waktu (tiga nada lebih panjang), selain itu dua nada pendek.
Future<void> playAlarm({bool adhan = false}) async {
  for (var i = 0; i < (adhan ? 3 : 2); i++) {
    await SystemSound.play(SystemSoundType.alert);
    await Future<void>.delayed(const Duration(milliseconds: 600));
  }
}
