import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';
import 'package:web/web.dart' as web;

/// Lokasi HP saat ini; null bila ditolak, mati, atau lebih dari 10 detik.
Future<({double latitude, double longitude})?> currentPosition() async {
  final done = Completer<({double latitude, double longitude})?>();
  try {
    web.window.navigator.geolocation.getCurrentPosition(
      ((web.GeolocationPosition p) {
        if (!done.isCompleted) done.complete((latitude: p.coords.latitude, longitude: p.coords.longitude));
      }).toJS,
      ((web.GeolocationPositionError _) {
        if (!done.isCompleted) done.complete(null);
      }).toJS,
      web.PositionOptions(enableHighAccuracy: true, timeout: 10000, maximumAge: 60000),
    );
  } catch (_) {
    return null;
  }
  // Dialog izin yang dibiarkan terbuka tidak boleh menahan pengiriman
  return done.future.timeout(const Duration(seconds: 15), onTimeout: () => null);
}

/// Rekam suara lewat MediaRecorder; hasilnya base64 (webm di Android, mp4 di iPhone).
class VoiceRecorder {
  web.MediaStream? _stream;
  web.MediaRecorder? _recorder;
  final _chunks = <web.Blob>[];

  Future<void> start() async {
    try {
      final stream = _stream = await web.window.navigator.mediaDevices.getUserMedia(web.MediaStreamConstraints(audio: true.toJS)).toDart;
      _chunks.clear();
      final recorder = _recorder = web.MediaRecorder(stream, web.MediaRecorderOptions(audioBitsPerSecond: 48000));
      recorder.ondataavailable = ((web.BlobEvent e) => _chunks.add(e.data)).toJS;
      recorder.start();
    } catch (_) {
      dispose();
      throw Exception('Mikrofon tidak bisa dipakai. Izinkan mikrofon untuk aplikasi ini di pengaturan browser.');
    }
  }

  Future<String> stop() async {
    final recorder = _recorder;
    if (recorder == null) return '';
    final stopped = Completer<void>();
    recorder.onstop = ((web.Event _) => stopped.complete()).toJS;
    recorder.stop();
    await stopped.future;
    final buffer = await web.Blob(_chunks.toJS).arrayBuffer().toDart;
    dispose();
    return base64Encode(buffer.toDart.asUint8List());
  }

  void dispose() {
    for (final t in _stream?.getTracks().toDart ?? <web.MediaStreamTrack>[]) {
      t.stop();
    }
    _stream = null;
    _recorder = null;
  }
}
