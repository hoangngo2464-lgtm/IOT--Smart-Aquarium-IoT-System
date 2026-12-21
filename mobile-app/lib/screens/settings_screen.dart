// lib/screens/settings_screen.dart
// Màn hình 7: CÀI ĐẶT HỆ THỐNG — Giải thích dễ hiểu, kiểm tra đầu vào & xác nhận trước khi đồng bộ Firebase

import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../services/aquarium_controller.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'ota_screen.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  final _userNameCtrl = TextEditingController();
  final _sysNameCtrl = TextEditingController();
  final _tdsThCtrl = TextEditingController();
  final _turbThCtrl = TextEditingController();
  final _aiKeyCtrl = TextEditingController();

  int _onHour = 7;
  int _offHour = 22;
  int _refreshSec = 2;
  bool _notifEnabled = true;

  String _aiProvider = 'groq';
  String _aiModel = AiService.defaultGroqModel;

  bool _hydrated = false;
  bool _savingThresholds = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_hydrated) {
      final ctrl = AquariumScope.of(context);
      final s = ctrl.state;
      _userNameCtrl.text = ctrl.userName;
      _sysNameCtrl.text = ctrl.systemName;
      _tdsThCtrl.text = '${s.tdsTh.round()}';
      _turbThCtrl.text = '${s.turbTh.round()}';
      _onHour = s.onHour.clamp(0, 23);
      _offHour = s.offHour.clamp(0, 23);
      _refreshSec = ctrl.refreshSeconds;
      _notifEnabled = ctrl.notificationsEnabled;

      _aiProvider = AiService.provider;
      _aiModel = AiService.model;
      _aiKeyCtrl.text = AiService.apiKey;
      _hydrated = true;
    }
  }

  @override
  void dispose() {
    _userNameCtrl.dispose();
    _sysNameCtrl.dispose();
    _tdsThCtrl.dispose();
    _turbThCtrl.dispose();
    _aiKeyCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = AquariumScope.of(context);
    final models =
        _aiProvider == 'gemini' ? AiService.geminiModels : AiService.groqModels;
    if (!models.contains(_aiModel)) {
      _aiModel = models.first;
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Cài đặt & Tài khoản'),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 32),
        children: [
          // 1. CÀI ĐẶT NGƯỠNG CẢM BIẾN & LỊCH BẬT TẮT ĐÈN (ĐỒNG BỘ FIREBASE /config)
          _SettingsCard(
            title: 'Ngưỡng nước an toàn & Lịch đèn',
            description:
                'Khi chỉ số nước vượt mức này, ứng dụng sẽ gửi cảnh báo và máy bơm (ở chế độ Tự động) sẽ tự bật để lọc nước.',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Ngưỡng TDS (ppm)',
                            style: TextStyle(
                                fontSize: 13, fontWeight: FontWeight.w600),
                          ),
                          const SizedBox(height: 6),
                          TextField(
                            controller: _tdsThCtrl,
                            keyboardType: TextInputType.number,
                            decoration:
                                const InputDecoration(hintText: '50 – 1000'),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Ngưỡng Độ đục (%)',
                            style: TextStyle(
                                fontSize: 13, fontWeight: FontWeight.w600),
                          ),
                          const SizedBox(height: 6),
                          TextField(
                            controller: _turbThCtrl,
                            keyboardType: TextInputType.number,
                            decoration:
                                const InputDecoration(hintText: '5 – 100'),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                const Text(
                  'Khung giờ bật đèn tự động hàng ngày',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<int>(
                        value: _onHour,
                        decoration: const InputDecoration(labelText: 'Giờ bật'),
                        items: List.generate(
                          24,
                          (h) =>
                              DropdownMenuItem(value: h, child: Text('$h:00')),
                        ),
                        onChanged: (v) => setState(() => _onHour = v ?? 7),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: DropdownButtonFormField<int>(
                        value: _offHour,
                        decoration: const InputDecoration(labelText: 'Giờ tắt'),
                        items: List.generate(
                          24,
                          (h) =>
                              DropdownMenuItem(value: h, child: Text('$h:00')),
                        ),
                        onChanged: (v) => setState(() => _offHour = v ?? 22),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: _savingThresholds
                        ? null
                        : () => _validateConfirmAndSaveHardware(context, ctrl),
                    child: Text(
                      _savingThresholds
                          ? 'Đang đồng bộ lên hệ thống...'
                          : 'Lưu ngưỡng & lịch chiếu sáng',
                    ),
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 16),

          // 2. THÔNG TIN NGƯỜI DÙNG, THÔNG BÁO & CHU KỲ CẬP NHẬT
          _SettingsCard(
            title: 'Người dùng, Thông báo & Tần suất',
            description:
                'Tùy chỉnh tên hiển thị của bể cá và bật/tắt thông báo nhắc nhở trên điện thoại khi có sự cố.',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Tên người quản lý',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 6),
                TextField(controller: _userNameCtrl),
                const SizedBox(height: 12),
                const Text(
                  'Tên gọi bể cá',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 6),
                TextField(controller: _sysNameCtrl),
                const SizedBox(height: 12),
                DropdownButtonFormField<int>(
                  value: [2, 5, 10].contains(_refreshSec) ? _refreshSec : 2,
                  decoration: const InputDecoration(
                    labelText: 'Chu kỳ cập nhật dữ liệu cảm biến',
                  ),
                  items: const [
                    DropdownMenuItem(
                        value: 2, child: Text('2 giây (Nhanh nhất)')),
                    DropdownMenuItem(
                        value: 5, child: Text('5 giây (Tiết kiệm pin)')),
                    DropdownMenuItem(value: 10, child: Text('10 giây')),
                  ],
                  onChanged: (v) => setState(() => _refreshSec = v ?? 2),
                ),
                const SizedBox(height: 8),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text(
                    'Nhận thông báo cảnh báo trên điện thoại',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                  ),
                  subtitle: const Text(
                    'Báo ngay khi nước đục, TDS cao hoặc bể cá mất mạng Wi-Fi.',
                    style: TextStyle(
                        fontSize: 12.5, color: AppColors.textSecondary),
                  ),
                  value: _notifEnabled,
                  activeColor: AppColors.primary,
                  onChanged: (v) => setState(() => _notifEnabled = v),
                ),
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: () async {
                      await ctrl.saveAppPreferences(
                        userName: _userNameCtrl.text,
                        systemName: _sysNameCtrl.text,
                        notificationsEnabled: _notifEnabled,
                        refreshSeconds: _refreshSec,
                      );
                      if (!context.mounted) return;
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text(
                              'Đã lưu thông tin cá nhân và cài đặt thông báo.'),
                        ),
                      );
                    },
                    child: const Text('Lưu cài đặt ứng dụng'),
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 16),

          // 3. CẤU HÌNH TRỢ LÝ AI (KHÔNG LƯU KHÓA CỨNG TRONG CODE)
          _SettingsCard(
            title: 'Kết nối Trợ lý Trí tuệ nhân tạo (AI)',
            description:
                'Dùng để phân tích chất lượng nước và trả lời câu hỏi chăm sóc cá. Mã khóa chỉ lưu riêng trên điện thoại của bạn.',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                DropdownButtonFormField<String>(
                  value: _aiProvider,
                  decoration: const InputDecoration(labelText: 'Nền tảng AI'),
                  items: const [
                    DropdownMenuItem(value: 'groq', child: Text('Groq Cloud')),
                    DropdownMenuItem(
                        value: 'gemini', child: Text('Google Gemini')),
                  ],
                  onChanged: (v) {
                    if (v == null) return;
                    setState(() {
                      _aiProvider = v;
                      _aiModel = v == 'gemini'
                          ? AiService.geminiModels.first
                          : AiService.groqModels.first;
                    });
                  },
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  value: _aiModel,
                  decoration:
                      const InputDecoration(labelText: 'Phiên bản mô hình'),
                  items: models
                      .map((m) => DropdownMenuItem(value: m, child: Text(m)))
                      .toList(),
                  onChanged: (v) =>
                      setState(() => _aiModel = v ?? models.first),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _aiKeyCtrl,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Mã kết nối API Key',
                    hintText: 'Nhập mã gsk_... hoặc AIza...',
                  ),
                ),
                const SizedBox(height: 14),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    onPressed: () async {
                      await AiService.save(
                        key: _aiKeyCtrl.text,
                        selectedProvider: _aiProvider,
                        selectedModel: _aiModel,
                      );
                      if (!context.mounted) return;
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                            content: Text('Đã lưu cấu hình Trợ lý AI.')),
                      );
                    },
                    child: const Text('Lưu khóa kết nối AI'),
                  ),
                ),
              ],
            ),
          ),

          const SizedBox(height: 16),

          // 4. THÔNG TIN PHIÊN BẢN & TIỆN ÍCH HỆ THỐNG
          _SettingsCard(
            title: 'Thông tin ứng dụng & Phần mềm bể cá',
            description:
                'Kiểm tra phiên bản ứng dụng và mở trình nâng cấp mạch từ xa.',
            child: Column(
              children: [
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.system_update_alt_rounded,
                      color: AppColors.primary),
                  title: const Text(
                    'Cập nhật phần mềm mạch bể cá (OTA)',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                  ),
                  subtitle: Text(
                    'Phiên bản mạch hiện tại: v${ctrl.state.otaVersion.replaceFirst(RegExp(r"^[vV]"), "")}',
                    style: const TextStyle(fontSize: 12.5),
                  ),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => const OtaScreen()),
                    );
                  },
                ),
                const Divider(height: 1),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.help_outline_rounded,
                      color: AppColors.primary),
                  title: const Text(
                    'Hiển thị lại hướng dẫn sử dụng nhanh',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                  ),
                  subtitle: const Text(
                    'Mở lại thẻ giải thích màu sắc ở màn hình Tổng quan',
                    style: TextStyle(fontSize: 12.5),
                  ),
                  onTap: () async {
                    await ctrl.resetFirstTimeGuide();
                    if (!context.mounted) return;
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(
                        content: Text(
                            'Đã bật lại thẻ hướng dẫn ở màn hình Tổng quan.'),
                      ),
                    );
                  },
                ),
                const Divider(height: 1),
                const ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.verified_outlined,
                      color: AppColors.textSecondary),
                  title: Text(
                    'Phiên bản ứng dụng',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                  ),
                  subtitle: Text(
                    'BECA Smart Aquarium v5.0.0 (Đồng bộ BECA Console v5.0)',
                    style: TextStyle(fontSize: 12.5),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _validateConfirmAndSaveHardware(
    BuildContext context,
    AquariumController ctrl,
  ) async {
    final tdsVal = double.tryParse(_tdsThCtrl.text.trim());
    final turbVal = double.tryParse(_turbThCtrl.text.trim());

    if (tdsVal == null || tdsVal < 50 || tdsVal > 1500) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
              'Ngưỡng TDS không hợp lệ. Vui lòng nhập số từ 50 đến 1500 ppm.'),
          backgroundColor: AppColors.danger,
        ),
      );
      return;
    }
    if (turbVal == null || turbVal < 5 || turbVal > 100) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
              'Ngưỡng Độ đục không hợp lệ. Vui lòng nhập số từ 5% đến 100%.'),
          backgroundColor: AppColors.danger,
        ),
      );
      return;
    }

    final ok = await showFriendlyConfirmDialog(
      context: context,
      title: 'Xác nhận lưu cấu hình mới?',
      message:
          'Hệ thống sẽ áp dụng ngưỡng cảnh báo mới:\n• TDS tối đa: ${tdsVal.round()} ppm\n• Độ đục tối đa: ${turbVal.round()}%\n• Lịch đèn tự động: $_onHour:00 đến $_offHour:00',
      confirmLabel: 'Lưu lên hệ thống',
    );
    if (!ok) return;

    setState(() => _savingThresholds = true);
    final res = await ctrl.saveThresholdsAndSchedule(
      tdsTh: tdsVal,
      turbTh: turbVal,
      onHour: _onHour,
      offHour: _offHour,
    );
    if (!context.mounted) return;
    setState(() => _savingThresholds = false);

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(res.message),
        backgroundColor: res.success ? AppColors.textMain : AppColors.danger,
      ),
    );
  }
}

class _SettingsCard extends StatelessWidget {
  final String title;
  final String description;
  final Widget child;

  const _SettingsCard({
    required this.title,
    required this.description,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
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
            title,
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 4),
          Text(
            description,
            style: const TextStyle(
              fontSize: 12.5,
              height: 1.4,
              color: AppColors.textSecondary,
            ),
          ),
          const SizedBox(height: 16),
          child,
        ],
      ),
    );
  }
}
