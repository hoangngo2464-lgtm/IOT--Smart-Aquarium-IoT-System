// lib/screens/overview_screen.dart
// Màn hình 1: TỔNG QUAN — Thiết kế trực quan để mọi người dùng nắm rõ tình trạng bể cá chỉ trong vài giây

import 'package:flutter/material.dart';
import '../services/aquarium_controller.dart';
import '../theme.dart';
import '../widgets/common.dart';

class OverviewScreen extends StatelessWidget {
  final VoidCallback onOpenEvents;
  final VoidCallback onOpenSettings;

  const OverviewScreen({
    super.key,
    required this.onOpenEvents,
    required this.onOpenSettings,
  });

  @override
  Widget build(BuildContext context) {
    final ctrl = AquariumScope.of(context);
    final s = ctrl.state;
    final espOnline = ctrl.isEspOnline;
    final fbOnline = ctrl.isFirebaseConnected;

    final allDevs = ctrl.devices;
    final totalDevs = allDevs.length;
    final onlineDevs = allDevs.where((d) => d.isOnline).length;
    final offlineDevs = totalDevs - onlineDevs;
    final warningDevs = allDevs.where((d) => d.hasWarning).length;

    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
          children: [
            // ── 5.1 HEADER & TRẠNG THÁI KẾT NỐI TÁCH BIỆT ──
            _buildHeader(context, ctrl, fbOnline, espOnline),

            const SizedBox(height: 14),

            // ── HƯỚNG DẪN LẦN ĐẦU CHO NGƯỜI MỚI DÙNG ──
            if (ctrl.showFirstTimeGuide)
              FriendlyGuideCard(
                title: 'Chào mừng bạn đến với BECA Smart Aquarium',
                message:
                    'Màn hình này cho biết nước bể cá có sạch không và giúp bạn bật/tắt Máy bơm, Đèn chỉ với một chạm. Màu xanh là an toàn, màu vàng cần chú ý, màu đỏ cần thay nước.',
                onDismiss: ctrl.dismissFirstTimeGuide,
              ),

            // ── CẢNH BÁO KHI MẤT KẾT NỐI HOẶC DỮ LIỆU CŨ (Section 15) ──
            if (ctrl.isInitialLoading)
              _buildNoticeBanner(
                color: AppColors.primary,
                bg: AppColors.primarySoft,
                border: AppColors.primaryBorder,
                icon: Icons.sync_rounded,
                title: 'Đang kết nối hệ thống...',
                subtitle: 'Đang tải thông tin mới nhất từ bể cá của bạn.',
              )
            else if (!fbOnline)
              _buildNoticeBanner(
                color: AppColors.danger,
                bg: AppColors.dangerSoft,
                border: AppColors.dangerBorder,
                icon: Icons.cloud_off_rounded,
                title: 'Điện thoại đang mất kết nối máy chủ (Firebase)',
                subtitle: 'Vui lòng kiểm tra Wi-Fi hoặc 4G trên điện thoại của bạn.',
              )
            else if (!espOnline)
              _buildNoticeBanner(
                color: AppColors.warningText,
                bg: AppColors.warningSoft,
                border: AppColors.warningBorder,
                icon: Icons.wifi_off_rounded,
                title: 'Thiết bị bể cá (ESP32) đang ngoại tuyến',
                subtitle:
                    'Lần nhận dữ liệu cuối: ${ctrl.lastSeenFormatted}. Các nút bật/tắt tạm khóa cho đến khi thiết bị có điện và Wi-Fi trở lại.',
              )
            else if (!s.sensorOk)
              _buildNoticeBanner(
                color: AppColors.danger,
                bg: AppColors.dangerSoft,
                border: AppColors.dangerBorder,
                icon: Icons.error_outline_rounded,
                title: 'Đầu đo nước đang gặp sự cố tín hiệu',
                subtitle: 'Vui lòng kiểm tra lại giắc cắm đầu đo đặt trong bể cá.',
              ),

            // ── 5.2 CHẤT LƯỢNG NƯỚC (KHU VỰC QUAN TRỌNG NHẤT) ──
            const _SectionHeading(
              title: 'Chất lượng nước trong bể',
              subtitle: 'Tự động đo và đánh giá liên tục từ bể cá',
            ),
            const SizedBox(height: 10),
            LayoutBuilder(
              builder: (context, constraints) {
                final isNarrow = constraints.maxWidth < 350;
                final tdsCard = WaterMetricCard(
                  title: 'TDS – Độ sạch nước',
                  subtitle: 'Tạp chất hòa tan',
                  valueText: (espOnline && s.hasValidTds)
                      ? '${s.tds!.round()}'
                      : null,
                  unit: 'ppm',
                  thresholdText: '${s.tdsTh.round()} ppm',
                  level: s.tdsLevel,
                  statusText: s.tdsStatusText,
                );

                final turbCard = WaterMetricCard(
                  title: 'Độ đục của nước',
                  subtitle: 'Độ trong quang học',
                  valueText: (espOnline && s.hasValidTurb)
                      ? '${s.turbidity!.round()}'
                      : null,
                  unit: '%',
                  thresholdText: '${s.turbTh.round()}%',
                  level: s.turbLevel,
                  statusText: s.turbStatusText,
                );

                if (isNarrow) {
                  return Column(
                    children: [
                      tdsCard,
                      const SizedBox(height: 12),
                      turbCard,
                    ],
                  );
                }
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(child: tdsCard),
                    const SizedBox(width: 12),
                    Expanded(child: turbCard),
                  ],
                );
              },
            ),

