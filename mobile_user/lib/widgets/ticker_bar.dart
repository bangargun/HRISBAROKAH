import 'package:flutter/material.dart';

/// Teks berjalan pengumuman HR. Ketuk = buka pengumuman yang sedang lewat (yang pertama bila beberapa).
/// Tanpa animasi bila sistem meminta gerakan dikurangi.
class TickerBar extends StatefulWidget {
  const TickerBar({super.key, required this.items, required this.onTap});
  final List<Map<String, dynamic>> items;
  final void Function(String id) onTap;

  @override
  State<TickerBar> createState() => _TickerBarState();
}

class _TickerBarState extends State<TickerBar> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this);
  static const _style = TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.w600, fontSize: 14);
  static const _gap = '      •      ';

  String get _text => widget.items.map((i) => i['title']).join(_gap);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reduce = MediaQuery.of(context).disableAnimations;
    return Semantics(
      label: 'Pengumuman: $_text',
      button: true,
      child: InkWell(
        onTap: () => widget.onTap(widget.items.first['id'] as String),
        child: Container(
          height: 36,
          color: const Color(0xFFE5B84B),
          child: Row(children: [
            const Padding(padding: EdgeInsets.symmetric(horizontal: 10), child: Icon(Icons.campaign, size: 20, color: Color(0xFF0F172A))),
            Expanded(
              child: LayoutBuilder(builder: (context, box) {
                final painter = TextPainter(text: TextSpan(text: _text + _gap, style: _style), textDirection: TextDirection.ltr)..layout();
                final width = painter.width;
                if (reduce) {
                  return Align(alignment: Alignment.centerLeft, child: Text(_text, style: _style, maxLines: 1, overflow: TextOverflow.ellipsis));
                }
                // Kecepatan tetap ±50 px/detik, berapa pun panjang teksnya
                final duration = Duration(milliseconds: (width / 50 * 1000).round());
                if (_c.duration != duration) {
                  _c.duration = duration;
                  _c.repeat();
                }
                return ClipRect(
                  child: AnimatedBuilder(
                    animation: _c,
                    builder: (_, _) => OverflowBox(
                      alignment: Alignment.centerLeft,
                      maxWidth: double.infinity,
                      child: Transform.translate(
                        offset: Offset(-_c.value * width, 0),
                        child: Text('$_text$_gap$_text$_gap', style: _style, maxLines: 1, softWrap: false),
                      ),
                    ),
                  ),
                );
              }),
            ),
          ]),
        ),
      ),
    );
  }
}
