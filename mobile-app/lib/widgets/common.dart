// lib/widgets/common.dart
// Bộ thành phần UI dùng chung — Thiết kế tối giản, nút lớn, chữ tiếng Việt rõ ràng dễ hiểu cho mọi lứa tuổi

import 'package:flutter/material.dart';
import '../models/aquarium_state.dart';
import '../theme.dart';

/// Nhãn trạng thái bo tròn có chấm màu rõ ràng (Online / Offline / Bình thường / Cảnh báo)
class StatusPill extends StatelessWidget {
  final String label;
  final Color textColor;
  final Color bgColor;
  final Color borderColor;
  final IconData? icon;

  const StatusPill({
    super.key,
    required this.label,
    required this.textColor,
    required this.bgColor,
    required this.borderColor,
    this.icon,
  });

  factory StatusPill.online(String text) => StatusPill(
        label: text,
        textColor: AppColors.success,
        bgColor: AppColors.successSoft,
        borderColor: AppColors.successBorder,
      );

  factory StatusPill.warning(String text) => StatusPill(
        label: text,
        textColor: AppColors.warningText,
        bgColor: AppColors.warningSoft,
        borderColor: AppColors.warningBorder,
      );

  factory StatusPill.danger(String text) => StatusPill(
        label: text,
        textColor: AppColors.danger,
        bgColor: AppColors.dangerSoft,
        borderColor: AppColors.dangerBorder,
      );