            // Nếu đang ngoại tuyến nhưng trên Firebase còn lưu mẫu đo cũ -> hiển thị chú thích rõ "Dữ liệu cũ"
            if (!espOnline && (s.tds != null || s.turbidity != null))
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  'Lưu ý: Số đo lưu lần cuối lúc ${ctrl.lastSeenFormatted} là TDS ${s.tds?.round() ?? "--"} ppm, Độ đục ${s.turbidity?.round() ?? "--"}% (Dữ liệu cũ, không phải thời gian thực).',
                  style: const TextStyle(
                    fontSize: 12,
                    fontStyle: FontStyle.italic,
                    color: AppColors.textSecondary,
                  ),
                ),
              ),

            const SizedBox(height: 22),

            // ── 5.3 QUICK CONTROL – ĐIỀU KHIỂN NHANH NÚT LỚN ──
            const _SectionHeading(
              title: 'Điều khiển nhanh thiết bị',
              subtitle: 'Bấm chọn chế độ, ứng dụng sẽ chờ mạch bể cá xác nhận',
            ),
            const SizedBox(height: 10),

            QuickControlCard(
              title: 'MÁY BƠM LỌC NƯỚC',
              helperText: s.controlMode == 0
                  ? 'Chế độ: Tự động chạy khi nước bẩn'
                  : (s.controlMode == 1 ? 'Chế độ: Đang bật thủ công' : 'Chế độ: Đang tắt thủ công'),
              icon: Icons.water_drop_outlined,
              isRunning: s.pumpStatus,
              runningLabel: 'ĐANG CHẠY',
              stoppedLabel: 'ĐANG TẮT',
              selectedMode: s.controlMode,
              modeLabels: const ['TỰ ĐỘNG', 'BẬT', 'TẮT'],
              isLockedOffline: !espOnline,
              isSending: ctrl.isSendingPump,
              onSelectMode: (mode) => _handlePumpCommand(context, ctrl, mode),
            ),

            const SizedBox(height: 12),

            QuickControlCard(
              title: 'ĐÈN CHIẾU SÁNG BỂ CÁ',
              helperText: s.lightMode == 0
                  ? 'Chế độ: Tự động bật ${s.onHour}:00 – ${s.offHour}:00'
                  : (s.lightMode == 1 ? 'Chế độ: Đang bật thủ công' : 'Chế độ: Đang tắt thủ công'),
              icon: Icons.lightbulb_outline_rounded,
              isRunning: s.lightStatus,
              runningLabel: 'ĐANG BẬT',
              stoppedLabel: 'ĐANG TẮT',
              selectedMode: s.lightMode,
              modeLabels: const ['THEO LỊCH', 'BẬT', 'TẮT'],
              isLockedOffline: !espOnline,
              isSending: ctrl.isSendingLight,
              onSelectMode: (mode) => _handleLightCommand(context, ctrl, mode),
            ),

            const SizedBox(height: 22),

            // ── 5.4 DEVICE STATUS – TỔNG QUAN THIẾT BỊ ──
            const _SectionHeading(
              title: 'Tình trạng kết nối thiết bị',
              subtitle: 'Tóm tắt toàn bộ đầu đo và công tắc trong bể cá',
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: _MiniDeviceStatTile(
                    label: 'Tổng thiết bị',
                    count: '$totalDevs',
                    color: AppColors.primary,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _MiniDeviceStatTile(
                    label: 'Đang Online',
                    count: '$onlineDevs',
                    color: AppColors.success,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _MiniDeviceStatTile(
                    label: 'Ngoại tuyến',
                    count: '$offlineDevs',
                    color: offlineDevs > 0 ? AppColors.danger : AppColors.textSecondary,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _MiniDeviceStatTile(
                    label: 'Cảnh báo',
                    count: '$warningDevs',
                    color: warningDevs > 0 ? AppColors.warningText : AppColors.textSecondary,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHeader(
    BuildContext context,
    AquariumController ctrl,
    bool fbOnline,
    bool espOnline,
  ) {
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
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: AppColors.textMain,
                  borderRadius: BorderRadius.circular(10),
                ),
                alignment: Alignment.center,
                child: const Text(
                  'BC',
                  style: TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w800,
                    fontSize: 15,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'BECA Smart Aquarium',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: AppColors.textMain,
                      ),
                    ),
                    Text(
                      ctrl.systemName,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12.5,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              // Nút Thông báo
              IconButton(
                onPressed: onOpenEvents,
                tooltip: 'Thông báo & Nhật ký',
                icon: Badge(
                  isLabelVisible: ctrl.unreadWarningCount > 0,
                  label: Text('${ctrl.unreadWarningCount}'),
                  child: const Icon(Icons.notifications_none_rounded),
                ),
              ),
              // Nút Cài đặt & Tài khoản
              IconButton(
                onPressed: onOpenSettings,
                tooltip: 'Cài đặt hệ thống',
                icon: const Icon(Icons.settings_outlined),
              ),
            ],
          ),
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 12),
            child: Divider(height: 1),
          ),
          // Phân biệt rõ trạng thái Firebase và trạng thái ESP32
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              fbOnline
                  ? StatusPill.online('Firebase: Đã kết nối')
                  : StatusPill.danger('Firebase: Mất kết nối'),
              espOnline
                  ? StatusPill.online('ESP32: Đang hoạt động')
                  : StatusPill.warning('ESP32: Đang ngoại tuyến'),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildNoticeBanner({
    required Color color,
    required Color bg,
    required Color border,
    required IconData icon,
    required String title,
    required String subtitle,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: color, size: 22),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    color: color,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  subtitle,
                  style: const TextStyle(
                    fontSize: 12.5,
                    height: 1.4,
                    color: AppColors.textMain,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _handlePumpCommand(
    BuildContext context,
    AquariumController ctrl,
    int mode,
  ) async {
    // Xác nhận nếu người dùng chủ động TẮT hẳn máy bơm lọc thủ công
    if (mode == 2) {
      final ok = await showFriendlyConfirmDialog(
        context: context,
        title: 'Xác nhận tắt máy bơm lọc?',
        message:
            'Khi chọn TẮT, máy bơm sẽ ngừng lọc nước ngay cả khi nước trong bể bị đục cho tới khi bạn bật lại hoặc chuyển về Tự động.',
        confirmLabel: 'Tắt máy bơm',
      );
      if (!ok) return;
    }

    final res = await ctrl.sendPumpMode(mode);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(res.message),
        backgroundColor: res.success ? AppColors.textMain : AppColors.danger,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _handleLightCommand(
    BuildContext context,
    AquariumController ctrl,
    int mode,
  ) async {
    final res = await ctrl.sendLightMode(mode);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(res.message),
        backgroundColor: res.success ? AppColors.textMain : AppColors.danger,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }
}

class _SectionHeading extends StatelessWidget {
  final String title;
  final String subtitle;

  const _SectionHeading({required this.title, required this.subtitle});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: const TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w700,
            color: AppColors.textMain,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          subtitle,
          style: const TextStyle(
            fontSize: 12.5,
            color: AppColors.textSecondary,
          ),
        ),
      ],
    );
  }
}

class _MiniDeviceStatTile extends StatelessWidget {
  final String label;
  final String count;
  final Color color;

  const _MiniDeviceStatTile({
    required this.label,
    required this.count,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        children: [
          Text(
            count,
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w800,
              color: color,
            ),
          ),
          const SizedBox(height: 3),
          Text(
            label,
            textAlign: TextAlign.center,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w500,
              color: AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}
