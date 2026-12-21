// lib/screens/ai_analytics_screen.dart
// Tab 4: AI & PHÂN TÍCH — Kết hợp Nhận diện AI (không tạo số liệu giả) & Phân tích lịch sử có thanh trượt ngày

import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../models/aquarium_state.dart';
import '../services/api_service.dart';
import '../services/aquarium_controller.dart';
import '../theme.dart';
import '../widgets/common.dart';

class AiAnalyticsScreen extends StatefulWidget {
  final VoidCallback onOpenSettings;

  const AiAnalyticsScreen({super.key, required this.onOpenSettings});

  @override
  State<AiAnalyticsScreen> createState() => _AiAnalyticsScreenState();
}

class _AiAnalyticsScreenState extends State<AiAnalyticsScreen> {
  int _subTab = 0; // 0 = Nhận diện AI | 1 = Phân tích lịch sử
  bool _isRunningAi = false;

  // Hỏi đáp AI
  final _chatCtrl = TextEditingController();
  final List<({bool isUser, String text})> _chatLog = [];
  bool _isSendingChat = false;

  // Thanh trượt ngày ở tab Phân tích lịch sử
  String? _selectedDayKey;
  String _analyticsMetric = 'tds'; // tds | turb

  @override
  void dispose() {
    _chatCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = AquariumScope.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('AI & Phân tích dữ liệu'),
      ),
      body: Column(
        children: [
          // Thanh chuyển đổi gọn gàng giữa AI & Phân tích
          Container(
            color: AppColors.surface,
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: Row(
              children: [
                Expanded(
                  child: _TopSegmentButton(
                    label: 'Trợ lý AI đánh giá',
                    selected: _subTab == 0,
                    onTap: () => setState(() => _subTab = 0),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _TopSegmentButton(
                    label: 'Phân tích lịch sử',
                    selected: _subTab == 1,
                    onTap: () => setState(() => _subTab = 1),
                  ),
                ),
              ],
            ),
          ),
          const Divider(height: 1),
          Expanded(
            child: _subTab == 0
                ? _buildAiMonitoringTab(context, ctrl)
                : _buildDataAnalyticsTab(context, ctrl),
          ),
        ],
      ),
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PHẦN A: SCREEN 4 – AI MODEL MONITORING (KHÔNG TẠO DỮ LIỆU AI GIẢ)
  // ══════════════════════════════════════════════════════════════════════════
  Widget _buildAiMonitoringTab(BuildContext context, AquariumController ctrl) {
    final records = ctrl.aiRecords;
    final hasKey = AiService.apiKey.isNotEmpty;
    final latest = records.isNotEmpty ? records.first : null;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
      children: [
        // 1. Thẻ kết quả phân tích AI
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'ĐÁNH GIÁ TRÍ TUỆ NHÂN TẠO (AI)',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textSecondary,
                      letterSpacing: 0.4,
                    ),
                  ),
                  hasKey
                      ? StatusPill.online('Sẵn sàng')
                      : StatusPill.warning('Chưa nhập API Key'),
                ],
              ),
              const SizedBox(height: 14),

              if (latest == null)
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: AppColors.background,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Column(
                    children: [
                      const Icon(
                        Icons.auto_awesome_outlined,
                        size: 32,
                        color: AppColors.textSecondary,
                      ),
                      const SizedBox(height: 8),
                      const Text(
                        'Chưa có dữ liệu từ mô hình AI',
                        style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        hasKey
                            ? 'Bấm nút "Kiểm tra nước bằng AI" bên dưới để hệ thống phân tích số đo thực tế của bể cá.'
                            : 'Bạn cần nhập mã kết nối AI (Groq hoặc Gemini API Key miễn phí) trong phần Cài đặt trước khi phân tích.',
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          fontSize: 13,
                          height: 1.4,
                          color: AppColors.textSecondary,
                        ),
                      ),
                    ],
                  ),
                )
              else ...[
                Text(
                  'Kết quả nhận diện: ${latest.statusLabel}',
                  style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                    color: latest.statusLabel.toLowerCase().contains('cảnh báo')
                        ? AppColors.danger
                        : latest.statusLabel.toLowerCase().contains('chú ý')
                            ? AppColors.warningText
                            : AppColors.success,
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: _AiMetricChip(
                        label: 'Độ tin cậy ước tính',
                        value: '${latest.confidence}%',
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _AiMetricChip(
                        label: 'Thời gian suy luận',
                        value: '${latest.inferenceMs} ms',
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  latest.description,
                  style: const TextStyle(fontSize: 14, height: 1.45),
                ),
                if (latest.suggestions.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  const Text(
                    'Lời khuyên chăm sóc bể cá:',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 6),
                  ...latest.suggestions.map(
                    (sug) => Padding(
                      padding: const EdgeInsets.only(bottom: 5),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('• ', style: TextStyle(fontWeight: FontWeight.w800)),
                          Expanded(
                            child: Text(
                              sug,
                              style: const TextStyle(
                                fontSize: 13,
                                color: AppColors.textSecondary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ],

              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: hasKey
                    ? ElevatedButton.icon(
                        onPressed: _isRunningAi ? null : () => _runAi(context, ctrl),
                        icon: _isRunningAi
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Icon(Icons.auto_awesome_rounded),
                        label: Text(
                          _isRunningAi ? 'Đang phân tích...' : 'Kiểm tra nước bằng AI ngay',
                        ),
                      )
                    : OutlinedButton.icon(
                        onPressed: widget.onOpenSettings,
                        icon: const Icon(Icons.key_rounded),
                        label: const Text('Mở Cài đặt để nhập mã AI (API Key)'),
                      ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 16),

        // 2. Thông tin mô hình AI đang cấu hình (Trung thực 100%)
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
                'Thông tin mô hình AI',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 10),
              _infoRow('Tên mô hình (Model Name)', AiService.model),
              _infoRow(
                'Nhà cung cấp (Version)',
                AiService.provider == 'gemini' ? 'Google Gemini API' : 'Groq Cloud Inference',
              ),
              _infoRow('Trạng thái mô hình', hasKey ? 'Đã kết nối khóa API' : 'Chưa kích hoạt'),
              _infoRow('Độ chính xác (Accuracy)', 'Chưa có bộ dữ liệu kiểm định độc lập'),
              _infoRow('Tổng lượt phân tích đã chạy', '${records.length} lượt'),
            ],
          ),
        ),

        // 3. Biểu đồ thống kê kết quả nhận diện (chỉ hiển thị khi đã có dữ liệu thật)
        if (records.isNotEmpty) ...[
          const SizedBox(height: 16),
          _buildAiDistributionCard(records),
        ],

        const SizedBox(height: 16),

        // 4. Hỏi đáp trực tiếp bằng tiếng Việt đời thường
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
                'Hỏi đáp chăm sóc bể cá cùng AI',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 4),
              const Text(
                'Ví dụ: "Bao lâu nên thay nước một lần?", "Chỉ số TDS hiện tại có nuôi cá bảy màu được không?"',
                style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
              ),
              const SizedBox(height: 12),
              if (_chatLog.isNotEmpty)
                Container(
                  constraints: const BoxConstraints(maxHeight: 220),
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: AppColors.background,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: ListView.builder(
                    shrinkWrap: true,
                    itemCount: _chatLog.length,
                    itemBuilder: (_, idx) {
                      final m = _chatLog[idx];
                      return Align(
                        alignment:
                            m.isUser ? Alignment.centerRight : Alignment.centerLeft,
                        child: Container(
                          margin: const EdgeInsets.symmetric(vertical: 4),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 9,
                          ),
                          decoration: BoxDecoration(
                            color: m.isUser ? AppColors.primary : AppColors.surface,
                            borderRadius: BorderRadius.circular(12),
                            border: m.isUser
                                ? null
                                : Border.all(color: AppColors.border),
                          ),
                          child: Text(
                            m.text,
                            style: TextStyle(
                              fontSize: 13,
                              height: 1.4,
                              color: m.isUser ? Colors.white : AppColors.textMain,
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _chatCtrl,
                      decoration: const InputDecoration(
                        hintText: 'Nhập câu hỏi của bạn...',
                      ),
                      onSubmitted: (_) => _sendChat(ctrl),
                    ),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton(
                    onPressed: _isSendingChat ? null : () => _sendChat(ctrl),
                    child: Text(_isSendingChat ? '...' : 'Gửi'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildAiDistributionCard(List<AiPredictionRecord> records) {
    int normal = 0, attention = 0, warn = 0;
    for (final r in records) {
      final low = r.statusLabel.toLowerCase();
      if (low.contains('cảnh báo')) {
        warn++;
      } else if (low.contains('chú ý')) {
        attention++;
      } else {
        normal++;
      }
    }

    return Container(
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
            'Thống kê kết quả nhận diện theo thời gian',
            style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 14),
          SizedBox(
            height: 160,
            child: BarChart(
              BarChartData(
                borderData: FlBorderData(show: false),
                gridData: const FlGridData(show: false),
                titlesData: FlTitlesData(
                  topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  leftTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      reservedSize: 28,
                      getTitlesWidget: (v, _) => Text(
                        '${v.toInt()}',
                        style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
                      ),
                    ),
                  ),
                  bottomTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      getTitlesWidget: (v, _) {
                        const labels = ['Bình thường', 'Cần chú ý', 'Cảnh báo'];
                        final i = v.toInt();
                        if (i < 0 || i >= labels.length) return const SizedBox.shrink();
                        return Padding(
                          padding: const EdgeInsets.only(top: 6),
                          child: Text(
                            labels[i],
                            style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600),
                          ),
                        );
                      },
                    ),
                  ),
                ),
                barGroups: [
                  BarChartGroupData(x: 0, barRods: [
                    BarChartRodData(
                      toY: normal.toDouble(),
                      color: AppColors.success,
                      width: 28,
                      borderRadius: BorderRadius.circular(6),
                    )
                  ]),
                  BarChartGroupData(x: 1, barRods: [
                    BarChartRodData(
                      toY: attention.toDouble(),
                      color: AppColors.warning,
                      width: 28,
                      borderRadius: BorderRadius.circular(6),
                    )
                  ]),
                  BarChartGroupData(x: 2, barRods: [
                    BarChartRodData(
                      toY: warn.toDouble(),
                      color: AppColors.danger,
                      width: 28,
                      borderRadius: BorderRadius.circular(6),
                    )
                  ]),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PHẦN B: SCREEN 5 – DATA ANALYTICS (CÓ THANH TRƯỢT XEM LỊCH SỬ NGÀY)
  // ══════════════════════════════════════════════════════════════════════════
  Widget _buildDataAnalyticsTab(BuildContext context, AquariumController ctrl) {
    final allHistory = ctrl.history;
    final dayKeys = allHistory
        .map((e) => e.dayKey)
        .where((k) => k != 'unknown')
        .toSet()
        .toList()
      ..sort();

    if (dayKeys.isNotEmpty &&
        (_selectedDayKey == null || !dayKeys.contains(_selectedDayKey))) {
      _selectedDayKey = dayKeys.last;
    }

    final currentDayIdx =
        (_selectedDayKey != null && dayKeys.contains(_selectedDayKey))
            ? dayKeys.indexOf(_selectedDayKey!)
            : 0;

    final dayEntries = _selectedDayKey == null
        ? allHistory
        : allHistory.where((e) => e.dayKey == _selectedDayKey).toList();

    final pumpOnRatio = dayEntries.isEmpty
        ? 0
        : ((dayEntries.where((e) => e.pump).length / dayEntries.length) * 100)
            .round();
    final lightOnRatio = dayEntries.isEmpty
        ? 0
        : ((dayEntries.where((e) => e.light).length / dayEntries.length) * 100)
            .round();
    final warningCount = dayEntries
        .where((e) => e.tds > ctrl.state.tdsTh || e.turb > ctrl.state.turbTh)
        .length;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
      children: [
        // 1. Khung Thanh trượt chọn ngày xem lịch sử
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
                'Diễn biến chất lượng nước theo ngày',
                style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 4),
              const Text(
                'Kéo thanh trượt sang trái để xem lại lịch sử những ngày trước.',
                style: TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
              ),
              const SizedBox(height: 12),

              if (dayKeys.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 16),
                  child: Center(
                    child: Text(
                      'Chưa có dữ liệu lịch sử lưu trên hệ thống.',
                      style: TextStyle(color: AppColors.textSecondary),
                    ),
                  ),
                )
              else ...[
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    StatusPill.online('Ngày: ${_formatViDay(dayKeys[currentDayIdx])}'),
                    Text(
                      '${dayEntries.length} lần đo',
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w600,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ],
                ),
                Slider(
                  value: currentDayIdx.toDouble(),
                  min: 0,
                  max: (dayKeys.length - 1).clamp(0, 9999).toDouble(),
                  divisions: dayKeys.length > 1 ? dayKeys.length - 1 : null,
                  activeColor: AppColors.primary,
                  onChanged: dayKeys.length <= 1
                      ? null
                      : (val) {
                          setState(() {
                            _selectedDayKey = dayKeys[val.round()];
                          });
                        },
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      _formatViDay(dayKeys.first, short: true),
                      style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary),
                    ),
                    Text(
                      _formatViDay(dayKeys.last, short: true),
                      style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: _TopSegmentButton(
                        label: 'Lịch sử TDS (ppm)',
                        selected: _analyticsMetric == 'tds',
                        onTap: () => setState(() => _analyticsMetric = 'tds'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _TopSegmentButton(
                        label: 'Lịch sử Độ đục (%)',
                        selected: _analyticsMetric == 'turb',
                        onTap: () => setState(() => _analyticsMetric = 'turb'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                SizedBox(
                  height: 210,
                  child: _buildDayHistoryChart(
                    dayEntries,
                    isTds: _analyticsMetric == 'tds',
                  ),
                ),
              ],
            ],
          ),
        ),

        const SizedBox(height: 16),

        // 2. Thống kê hoạt động máy bơm, đèn & số lượng cảnh báo trong ngày đang chọn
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
                'Thống kê hoạt động trong ngày đang xem',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 14),
              _progressStatRow(
                label: 'Tỷ lệ thời gian Máy bơm lọc chạy',
                valueText: '$pumpOnRatio%',
                ratio: pumpOnRatio / 100.0,
                color: AppColors.primary,
              ),
              const SizedBox(height: 14),
              _progressStatRow(
                label: 'Tỷ lệ thời gian Đèn bể cá bật sáng',
                valueText: '$lightOnRatio%',
                ratio: lightOnRatio / 100.0,
                color: AppColors.warning,
              ),
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 14),
                child: Divider(height: 1),
              ),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Số lần nước vượt ngưỡng cảnh báo',
                    style: TextStyle(fontSize: 13.5, color: AppColors.textSecondary),
                  ),
                  Text(
                    '$warningCount lần',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w800,
                      color: warningCount > 0 ? AppColors.danger : AppColors.success,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildDayHistoryChart(List<HistoryEntry> entries, {required bool isTds}) {
    if (entries.isEmpty) {
      return const Center(child: Text('Không có mẫu đo trong ngày này.'));
    }
    var list = entries;
    if (entries.length > 80) {
      final step = (entries.length / 80).ceil();
      list = [
        for (int i = 0; i < entries.length; i += step) entries[i],
        if (entries.length % step != 1) entries.last,
      ];
    }

    final color = isTds ? AppColors.primary : AppColors.teal;
    final spots = list
        .asMap()
        .entries
        .map((e) => FlSpot(e.key.toDouble(), isTds ? e.value.tds : e.value.turb))
        .toList();

    return LineChart(
      LineChartData(
        minY: 0,
        gridData: FlGridData(
          show: true,
          drawVerticalLine: false,
          getDrawingHorizontalLine: (_) =>
              const FlLine(color: AppColors.border, strokeWidth: 1),
        ),
        borderData: FlBorderData(show: false),
        titlesData: FlTitlesData(
          topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          leftTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 42,
              getTitlesWidget: (v, _) => Text(
                '${v.round()}',
                style: const TextStyle(fontSize: 10.5, color: AppColors.textSecondary),
              ),
            ),
          ),
          bottomTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 26,
              interval: (list.length / 4).ceil().clamp(1, 9999).toDouble(),
              getTitlesWidget: (v, _) {
                final i = v.round();
                if (i < 0 || i >= list.length) return const SizedBox.shrink();
                final item = list[i];
                final txt = item.ts > 0
                    ? DateFormat('HH:mm').format(item.dateTime)
                    : (item.timeStr ?? '');
                return Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    txt,
                    style: const TextStyle(fontSize: 10, color: AppColors.textSecondary),
                  ),
                );
              },
            ),
          ),
        ),
        lineBarsData: [
          LineChartBarData(
            spots: spots,
            isCurved: true,
            color: color,
            barWidth: 2.4,
            dotData: const FlDotData(show: false),
            belowBarData: BarAreaData(
              show: true,
              color: color.withOpacity(0.1),
            ),
          ),
        ],
      ),
    );
  }

  String _formatViDay(String key, {bool short = false}) {
    final parts = key.split('-');
    if (parts.length != 3) return key;
    if (short) return '${parts[2]}/${parts[1]}';
    return '${parts[2]}/${parts[1]}/${parts[0]}';
  }

  Widget _progressStatRow({
    required String label,
    required String valueText,
    required double ratio,
    required Color color,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(label, style: const TextStyle(fontSize: 13.5)),
            Text(
              valueText,
              style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700),
            ),
          ],
        ),
        const SizedBox(height: 6),
        ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: LinearProgressIndicator(
            value: ratio.clamp(0.0, 1.0),
            minHeight: 8,
            backgroundColor: AppColors.subtleSurface,
            valueColor: AlwaysStoppedAnimation<Color>(color),
          ),
        ),
      ],
    );
  }

  Widget _infoRow(String k, String v) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(k, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary)),
          const SizedBox(width: 10),
          Flexible(
            child: Text(
              v,
              textAlign: TextAlign.right,
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _runAi(BuildContext context, AquariumController ctrl) async {
    setState(() => _isRunningAi = true);
    try {
      await ctrl.runAiAnalysis();
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(e.toString().replaceFirst('Exception: ', '')),
          backgroundColor: AppColors.danger,
        ),
      );
    } finally {
      if (mounted) setState(() => _isRunningAi = false);
    }
  }

  Future<void> _sendChat(AquariumController ctrl) async {
    final q = _chatCtrl.text.trim();
    if (q.isEmpty) return;
    _chatCtrl.clear();
    setState(() {
      _chatLog.add((isUser: true, text: q));
      _isSendingChat = true;
    });
    final reply = await AiService.askQuestion(q, ctrl.state);
    if (!mounted) return;
    setState(() {
      _chatLog.add((isUser: false, text: reply));
      _isSendingChat = false;
    });
  }
}

class _TopSegmentButton extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _TopSegmentButton({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 42,
      child: Material(
        color: selected ? AppColors.primary : AppColors.background,
        borderRadius: BorderRadius.circular(10),
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: onTap,
          child: Container(
            alignment: Alignment.center,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(10),
              border: Border.all(
                color: selected ? AppColors.primary : AppColors.border,
              ),
            ),
            child: Text(
              label,
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: selected ? Colors.white : AppColors.textMain,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _AiMetricChip extends StatelessWidget {
  final String label;
  final String value;

  const _AiMetricChip({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.background,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.border),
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
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
          ),
        ],
      ),
    );
  }
}

