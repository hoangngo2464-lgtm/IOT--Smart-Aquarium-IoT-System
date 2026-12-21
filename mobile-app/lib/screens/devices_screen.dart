// lib/screens/devices_screen.dart
// Màn hình 2: QUẢN LÝ THIẾT BỊ — Tìm kiếm, lọc trạng thái, xem chi tiết thiết bị & cập nhật phần mềm OTA

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../models/aquarium_state.dart';
import '../services/aquarium_controller.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'ota_screen.dart';

class DevicesScreen extends StatefulWidget {
  const DevicesScreen({super.key});

  @override
  State<DevicesScreen> createState() => _DevicesScreenState();
}

class _DevicesScreenState extends State<DevicesScreen> {
  String _searchQuery = '';
  String _filter = 'all'; // all | online | offline

  @override
  Widget build(BuildContext context) {
    final ctrl = AquariumScope.of(context);
    final s = ctrl.state;
    final cleanVer = s.otaVersion.replaceFirst(RegExp(r'^[vV]'), '');

    final filtered = ctrl.devices.where((d) {
      if (_filter == 'online' && !d.isOnline) return false;
      if (_filter == 'offline' && d.isOnline && !d.hasWarning) return false;
      if (_searchQuery.isNotEmpty) {
        final q = _searchQuery.toLowerCase();
        if (!d.friendlyName.toLowerCase().contains(q) &&
            !d.id.toLowerCase().contains(q) &&
            !d.technicalRole.toLowerCase().contains(q)) {
          return false;
        }
      }
      return true;
    }).toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Thiết bị trong bể cá'),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
        children: [
          // ── THẺ NỔI BẬT: CẬP NHẬT PHẦN MỀM OTA ──
          InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: () {
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const OtaScreen()),
              );
            },
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.primarySoft,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppColors.primaryBorder, width: 1.4),
              ),
              child: Row(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: AppColors.primary,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Icon(Icons.system_update_alt_rounded, color: Colors.white),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Cập nhật phần mềm bể cá (OTA)',
                          style: TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textMain,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          'Phiên bản hiện tại: v$cleanVer • Bấm để kiểm tra & nâng cấp từ xa',
                          style: const TextStyle(
                            fontSize: 12.5,
                            color: AppColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const Icon(Icons.chevron_right_rounded, color: AppColors.primary),
                ],
              ),
            ),
          ),

          const SizedBox(height: 16),

          // ── Ô TÌM KIẾM & BỘ LỌC ──
          TextField(
            decoration: const InputDecoration(
              hintText: 'Tìm theo tên thiết bị hoặc mã...',
              prefixIcon: Icon(Icons.search_rounded, size: 20),
            ),
            onChanged: (v) => setState(() => _searchQuery = v.trim()),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            children: [
              _buildFilterChip('all', 'Tất cả (${ctrl.devices.length})'),
              _buildFilterChip(
                'online',
                'Đang hoạt động (${ctrl.devices.where((d) => d.isOnline).length})',
              ),
              _buildFilterChip(
                'offline',
                'Ngoại tuyến / Cảnh báo (${ctrl.devices.where((d) => !d.isOnline || d.hasWarning).length})',
              ),
            ],
          ),

          const SizedBox(height: 14),

          if (filtered.isEmpty)
            Container(
              padding: const EdgeInsets.all(28),
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppColors.border),
              ),
              child: const Center(
                child: Text(
                  'Không tìm thấy thiết bị nào phù hợp.',
                  style: TextStyle(color: AppColors.textSecondary),
                ),
              ),
            )
          else
            ...filtered.map((dev) => _DeviceCardItem(
                  device: dev,
                  onTap: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => DeviceDetailScreen(deviceId: dev.id),
                      ),
                    );
                  },
                )),
        ],
      ),
    );
  }

  Widget _buildFilterChip(String key, String label) {
    final selected = _filter == key;
    return ChoiceChip(
      label: Text(label),
      selected: selected,
      selectedColor: AppColors.primarySoft,
      backgroundColor: AppColors.surface,
      labelStyle: TextStyle(
        fontSize: 12.5,
        fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
        color: selected ? AppColors.primary : AppColors.textSecondary,
      ),
      side: BorderSide(
        color: selected ? AppColors.primaryBorder : AppColors.border,
      ),
      onSelected: (_) => setState(() => _filter = key),
    );
  }
}

class _DeviceCardItem extends StatelessWidget {
  final DeviceInfoItem device;
  final VoidCallback onTap;

  const _DeviceCardItem({required this.device, required this.onTap});

  IconData _iconFor(String id) {
    switch (id) {
      case 'ESP32-MAIN':
        return Icons.memory_rounded;
      case 'SENSOR-TDS':
        return Icons.science_outlined;
      case 'SENSOR-TURB':
        return Icons.opacity_rounded;
      case 'ACT-PUMP':
        return Icons.water_drop_outlined;
      case 'ACT-LIGHT':
        return Icons.lightbulb_outline_rounded;
      default:
        return Icons.devices_other_rounded;
    }
  }