  factory StatusPill.neutral(String text) => StatusPill(
        label: text,
        textColor: AppColors.textSecondary,
        bgColor: AppColors.subtleSurface,
        borderColor: AppColors.border,
      );

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: bgColor,
        borderRadius: BorderRadius.circular(99),
        border: Border.all(color: borderColor),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 13, color: textColor),
            const SizedBox(width: 5),
          ] else ...[
            Container(
              width: 7,
              height: 7,
              decoration: BoxDecoration(color: textColor, shape: BoxShape.circle),
            ),
            const SizedBox(width: 6),
          ],
          Flexible(
            child: Text(
              label,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: textColor,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Thẻ hướng dẫn nhanh cho người mới sử dụng lần đầu (có thể ẩn đi)
class FriendlyGuideCard extends StatelessWidget {
  final String title;
  final String message;
  final VoidCallback onDismiss;

  const FriendlyGuideCard({
    super.key,
    required this.title,
    required this.message,
    required this.onDismiss,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.primarySoft,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.primaryBorder),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Padding(
            padding: EdgeInsets.only(top: 2),
            child: Icon(Icons.lightbulb_outline_rounded, color: AppColors.primary, size: 20),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.primaryDark,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  message,
                  style: const TextStyle(
                    fontSize: 12.5,
                    height: 1.4,
                    color: AppColors.textMain,
                  ),
                ),
              ],
            ),
          ),
          TextButton(
            onPressed: onDismiss,
            style: TextButton.styleFrom(
              minimumSize: const Size(52, 32),
              padding: const EdgeInsets.symmetric(horizontal: 8),
            ),
            child: const Text(
              'Đã hiểu',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }
}

/// Thẻ hiển thị chỉ số chất lượng nước thân thiện (Không hiển thị 0 giả khi mất dữ liệu)
class WaterMetricCard extends StatelessWidget {
  final String title;
  final String subtitle;
  final String? valueText;
  final String unit;
  final String thresholdText;
  final MetricLevel level;
  final String statusText;

  const WaterMetricCard({
    super.key,
    required this.title,
    required this.subtitle,
    required this.valueText,
    required this.unit,
    required this.thresholdText,
    required this.level,
    required this.statusText,
  });

  @override
  Widget build(BuildContext context) {
    Color accent;
    Color pillBg;
    Color pillBorder;

    switch (level) {
      case MetricLevel.normal:
        accent = AppColors.success;
        pillBg = AppColors.successSoft;
        pillBorder = AppColors.successBorder;
        break;
      case MetricLevel.attention:
        accent = AppColors.warningText;
        pillBg = AppColors.warningSoft;
        pillBorder = AppColors.warningBorder;
        break;
      case MetricLevel.warning:
        accent = AppColors.danger;
        pillBg = AppColors.dangerSoft;
        pillBorder = AppColors.dangerBorder;
        break;
      case MetricLevel.missing:
        accent = AppColors.textSecondary;
        pillBg = AppColors.subtleSurface;
        pillBorder = AppColors.border;
        break;
    }

    final borderHighlight =
        level == MetricLevel.warning ? AppColors.danger : AppColors.border;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: borderHighlight,
          width: level == MetricLevel.warning ? 1.5 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w700,
              color: AppColors.textMain,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            subtitle,
            style: const TextStyle(
              fontSize: 12,
              color: AppColors.textSecondary,
            ),
          ),
          const SizedBox(height: 14),
          if (valueText != null)
            Row(
              crossAxisAlignment: CrossAxisAlignment.baseline,
              textBaseline: TextBaseline.alphabetic,
              children: [
                Text(
                  valueText!,
                  style: TextStyle(
                    fontSize: 32,
                    fontWeight: FontWeight.w800,
                    color: level == MetricLevel.warning
                        ? AppColors.danger
                        : AppColors.textMain,
                    letterSpacing: -0.8,
                  ),
                ),
                const SizedBox(width: 5),
                Text(
                  unit,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppColors.textSecondary,
                  ),
                ),
              ],
            )
          else
            Container(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: const Text(
                'Mất dữ liệu',
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                  color: AppColors.textMuted,
                ),
              ),
            ),
          const SizedBox(height: 10),
          StatusPill(
            label: statusText,
            textColor: accent,
            bgColor: pillBg,
            borderColor: pillBorder,
          ),
          const SizedBox(height: 8),
          Text(
            'Mức an toàn cài đặt: $thresholdText',
            style: const TextStyle(
              fontSize: 12,
              color: AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}

/// Thẻ Điều khiển nhanh nút bấm lớn (Máy bơm / Đèn chiếu sáng) có khóa Offline & chờ xác nhận
class QuickControlCard extends StatelessWidget {
  final String title;
  final String helperText;
  final IconData icon;
  final bool isRunning;
  final String runningLabel;
  final String stoppedLabel;
  final int selectedMode;
  final List<String> modeLabels;
  final bool isLockedOffline;
  final bool isSending;
  final ValueChanged<int> onSelectMode;

  const QuickControlCard({
    super.key,
    required this.title,
    required this.helperText,
    required this.icon,
    required this.isRunning,
    required this.runningLabel,
    required this.stoppedLabel,
    required this.selectedMode,
    required this.modeLabels,
    required this.isLockedOffline,
    required this.isSending,
    required this.onSelectMode,
  });

  @override
  Widget build(BuildContext context) {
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
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: isRunning && !isLockedOffline
                      ? AppColors.primarySoft
                      : AppColors.subtleSurface,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  icon,
                  color: isRunning && !isLockedOffline
                      ? AppColors.primary
                      : AppColors.textSecondary,
                  size: 22,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: AppColors.textMain,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      helperText,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              if (isSending)
                const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2.2),
                )
              else if (isLockedOffline)
                StatusPill.neutral('TẠM KHÓA')
              else if (isRunning)
                StatusPill.online(runningLabel)
              else
                StatusPill.neutral(stoppedLabel),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: List.generate(modeLabels.length, (idx) {
              final isSelected = selectedMode == idx;
              final disabled = isLockedOffline || isSending;

              return Expanded(
                child: Padding(
                  padding: EdgeInsets.only(left: idx == 0 ? 0 : 8),
                  child: SizedBox(
                    height: 48,
                    child: Material(
                      color: isSelected
                          ? (disabled ? AppColors.subtleSurface : AppColors.primary)
                          : AppColors.background,
                      borderRadius: BorderRadius.circular(12),
                      child: InkWell(
                        onTap: disabled ? null : () => onSelectMode(idx),
                        borderRadius: BorderRadius.circular(12),
                        child: Container(
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: isSelected
                                  ? (disabled ? AppColors.border : AppColors.primary)
                                  : AppColors.border,
                            ),
                          ),
                          child: Text(
                            modeLabels[idx],
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                              color: disabled
                                  ? AppColors.textMuted
                                  : (isSelected ? Colors.white : AppColors.textMain),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              );
            }),
          ),
        ],
      ),
    );
  }
}

/// Hộp thoại xác nhận trước khi thực hiện thao tác quan trọng (Section 3.2 - Nguyên tắc 9)
Future<bool> showFriendlyConfirmDialog({
  required BuildContext context,
  required String title,
  required String message,
  String confirmLabel = 'Đồng ý thực hiện',
  String cancelLabel = 'Hủy bỏ',
  bool isDanger = false,
}) async {
  final res = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      backgroundColor: AppColors.surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      title: Text(
        title,
        style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
      ),
      content: Text(
        message,
        style: const TextStyle(
          fontSize: 14,
          height: 1.45,
          color: AppColors.textSecondary,
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(ctx).pop(false),
          child: Text(cancelLabel),
        ),
        ElevatedButton(
          style: isDanger
              ? ElevatedButton.styleFrom(backgroundColor: AppColors.danger)
              : null,
          onPressed: () => Navigator.of(ctx).pop(true),
          child: Text(confirmLabel),
        ),
      ],
    ),
  );
  return res == true;
}
