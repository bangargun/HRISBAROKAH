import 'dart:convert';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';

/// Kotak tanda tangan dengan jari. Hasilnya PNG base64 lewat [SignaturePadState.toPngBase64].
class SignaturePad extends StatefulWidget {
  const SignaturePad({super.key, required this.onChanged});

  /// Dipanggil setiap coretan berubah; true bila coretannya cukup panjang untuk sebuah tanda tangan.
  final ValueChanged<bool> onChanged;

  @override
  State<SignaturePad> createState() => SignaturePadState();
}

class SignaturePadState extends State<SignaturePad> {
  static const _minLength = 80.0;
  final List<List<Offset>> _strokes = [];

  void clear() {
    setState(_strokes.clear);
    widget.onChanged(false);
  }

  void _changed() {
    var length = 0.0;
    for (final s in _strokes) {
      for (var i = 1; i < s.length; i++) {
        length += (s[i] - s[i - 1]).distance;
      }
    }
    widget.onChanged(length >= _minLength);
  }

  Future<String> toPngBase64() async {
    final size = context.size!;
    final recorder = ui.PictureRecorder();
    _SignaturePainter(_strokes).paint(Canvas(recorder)..scale(2), size);
    final image = await recorder.endRecording().toImage((size.width * 2).round(), (size.height * 2).round());
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    return base64Encode(data!.buffer.asUint8List());
  }

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'Kotak tanda tangan',
        child: GestureDetector(
          onPanStart: (d) => setState(() => _strokes.add([d.localPosition])),
          onPanUpdate: (d) => setState(() => _strokes.last.add(d.localPosition)),
          onPanEnd: (_) => _changed(),
          child: ClipRect(child: CustomPaint(painter: _SignaturePainter(_strokes), child: const SizedBox.expand())),
        ),
      );
}

class _SignaturePainter extends CustomPainter {
  _SignaturePainter(this.strokes);
  final List<List<Offset>> strokes;

  @override
  void paint(Canvas canvas, Size size) {
    final pen = Paint()
      ..color = const Color(0xFF1E3A8A)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    for (final s in strokes) {
      canvas.drawPath(Path()..addPolygon(s, false), pen);
    }
  }

  @override
  bool shouldRepaint(_SignaturePainter old) => true;
}
