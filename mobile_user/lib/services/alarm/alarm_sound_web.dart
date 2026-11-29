import 'package:web/web.dart' as web;

web.AudioContext? _ctx;

/// Bunyi pengingat dari Web Audio (tanpa berkas suara). Browser hanya mengizinkan bunyi setelah
/// pengguna pernah menyentuh halaman; bila diblokir, alarm tetap tampil sebagai spanduk.
Future<void> playAlarm({bool adhan = false}) async {
  try {
    final ctx = _ctx ??= web.AudioContext();
    final notes = adhan ? [523.25, 659.25, 783.99, 659.25, 523.25] : [659.25, 523.25];
    var t = ctx.currentTime + 0.05;
    for (final freq in notes) {
      final osc = ctx.createOscillator();
      final gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.25, t + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1);
      t += 0.55;
    }
  } catch (_) {
    // Audio diblokir atau tidak tersedia
  }
}
