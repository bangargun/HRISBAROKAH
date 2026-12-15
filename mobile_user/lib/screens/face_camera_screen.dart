import 'dart:convert';

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Kamera selfie: pratinjau langsung dan tombol ambil foto. Wajah tidak dicocokkan
/// (keputusan pemilik); server hanya memastikan foto berisi satu wajah dan menolak yang tidak.
/// Bekerja juga di versi web (PWA), yang tidak mendukung deteksi wajah di perangkat.
class FaceCameraScreen extends StatefulWidget {
  final String title;
  final CameraLensDirection initialLens;

  const FaceCameraScreen({
    super.key,
    required this.title,
    this.initialLens = CameraLensDirection.front,
  });

  /// Membuka kamera dan mengembalikan foto JPEG sebagai base64,
  /// atau null kalau pengguna menutup kamera.
  static Future<String?> capture(
    BuildContext context, {
    required String title,
    CameraLensDirection initialLens = CameraLensDirection.front,
  }) async {
    final bytes = await Navigator.push<Uint8List>(
      context,
      MaterialPageRoute(builder: (_) => FaceCameraScreen(title: title, initialLens: initialLens)),
    );
    return bytes == null ? null : base64Encode(bytes);
  }

  @override
  State<FaceCameraScreen> createState() => _FaceCameraScreenState();
}

class _FaceCameraScreenState extends State<FaceCameraScreen> {
  List<CameraDescription> _cameras = [];
  CameraController? _controller;
  bool _capturing = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _start(widget.initialLens);
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  Future<void> _start(CameraLensDirection lens) async {
    try {
      if (_cameras.isEmpty) _cameras = await availableCameras();
      if (_cameras.isEmpty) {
        if (mounted) setState(() => _error = 'Kamera tidak ditemukan di perangkat ini');
        return;
      }
      final camera = _cameras.firstWhere((c) => c.lensDirection == lens, orElse: () => _cameras.first);
      await _controller?.dispose();
      final controller = CameraController(camera, ResolutionPreset.medium, enableAudio: false);
      _controller = controller;
      await controller.initialize();
      if (mounted) setState(() {});
    } on CameraException catch (e) {
      // Hampir selalu izin kamera browser ditolak, atau browser bawaan HP yang tidak mendukung kamera
      if (mounted) {
        setState(() => _error = 'Kamera tidak bisa dibuka.\n\n'
            '1. Buka aplikasi ini lewat Google Chrome, bukan browser bawaan HP.\n'
            '2. Di Chrome, ketuk ikon di kiri alamat (gembok) > Izin > Kamera > Izinkan.\n'
            '3. Bila masih gagal: Setelan HP > Aplikasi > Chrome > Izin > Kamera > Izinkan.\n'
            '4. Tutup aplikasi lain yang sedang memakai kamera, lalu ketuk Coba lagi.\n\n'
            '(${e.code})');
      }
    }
  }

  void _retry() {
    setState(() => _error = null);
    _start(widget.initialLens);
  }

  Future<void> _switchCamera() async {
    final current = _controller?.description.lensDirection;
    await _start(current == CameraLensDirection.front ? CameraLensDirection.back : CameraLensDirection.front);
  }

  Future<void> _takePicture() async {
    final controller = _controller;
    if (controller == null || _capturing) return;
    setState(() => _capturing = true);
    try {
      final file = await controller.takePicture();
      final bytes = await file.readAsBytes();
      if (mounted) Navigator.pop(context, bytes);
    } on CameraException catch (e) {
      if (mounted) {
        setState(() {
          _capturing = false;
          _error = 'Gagal mengambil foto: ${e.description ?? e.code}';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    final ready = controller != null && controller.value.isInitialized;
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        title: Text(widget.title),
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        actions: [
          if (_cameras.length > 1)
            IconButton(
              tooltip: 'Ganti kamera',
              icon: const Icon(Icons.cameraswitch_rounded),
              onPressed: _capturing ? null : _switchCamera,
            ),
        ],
      ),
      body: _error != null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(_error!, style: const TextStyle(color: Colors.white, height: 1.4)),
                    const SizedBox(height: 20),
                    FilledButton.icon(onPressed: _retry, icon: const Icon(Icons.refresh_rounded), label: const Text('Coba lagi')),
                  ],
                ),
              ),
            )
          : Stack(
              fit: StackFit.expand,
              children: [
                if (ready)
                  Center(child: CameraPreview(controller))
                else
                  const Center(child: CircularProgressIndicator(color: Colors.white)),
                Positioned(
                  left: 16,
                  right: 16,
                  bottom: 32,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text(
                        'Pastikan wajah Anda terlihat jelas',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 12),
                      SizedBox(
                        width: double.infinity,
                        height: 56,
                        child: FilledButton.icon(
                          onPressed: ready && !_capturing ? _takePicture : null,
                          icon: _capturing
                              ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                              : const Icon(Icons.camera_alt_rounded),
                          label: Text(_capturing ? 'Mengambil foto...' : 'Ambil foto', style: const TextStyle(fontSize: 18)),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
    );
  }
}
