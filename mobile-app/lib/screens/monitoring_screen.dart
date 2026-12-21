// lib/screens/monitoring_screen.dart
// Màn hình 3: GIÁM SÁT THỜI GIAN THỰC — Theo dõi TDS, Độ đục, Bơm, Đèn & Biểu đồ tương tác 1h/6h/24h/7d

import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../models/aquarium_state.dart';
import '../services/aquarium_controller.dart';
import '../theme.dart';
import '../widgets/common.dart';

class MonitoringScreen extends StatefulWidget {
  const MonitoringScreen({super.key});

  @override
  State<MonitoringScreen> createState() => _MonitoringScreenState();
}

class _MonitoringScreenState extends State<MonitoringScreen> {
  String _selectedRange = '24h'; // 1h | 6h | 24h | 7d
  String _selectedMetric = 'tds'; // tds | turb

  @override
  Widget build(BuildContext context) {
    final ctrl = AquariumScope.of(context);
    final s = ctrl.state;
    final espOnline = ctrl.isEspOnline;

    final filteredPoints = _filterHistoryByRange(ctrl.history, _selectedRange);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Giám sát trực tiếp'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 16),
            child: Center(
              child: espOnline
                  ? StatusPill.online('ESP32 Online')
                  : StatusPill.warning('ESP32 Ngoại tuyến'),
            ),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
        children: [
          // 1. Bảng thông số thời gian thực gọn gàng
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Thông số hiện tại của bể cá',
                  style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: _LiveValueBox(
                        label: 'Độ sạch TDS',
                        value: (espOnline && s.hasValidTds)
                            ? '${s.tds!.round()} ppm'
                            : 'Mất dữ liệu',
                        isAlert: espOnline && s.tdsAlert,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _LiveValueBox(
                        label: 'Độ đục nước',
                        value: (espOnline && s.hasValidTurb)
                            ? '${s.turbidity!.round()}%'
                            : 'Mất dữ liệu',
                        isAlert: espOnline && s.turbAlert,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: _LiveValueBox(
                        label: 'Máy bơm lọc',
                        value: !espOnline
                            ? 'Không rõ'
                            : (s.pumpStatus ? 'Đang chạy' : 'Đang tắt'),
                        isAlert: false,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _LiveValueBox(
                        label: 'Đèn chiếu sáng',
                        value: !espOnline
                            ? 'Không rõ'
                            : (s.lightStatus ? 'Đang bật' : 'Đang tắt'),
                        isAlert: false,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),

          const SizedBox(height: 16),

          // 2. Chọn thông số muốn theo dõi trên biểu đồ
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Biểu đồ theo dõi theo thời gian',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Chạm vào đường biểu đồ để xem giá trị đo và giờ cụ thể.',
                  style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
                ),
                const SizedBox(height: 12),

                // Nút chọn thông số TDS hoặc Độ đục
                Row(
                  children: [
                    Expanded(
                      child: _MetricChoiceButton(
                        label: 'TDS (ppm)',
                        active: _selectedMetric == 'tds',
                        color: AppColors.primary,
                        onTap: () => setState(() => _selectedMetric = 'tds'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _MetricChoiceButton(
                        label: 'Độ đục (%)',
                        active: _selectedMetric == 'turb',
                        color: AppColors.teal,
                        onTap: () => setState(() => _selectedMetric = 'turb'),
                      ),
                    ),
                  ],
                ),

                const SizedBox(height: 12),

                // Bộ lọc thời gian: 1 giờ | 6 giờ | 24 giờ | 7 ngày
                Row(
                  children: [
                    _buildRangeTab('1h', '1 giờ'),
                    const SizedBox(width: 6),
                    _buildRangeTab('6h', '6 giờ'),
                    const SizedBox(width: 6),
                    _buildRangeTab('24h', '24 giờ'),
                    const SizedBox(width: 6),
                    _buildRangeTab('7d', '7 ngày'),
                  ],
                ),

                const SizedBox(height: 18),

                // Biểu đồ LineChart
                SizedBox(
                  height: 240,
                  child: filteredPoints.isEmpty
                      ? const Center(
                          child: Text(
                            'Chưa có dữ liệu đo trong khoảng thời gian này.',
                            style: TextStyle(color: AppColors.textSecondary),
                          ),
                        )
                      : _buildLineChart(
                          points: filteredPoints,
                          isTds: _selectedMetric == 'tds',
                          threshold: _selectedMetric == 'tds' ? s.tdsTh : s.turbTh,
                        ),
                ),

                const SizedBox(height: 12),

                // Chú thích trực quan bên dưới biểu đồ
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 12,
                          height: 4,
                          decoration: BoxDecoration(
                            color: _selectedMetric == 'tds'
                                ? AppColors.primary
                                : AppColors.teal,
                            borderRadius: BorderRadius.circular(2),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(
                          _selectedMetric == 'tds' ? 'Giá trị TDS (ppm)' : 'Độ đục (%)',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                    Row(
                      children: [
                        Container(
                          width: 12,
                          height: 2,
                          color: AppColors.danger,
                        ),
                        const SizedBox(width: 6),
                        Text(
                          'Ngưỡng: ${_selectedMetric == "tds" ? "${s.tdsTh.round()} ppm" : "${s.turbTh.round()}%"}',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.danger,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  List<HistoryEntry> _filterHistoryByRange(List<HistoryEntry> all, String range) {
    if (all.isEmpty) return [];
    final latestTs = all.last.ts;
    final windowSec = range == '1h'
        ? 3600
        : range == '6h'
            ? 21600
            : range == '24h'
                ? 86400
                : 7 * 86400;

    var list = all.where((e) => e.ts <= 0 || (latestTs - e.ts) <= windowSec).toList();
    if (list.isEmpty) list = all.length > 60 ? all.sublist(all.length - 60) : all;

    // Giảm mẫu xuống tối đa 80 điểm để dễ đọc trên màn hình điện thoại nhỏ
    if (list.length > 80) {
      final step = (list.length / 80).ceil();
      final sampled = <HistoryEntry>[];
      for (int i = 0; i < list.length; i += step) {
        sampled.add(list[i]);
      }
      if (sampled.last != list.last) sampled.add(list.last);
      return sampled;
    }
    return list;
  }

  Widget _buildRangeTab(String key, String label) {
    final active = _selectedRange == key;
    return Expanded(
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: () => setState(() => _selectedRange = key),
        child: Container(
          height: 36,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: active ? AppColors.primarySoft : AppColors.subtleSurface,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(
              color: active ? AppColors.primary : AppColors.border,
            ),
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: active ? FontWeight.w700 : FontWeight.w500,
              color: active ? AppColors.primary : AppColors.textSecondary,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildLineChart({
    required List<HistoryEntry> points,
    required bool isTds,
    required double threshold,
  }) {
    final color = isTds ? AppColors.primary : AppColors.teal;
    final unit = isTds ? 'ppm' : '%';
    final spots = points
        .asMap()
        .entries
        .map((e) => FlSpot(e.key.toDouble(), isTds ? e.value.tds : e.value.turb))
        .toList();

    double maxVal = threshold * 1.25;
    for (final s in spots) {
      if (s.y * 1.15 > maxVal) maxVal = s.y * 1.15;
    }
    if (!isTds && maxVal > 100) maxVal = 100;
    if (maxVal <= 10) maxVal = 50;

    final xStep = (points.length / 4).ceil().clamp(1, 9999);

    return LineChart(
      LineChartData(
        minY: 0,
        maxY: maxVal,
        gridData: FlGridData(
          show: true,
          drawVerticalLine: false,
          getDrawingHorizontalLine: (_) =>
              const FlLine(color: AppColors.border, strokeWidth: 1),
        ),
        borderData: FlBorderData(show: false),
        extraLinesData: ExtraLinesData(
          horizontalLines: [
            HorizontalLine(
              y: threshold,
              color: AppColors.danger.withOpacity(0.75),
              strokeWidth: 1.4,
              dashArray: [6, 4],
            ),
          ],
        ),
        titlesData: FlTitlesData(
          topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          leftTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 46,
              getTitlesWidget: (val, _) => Text(
                '${val.round()}',
                style: const TextStyle(fontSize: 10.5, color: AppColors.textSecondary),
              ),
            ),
          ),
          bottomTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 28,
              interval: xStep.toDouble(),
              getTitlesWidget: (val, _) {
                final idx = val.round();
                if (idx < 0 || idx >= points.length) return const SizedBox.shrink();
                final p = points[idx];
                final label = p.ts > 0
                    ? (_selectedRange == '7d'
                        ? DateFormat('dd/MM').format(p.dateTime)
                        : DateFormat('HH:mm').format(p.dateTime))
                    : (p.timeStr ?? '');
                return Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    label,
                    style: const TextStyle(fontSize: 10, color: AppColors.textSecondary),
                  ),
                );
              },
            ),
          ),
        ),
        lineTouchData: LineTouchData(
          enabled: true,
          touchTooltipData: LineTouchTooltipData(
            tooltipBgColor: AppColors.textMain,
            getTooltipItems: (touchedSpots) {
              return touchedSpots.map((spot) {
                final idx = spot.x.round().clamp(0, points.length - 1);
                final p = points[idx];
                final timeLabel = p.ts > 0
                    ? DateFormat('HH:mm dd/MM').format(p.dateTime)
                    : (p.timeStr ?? '--:--');
                return LineTooltipItem(
                  '${spot.y.round()} $unit\n$timeLabel',
                  const TextStyle(
                    color: Colors.white,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                );
              }).toList();
            },
          ),
        ),
        lineBarsData: [
          LineChartBarData(
            spots: spots,
            isCurved: true,
            color: color,
            barWidth: 2.5,
            dotData: FlDotData(show: points.length <= 25),
            belowBarData: BarAreaData(
              show: true,
              color: color.withOpacity(0.10),
            ),
          ),
        ],
      ),
    );
  }
}

class _LiveValueBox extends StatelessWidget {
  final String label;
  final String value;
  final bool isAlert;

  const _LiveValueBox({
    required this.label,
    required this.value,
    required this.isAlert,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: isAlert ? AppColors.dangerSoft : AppColors.background,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: isAlert ? AppColors.dangerBorder : AppColors.border,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: isAlert ? AppColors.danger : AppColors.textMain,
            ),
          ),
        ],
      ),
    );
  }
}

class _MetricChoiceButton extends StatelessWidget {
  final String label;
  final bool active;
  final Color color;
  final VoidCallback onTap;

  const _MetricChoiceButton({
    required this.label,
    required this.active,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 44,
      child: Material(
        color: active ? color : AppColors.background,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onTap,
          child: Container(
            alignment: Alignment.center,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: active ? color : AppColors.border),
            ),
            child: Text(
              label,
              style: TextStyle(
                fontSize: 13.5,
                fontWeight: FontWeight.w700,
                color: active ? Colors.white : AppColors.textMain,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

