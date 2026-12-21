// lib/screens/ota_screen.dart
// Màn hình 11: CẬP NHẬT PHẦN MỀM OTA — Kết nối trực tiếp cơ chế OTA thực tế của ESP32 trên Firebase

import 'package:flutter/material.dart';
import '../services/aquarium_controller.dart';
import '../theme.dart';
import '../widgets/common.dart';

class OtaScreen extends StatefulWidget {
  const OtaScreen({super.key});

  @override
  State<OtaScreen> createState() => _OtaScreenState();
}

class _OtaScreenState extends State<OtaScreen> {
  static const String _defaultGithubBinUrl =
      'https://raw.githubusercontent.com/hoangngo2464-lgtm/IOT--Smart-Aquarium-IoT-System/main/beca_4.0.3.ino.bin';

  final _versionCtrl = TextEditingController();
  final _urlCtrl = TextEditingController();
  final _noteCtrl = TextEditingController();

  bool _checkedUpdate = false;
  bool _isSubmitting = false;

  @override
  void dispose() {
    _versionCtrl.dispose();
    _urlCtrl.dispose();
    _noteCtrl.dispose();
    super.dispose();
  }

  String _bumpPatchVersion(String current) {
    final clean = current.replaceFirst(RegExp(r'^[vV]'), '').trim();
    final parts = clean.split('.');
    if (parts.length == 3) {
      final p2 = int.tryParse(parts[2]);
      if (p2 != null) return '${parts[0]}.${parts[1]}.${p2 + 1}';
    }
    return '4.0.7';
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = AquariumScope.of(context);
    final s = ctrl.state;
    final cleanCurrent = s.otaVersion.replaceFirst(RegExp(r'^[vV]'), '');
    final hasQueued = s.otaUrl.trim().isNotEmpty;

    String otaStateText;
    StatusPill otaBadge;
    if (s.otaStatus == 1 || (hasQueued && s.otaProgress > 0 && s.otaProgress < 100)) {
      otaStateText = 'Đang tải và nạp phần mềm (${s.otaProgress}%)';
      otaBadge = StatusPill.warning('Đang cập nhật');
    } else if (s.otaStatus == 2) {
      otaStateText = 'Đã cập nhật thành công lên bản mới nhất';
      otaBadge = StatusPill.online('Hoàn tất');
    } else if (s.otaStatus == 3) {
      otaStateText = 'Cập nhật thất bại — Kiểm tra lại đường dẫn .bin';
      otaBadge = StatusPill.danger('Gặp lỗi');
    } else if (hasQueued) {
      otaStateText = 'Đang chờ mạch ESP32 nhận lệnh từ máy chủ';
      otaBadge = StatusPill.warning('Đang chờ mạch');
    } else {
      otaStateText = 'Phiên bản trên mạch đang ổn định';
      otaBadge = StatusPill.online('Đã cập nhật');
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Cập nhật phần mềm (OTA)'),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
        children: [
          // 1. Thẻ trạng thái Firmware hiện tại
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.primaryBorder, width: 1.4),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'Phần mềm hiện tại trên bể cá',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: AppColors.textSecondary,
                      ),
                    ),
                    otaBadge,
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  'v$cleanCurrent',
                  style: const TextStyle(
                    fontSize: 30,
                    fontWeight: FontWeight.w800,
                    color: AppColors.primary,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'Trạng thái: $otaStateText',
                  style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 4),
                Text(
                  'Lần kết nối thiết bị gần nhất: ${ctrl.lastSeenFormatted} • Tổng số lần nâng cấp: ${s.otaUpdateCount}',
                  style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                ),
                const SizedBox(height: 14),
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: LinearProgressIndicator(
                    value: (s.otaProgress.clamp(0, 100)) / 100.0,
                    minHeight: 10,
                    backgroundColor: AppColors.subtleSurface,
                    valueColor: AlwaysStoppedAnimation<Color>(
                      s.otaStatus == 3 ? AppColors.danger : AppColors.primary,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () {
                          setState(() {
                            _checkedUpdate = true;
                            if (_versionCtrl.text.trim().isEmpty) {
                              _versionCtrl.text = _bumpPatchVersion(cleanCurrent);
                            }
                            if (_urlCtrl.text.trim().isEmpty) {
                              _urlCtrl.text = _defaultGithubBinUrl;
                            }
                            if (_noteCtrl.text.trim().isEmpty) {
                              _noteCtrl.text = 'Bản cập nhật phần mềm từ kho GitHub chính thức';
                            }
                          });
                        },
                        icon: const Icon(Icons.search_rounded, size: 18),
                        label: const Text('Kiểm tra cập nhật'),
                      ),
                    ),
                    if (hasQueued) ...[
                      const SizedBox(width: 8),
                      OutlinedButton(
                        onPressed: () async {
                          await ctrl.cancelPendingOta();
                          if (!context.mounted) return;
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Đã hủy lệnh cập nhật đang chờ.')),
                          );
                        },
                        child: const Text('Hủy chờ'),
                      ),
                    ],
                  ],
                ),
              ],
            ),
          ),

          const SizedBox(height: 16),

          // 2. Khu vực cấu hình và kích hoạt cập nhật thực tế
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
                Text(
                  _checkedUpdate
                      ? 'Phát hành / Cài đặt phiên bản mới'
                      : 'Nâng cấp phần mềm qua Wi-Fi',
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Thiết bị bể cá sẽ tự tải gói phần mềm (.bin) qua mạng Wi-Fi mà không cần tháo mạch hay cắm dây vào máy tính.',
                  style: TextStyle(fontSize: 12.5, height: 1.4, color: AppColors.textSecondary),
                ),
                const SizedBox(height: 16),

                const Text(
                  'Số phiên bản mới',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 6),
                TextField(
                  controller: _versionCtrl,
                  decoration: InputDecoration(
                    hintText: 'Ví dụ: ${_bumpPatchVersion(cleanCurrent)}',
                  ),
                ),

                const SizedBox(height: 14),
                const Text(
                  'Đường dẫn tải phần mềm (.bin HTTPS)',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 6),
                TextField(
                  controller: _urlCtrl,
                  decoration: const InputDecoration(
                    hintText: 'https://raw.githubusercontent.com/.../beca_4.0.3.ino.bin',
                  ),
                ),

                const SizedBox(height: 14),
                const Text(
                  'Ghi chú bản cập nhật',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 6),
                TextField(
                  controller: _noteCtrl,
                  decoration: const InputDecoration(
                    hintText: 'Ví dụ: Tối ưu độ ổn định cảm biến nước',
                  ),
                ),

                const SizedBox(height: 18),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    onPressed: _isSubmitting ? null : () => _confirmAndStartOta(context, ctrl),
                    icon: _isSubmitting
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Icon(Icons.cloud_download_outlined),
                    label: Text(_isSubmitting ? 'Đang gửi lệnh...' : 'Cập nhật ngay'),
                  ),
                ),

                const SizedBox(height: 12),
                const Text(
                  'Lưu ý an toàn: Không rút điện của bể cá trong khoảng 1–2 phút khi thiết bị đang nạp phần mềm mới.',
                  style: TextStyle(fontSize: 12, color: AppColors.warningText),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _confirmAndStartOta(
    BuildContext context,
    AquariumController ctrl,
  ) async {
    final ver = _versionCtrl.text.trim();
    final url = _urlCtrl.text.trim();

    if (ver.isEmpty || url.isEmpty || !url.startsWith('http')) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Vui lòng bấm "Kiểm tra cập nhật" hoặc nhập đầy đủ phiên bản và đường dẫn HTTPS hợp lệ.'),
          backgroundColor: AppColors.danger,
        ),
      );
      return;
    }

    final confirmed = await showFriendlyConfirmDialog(
      context: context,
      title: 'Xác nhận cập nhật phần mềm v$ver?',
      message: ctrl.isEspOnline
          ? 'Thiết bị bể cá đang trực tuyến và sẽ bắt đầu tải bản cập nhật ngay sau khi bạn đồng ý. Vui lòng giữ nguyên nguồn điện bể cá.'
          : 'Thiết bị bể cá hiện đang ngoại tuyến. Yêu cầu cập nhật sẽ được lưu trên máy chủ Firebase và tự động chạy khi thiết bị có mạng trở lại.',
      confirmLabel: 'Đồng ý cập nhật',
    );
    if (!confirmed) return;

    setState(() => _isSubmitting = true);
    final res = await ctrl.startOtaUpdate(
      version: ver,
      url: url,
      note: _noteCtrl.text.trim(),
    );
    if (!context.mounted) return;
    setState(() => _isSubmitting = false);

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(res.message),
        backgroundColor: res.success ? AppColors.textMain : AppColors.danger,
      ),
    );
  }
}
