import 'package:flutter/material.dart';
import '../screens/face_camera_screen.dart';
import '../services/api_service.dart';

/// HR menghapus foto profil yang tidak sesuai: kru mengambil selfie baru (wajib berisi wajah).
class PhotoRequestCard extends StatefulWidget {
  final String? note;
  final VoidCallback onSent;
  const PhotoRequestCard({super.key, required this.note, required this.onSent});

  @override
  State<PhotoRequestCard> createState() => _PhotoRequestCardState();
}

class _PhotoRequestCardState extends State<PhotoRequestCard> {
  bool _busy = false;

  Future<void> _send() async {
    final photo = await FaceCameraScreen.capture(context, title: 'Foto profil baru');
    if (photo == null || !mounted) return;
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ApiService.submitMyPhoto(photo);
      messenger.showSnackBar(const SnackBar(content: Text('Foto profil baru terkirim')));
      widget.onSent();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.toString().replaceAll('Exception: ', '')), backgroundColor: Colors.red));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final note = widget.note;
    return Card(
      color: Colors.amber.shade50,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text('HR meminta foto profil baru', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
            if (note != null && note.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text('Alasan: $note'),
            ],
            const SizedBox(height: 4),
            const Text('Ambil selfie dengan wajah terlihat jelas.', style: TextStyle(fontSize: 12, color: Colors.black54)),
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: _busy ? null : _send,
              icon: _busy
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.photo_camera_front),
              label: Text(_busy ? 'Mengirim…' : 'Kirim foto'),
            ),
          ],
        ),
      ),
    );
  }
}
