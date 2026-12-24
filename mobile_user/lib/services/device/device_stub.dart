// shortcut: hanya versi web yang dipakai kru; tambahkan paket geolocator dan record bila ada versi Android/iOS.
Future<({double latitude, double longitude})?> currentPosition() async => null;

class VoiceRecorder {
  Future<void> start() async => throw Exception('Rekam suara hanya tersedia di aplikasi versi web');
  Future<String> stop() async => '';
  void dispose() {}
}