  @override
  Widget build(BuildContext context) {
    StatusPill badge;
    if (!device.isOnline) {
      badge = StatusPill.danger('Ngoại tuyến');
    } else if (device.hasWarning) {
      badge = StatusPill.warning('Cảnh báo');
    } else {
      badge = StatusPill.online('Đang kết nối');
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      child: Material(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: device.hasWarning ? AppColors.warning : AppColors.border,
              ),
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
                        color: AppColors.subtleSurface,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(_iconFor(device.id), color: AppColors.primary, size: 22),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            device.friendlyName,
                            style: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                              color: AppColors.textMain,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            'Mã: ${device.id} • ${device.technicalRole}',
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppColors.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    badge,
                  ],
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Divider(height: 1),
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Text(
                        'Trạng thái: ${device.activeStateText}',
                        style: const TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                          color: AppColors.textMain,
                        ),
                      ),
                    ),
                    Text(
                      'Cập nhật: ${device.lastUpdatedText}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Trang Chi tiết thiết bị (Section 6)
class DeviceDetailScreen extends StatelessWidget {
  final String deviceId;

  const DeviceDetailScreen({super.key, required this.deviceId});

  @override
  Widget build(BuildContext context) {
    final ctrl = AquariumScope.of(context);
    final dev = ctrl.devices.firstWhere(
      (d) => d.id == deviceId,
      orElse: () => ctrl.devices.first,
    );
    final s = ctrl.state;
    final espOnline = ctrl.isEspOnline;

    final relatedEvents = ctrl.events.where((e) {
      if (deviceId == 'ACT-PUMP') return e.eventType == 'Pump Control';
      if (deviceId == 'ACT-LIGHT') return e.eventType == 'Light Control';
      if (deviceId == 'SENSOR-TDS' || deviceId == 'SENSOR-TURB') {
        return e.eventType == 'Sensor Warning';
      }
      return e.eventType.contains('ESP32') || e.eventType == 'OTA Update';
    }).take(6).toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Chi tiết thiết bị'),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // 1. Thông tin chung & Trạng thái kết nối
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
                    Expanded(
                      child: Text(
                        dev.friendlyName,
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    dev.isOnline
                        ? StatusPill.online('Trực tuyến')
                        : StatusPill.danger('Ngoại tuyến'),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  dev.description,
                  style: const TextStyle(
                    fontSize: 13.5,
                    height: 1.45,
                    color: AppColors.textSecondary,
                  ),
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 14),
                  child: Divider(height: 1),
                ),
                _kvRow('Mã định danh', dev.id),
                _kvRow('Phân loại kỹ thuật', dev.technicalRole),
                _kvRow('Kênh kết nối phần cứng', dev.pinOrBus),
                _kvRow('Giá trị / Trạng thái hiện tại', dev.currentValueText),
                _kvRow('Cấu hình đang áp dụng', dev.configSummary),
                _kvRow('Lần cập nhật cuối', dev.lastUpdatedText),
              ],
            ),
          ),

          const SizedBox(height: 16),

          // 2. Các thao tác được phép trên thiết bị này
          if (deviceId == 'ACT-PUMP')
            QuickControlCard(
              title: 'Điều khiển Máy bơm lọc',
              helperText: 'Chọn chế độ vận hành cho máy bơm',
              icon: Icons.water_drop_outlined,
              isRunning: s.pumpStatus,
              runningLabel: 'ĐANG CHẠY',
              stoppedLabel: 'ĐANG TẮT',
              selectedMode: s.controlMode,
              modeLabels: const ['TỰ ĐỘNG', 'BẬT', 'TẮT'],
              isLockedOffline: !espOnline,
              isSending: ctrl.isSendingPump,
              onSelectMode: (m) async {
                final res = await ctrl.sendPumpMode(m);
                if (!context.mounted) return;
                ScaffoldMessenger.of(context)
                    .showSnackBar(SnackBar(content: Text(res.message)));
              },
            ),

          if (deviceId == 'ACT-LIGHT')
            QuickControlCard(
              title: 'Điều khiển Đèn chiếu sáng',
              helperText: 'Chọn chế độ chiếu sáng cho bể cá',
              icon: Icons.lightbulb_outline_rounded,
              isRunning: s.lightStatus,
              runningLabel: 'ĐANG BẬT',
              stoppedLabel: 'ĐANG TẮT',
              selectedMode: s.lightMode,
              modeLabels: const ['THEO LỊCH', 'BẬT', 'TẮT'],
              isLockedOffline: !espOnline,
              isSending: ctrl.isSendingLight,
              onSelectMode: (m) async {
                final res = await ctrl.sendLightMode(m);
                if (!context.mounted) return;
                ScaffoldMessenger.of(context)
                    .showSnackBar(SnackBar(content: Text(res.message)));
              },
            ),

          if (deviceId == 'ESP32-MAIN')
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: () {
                  Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const OtaScreen()),
                  );
                },
                icon: const Icon(Icons.system_update_alt_rounded),
                label: const Text('Quản lý cập nhật phần mềm (OTA)'),
              ),
            ),

          const SizedBox(height: 16),

          // 3. Lịch sử hoạt động gần đây của thiết bị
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
                  'Lịch sử hoạt động liên quan',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 10),
                if (relatedEvents.isEmpty)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 16),
                    child: Text(
                      'Chưa có sự kiện nào được ghi nhận cho thiết bị này.',
                      style: TextStyle(fontSize: 13, color: AppColors.textSecondary),
                    ),
                  )
                else
                  ...relatedEvents.map(
                    (ev) => Padding(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  ev.title,
                                  style: const TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  ev.description,
                                  style: const TextStyle(
                                    fontSize: 12.5,
                                    color: AppColors.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            DateFormat('HH:mm dd/MM').format(ev.timestamp),
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppColors.textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _kvRow(String key, String val) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            key,
            style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
          ),
          const SizedBox(width: 12),
          Flexible(
            child: Text(
              val,
              textAlign: TextAlign.right,
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }
}

