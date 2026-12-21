// lib/screens/events_screen.dart
// Màn hình 6: NHẬT KÝ HOẠT ĐỘNG — Theo dõi toàn bộ sự kiện kết nối, điều khiển, AI, OTA với bộ lọc 4 mức

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../models/aquarium_state.dart';
import '../services/aquarium_controller.dart';
import '../theme.dart';
import '../widgets/common.dart';

class EventsScreen extends StatefulWidget {
  const EventsScreen({super.key});

  @override
  State<EventsScreen> createState() => _EventsScreenState();
}

class _EventsScreenState extends State<EventsScreen> {
  String _filter = 'all'; // all | info | warning | error

  @override
  Widget build(BuildContext context) {
    final ctrl = AquariumScope.of(context);
    final allEvents = ctrl.events;

    final filtered = allEvents.where((e) {
      if (_filter == 'info') return e.severity == EventSeverity.info;
      if (_filter == 'warning') return e.severity == EventSeverity.warning;
      if (_filter == 'error') return e.severity == EventSeverity.error;
      return true;
    }).toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Nhật ký hoạt động'),
        actions: [
          if (allEvents.isNotEmpty)
            TextButton(
              onPressed: () async {
                final ok = await showFriendlyConfirmDialog(
                  context: context,
                  title: 'Xóa toàn bộ nhật ký?',
                  message: 'Toàn bộ lịch sử thông báo đã lưu trên điện thoại sẽ bị xóa.',
                  confirmLabel: 'Xóa nhật ký',
                  isDanger: true,
                );
                if (ok) await ctrl.clearEvents();
              },
              child: const Text(
                'Xóa tất cả',
                style: TextStyle(color: AppColors.danger, fontWeight: FontWeight.w600),
              ),
            ),
        ],
      ),
      body: Column(
        children: [
          // Bộ lọc: Tất cả | Thông tin | Cảnh báo | Lỗi
          Container(
            width: double.infinity,
            color: AppColors.surface,
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _buildFilterChip('all', 'Tất cả (${allEvents.length})'),
                  const SizedBox(width: 8),
                  _buildFilterChip(
                    'info',
                    'Thông tin (${allEvents.where((e) => e.severity == EventSeverity.info).length})',
                  ),
                  const SizedBox(width: 8),
                  _buildFilterChip(
                    'warning',
                    'Cảnh báo (${allEvents.where((e) => e.severity == EventSeverity.warning).length})',
                  ),
                  const SizedBox(width: 8),
                  _buildFilterChip(
                    'error',
                    'Lỗi (${allEvents.where((e) => e.severity == EventSeverity.error).length})',
                  ),
                ],
              ),
            ),
          ),
          const Divider(height: 1),
          Expanded(
            child: filtered.isEmpty
                ? const Center(
                    child: Padding(
                      padding: EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.history_toggle_off_rounded,
                            size: 42,
                            color: AppColors.textMuted,
                          ),
                          SizedBox(height: 10),
                          Text(
                            'Chưa có sự kiện nào trong mục này',
                            style: TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                              color: AppColors.textMain,
                            ),
                          ),
                          SizedBox(height: 4),
                          Text(
                            'Các hoạt động bật/tắt bơm đèn, cảnh báo nước và kết nối sẽ tự động lưu lại tại đây.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 13,
                              color: AppColors.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  )
                : ListView.builder(
                    padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
                    itemCount: filtered.length,
                    itemBuilder: (_, idx) => _EventCard(item: filtered[idx]),
                  ),
          ),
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
      backgroundColor: AppColors.background,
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

class _EventCard extends StatelessWidget {
  final EventLogItem item;

  const _EventCard({required this.item});

  @override
  Widget build(BuildContext context) {
    StatusPill pill;
    Color accent;
    IconData icon;

    switch (item.severity) {
      case EventSeverity.error:
        pill = StatusPill.danger('Lỗi');
        accent = AppColors.danger;
        icon = Icons.error_outline_rounded;
        break;
      case EventSeverity.warning:
        pill = StatusPill.warning('Cảnh báo');
        accent = AppColors.warningText;
        icon = Icons.warning_amber_rounded;
        break;
      case EventSeverity.info:
        pill = StatusPill.online('Thông tin');
        accent = AppColors.primary;
        icon = Icons.info_outline_rounded;
        break;
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              color: accent.withOpacity(0.10),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(icon, color: accent, size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        item.title,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                          color: AppColors.textMain,
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    pill,
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  item.description,
                  style: const TextStyle(
                    fontSize: 13,
                    height: 1.4,
                    color: AppColors.textSecondary,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  '${DateFormat('HH:mm:ss • dd/MM/yyyy').format(item.timestamp)}  |  ${item.eventType}',
                  style: const TextStyle(
                    fontSize: 11.5,
                    color: AppColors.textMuted,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
