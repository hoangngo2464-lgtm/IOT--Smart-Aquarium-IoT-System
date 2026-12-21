// lib/models/aquarium_state.dart
// Hệ thống Model dữ liệu dùng chung với Firebase Realtime Database của BECA Console v5.0

enum MetricLevel { normal, attention, warning, missing }

enum EventSeverity { info, warning, error }

class AquariumState {
  // ── Cảm biến từ /realtime ──
  final double? tds;         // /realtime/TDS (ppm)
  final double? turbidity;   // /realtime/Turbidity (%)

  // ── Trạng thái thiết bị thực tế từ /realtime ──
  final bool pumpStatus;     // /realtime/PumpStatus
  final bool lightStatus;    // /realtime/LightStatus
  final int controlMode;     // /config/ControlMode (0=Tự động, 1=Bật, 2=Tắt)
  final int lightMode;       // /config/LightMode   (0=Theo lịch, 1=Bật, 2=Tắt)
  final bool sensorOk;       // /realtime/sensorOk
  final bool offline;        // /realtime/offline hoặc watchdog phát hiện
  final int? timestamp;      // /realtime/Timestamp (epoch giây)

  // ── Cấu hình từ /config ──
  final double tdsTh;        // /config/tdsTh
  final double turbTh;       // /config/turbTh
  final int onHour;          // /config/onHour
  final int offHour;         // /config/offHour
  final bool notifMuted;     // /config/notifMuted
  final String otaVersion;   // /config/otaVersion
  final String otaUrl;       // /config/otaUrl
  final String otaNote;      // /config/otaNote
  final int otaUpdateCount;  // /config/otaUpdateCount

  // ── Tiến trình OTA từ /ota_status ──
  final int otaStatus;       // /ota_status/status (0=Chờ, 1=Đang nạp, 2=Hoàn tất, 3=Lỗi)
  final int otaProgress;     // /ota_status/progress (0..100)

  const AquariumState({
    this.tds,
    this.turbidity,
    this.pumpStatus = false,
    this.lightStatus = false,
    this.controlMode = 0,
    this.lightMode = 0,
    this.sensorOk = true,
    this.offline = true,
    this.timestamp,
    this.tdsTh = 500,
    this.turbTh = 50,
    this.onHour = 7,
    this.offHour = 22,
    this.notifMuted = false,
    this.otaVersion = '---',
    this.otaUrl = '',
    this.otaNote = '',
    this.otaUpdateCount = 0,
    this.otaStatus = 0,
    this.otaProgress = 0,
  });

  AquariumState copyWith({
    double? tds,
    bool clearTds = false,
    double? turbidity,
    bool clearTurbidity = false,
    bool? pumpStatus,
    bool? lightStatus,
    int? controlMode,
    int? lightMode,
    bool? sensorOk,
    bool? offline,
    int? timestamp,
    double? tdsTh,
    double? turbTh,
    int? onHour,
    int? offHour,
    bool? notifMuted,
    String? otaVersion,
    String? otaUrl,
    String? otaNote,
    int? otaUpdateCount,
    int? otaStatus,
    int? otaProgress,
  }) {
    return AquariumState(
      tds: clearTds ? null : (tds ?? this.tds),
      turbidity: clearTurbidity ? null : (turbidity ?? this.turbidity),
      pumpStatus: pumpStatus ?? this.pumpStatus,
      lightStatus: lightStatus ?? this.lightStatus,
      controlMode: controlMode ?? this.controlMode,
      lightMode: lightMode ?? this.lightMode,
      sensorOk: sensorOk ?? this.sensorOk,
      offline: offline ?? this.offline,
      timestamp: timestamp ?? this.timestamp,
      tdsTh: tdsTh ?? this.tdsTh,
      turbTh: turbTh ?? this.turbTh,
      onHour: onHour ?? this.onHour,
      offHour: offHour ?? this.offHour,
      notifMuted: notifMuted ?? this.notifMuted,
      otaVersion: otaVersion ?? this.otaVersion,
      otaUrl: otaUrl ?? this.otaUrl,
      otaNote: otaNote ?? this.otaNote,
      otaUpdateCount: otaUpdateCount ?? this.otaUpdateCount,
      otaStatus: otaStatus ?? this.otaStatus,
      otaProgress: otaProgress ?? this.otaProgress,
    );
  }

  // ── Kiểm tra hợp lệ dữ liệu cảm biến ──
  bool get hasValidTds => tds != null && sensorOk;
  bool get hasValidTurb => turbidity != null && sensorOk;

  bool get tdsAlert => hasValidTds && tds! > tdsTh;
  bool get turbAlert => hasValidTurb && turbidity! > turbTh;
  bool get anyAlert => tdsAlert || turbAlert;

  /// Phân loại 3 mức trực quan: Xanh lá (Bình thường), Vàng (Cần chú ý >= 80% ngưỡng), Đỏ (Cảnh báo > ngưỡng)
  MetricLevel get tdsLevel {
    if (!hasValidTds || offline) return MetricLevel.missing;
    if (tds! > tdsTh) return MetricLevel.warning;
    if (tds! >= tdsTh * 0.8) return MetricLevel.attention;
    return MetricLevel.normal;
  }

  MetricLevel get turbLevel {
    if (!hasValidTurb || offline) return MetricLevel.missing;
    if (turbidity! > turbTh) return MetricLevel.warning;
    if (turbidity! >= turbTh * 0.8) return MetricLevel.attention;
    return MetricLevel.normal;
  }

  String get tdsStatusText {
    switch (tdsLevel) {
      case MetricLevel.normal:
        return 'Bình thường';
      case MetricLevel.attention:
        return 'Cần chú ý (Gần chạm ngưỡng)';
      case MetricLevel.warning:
        return 'Cảnh báo vượt ngưỡng';
      case MetricLevel.missing:
        return offline ? 'Thiết bị ngoại tuyến' : 'Mất dữ liệu cảm biến';
    }
  }

  String get turbStatusText {
    switch (turbLevel) {
      case MetricLevel.normal:
        return 'Nước trong, bình thường';
      case MetricLevel.attention:
        return 'Cần chú ý (Nước hơi mờ)';
      case MetricLevel.warning:
        return 'Cảnh báo nước đục cao';
      case MetricLevel.missing:
        return offline ? 'Thiết bị ngoại tuyến' : 'Mất dữ liệu cảm biến';
    }
  }

  int get waterQuality {
    if (!hasValidTds || !hasValidTurb) return 0;
    final tdsRatio = (tds! / (tdsTh <= 0 ? 500 : tdsTh)).clamp(0.0, 1.5);
    final turbRatio = (turbidity! / (turbTh <= 0 ? 50 : turbTh)).clamp(0.0, 1.5);
    return (100 - (tdsRatio * 38 + turbRatio * 48)).clamp(5, 100).round();
  }

  String get waterQualityLabel {
    if (offline) return 'Đang ngoại tuyến';
    if (!hasValidTds || !hasValidTurb) return 'Chưa đủ dữ liệu';
    if (anyAlert) return 'Cần xử lý nước ngay';
    if (tdsLevel == MetricLevel.attention || turbLevel == MetricLevel.attention) {
      return 'Cần theo dõi thêm';
    }
    return 'Nước sạch, an toàn';
  }
}

class HistoryEntry {
  final double tds;
  final double turb;
  final bool pump;
  final bool light;
  final int ts;
  final String? timeStr;
  final bool isOffline;

  const HistoryEntry({
    required this.tds,
    required this.turb,
    required this.pump,
    required this.light,
    required this.ts,
    this.timeStr,
    this.isOffline = false,
  });

  factory HistoryEntry.fromMap(Map<dynamic, dynamic> m) {
    return HistoryEntry(
      tds: (m['tds'] as num?)?.toDouble() ?? 0.0,
      turb: (m['turb'] as num?)?.toDouble() ?? 0.0,
      pump: m['pump'] == true,
      light: m['light'] == true,
      ts: (m['ts'] as num?)?.toInt() ?? 0,
      timeStr: m['t']?.toString(),
      isOffline: m['offline'] == true,
    );
  }

  DateTime get dateTime => DateTime.fromMillisecondsSinceEpoch(ts * 1000);

  String get dayKey {
    if (ts <= 0) return 'unknown';
    final d = dateTime;
    return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }
}

class EventLogItem {
  final String id;
  final String eventType;
  final String title;
  final String description;
  final DateTime timestamp;
  final EventSeverity severity;

  const EventLogItem({
    required this.id,
    required this.eventType,
    required this.title,
    required this.description,
    required this.timestamp,
    required this.severity,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'eventType': eventType,
        'title': title,
        'description': description,
        'timestamp': timestamp.millisecondsSinceEpoch,
        'severity': severity.name,
      };

  factory EventLogItem.fromJson(Map<String, dynamic> j) => EventLogItem(
        id: j['id']?.toString() ?? '',
        eventType: j['eventType']?.toString() ?? 'System',
        title: j['title']?.toString() ?? '',
        description: j['description']?.toString() ?? '',
        timestamp: DateTime.fromMillisecondsSinceEpoch(
            (j['timestamp'] as num?)?.toInt() ?? DateTime.now().millisecondsSinceEpoch),
        severity: EventSeverity.values.firstWhere(
          (e) => e.name == j['severity'],
          orElse: () => EventSeverity.info,
        ),
      );
}

class AiPredictionRecord {
  final String statusLabel; // Bình thường | Cần chú ý | Cảnh báo
  final int confidence;     // %
  final int inferenceMs;    // Thời gian đo thực tế (ms)
  final String modelName;
  final String description;
  final List<String> suggestions;
  final DateTime timestamp;

  const AiPredictionRecord({
    required this.statusLabel,
    required this.confidence,
    required this.inferenceMs,
    required this.modelName,
    required this.description,
    required this.suggestions,
    required this.timestamp,
  });

  Map<String, dynamic> toJson() => {
        'statusLabel': statusLabel,
        'confidence': confidence,
        'inferenceMs': inferenceMs,
        'modelName': modelName,
        'description': description,
        'suggestions': suggestions,
        'timestamp': timestamp.millisecondsSinceEpoch,
      };

  factory AiPredictionRecord.fromJson(Map<String, dynamic> j) => AiPredictionRecord(
        statusLabel: j['statusLabel']?.toString() ?? 'Bình thường',
        confidence: (j['confidence'] as num?)?.toInt() ?? 85,
        inferenceMs: (j['inferenceMs'] as num?)?.toInt() ?? 0,
        modelName: j['modelName']?.toString() ?? 'llama-3.3-70b-versatile',
        description: j['description']?.toString() ?? '',
        suggestions: (j['suggestions'] as List?)?.map((e) => e.toString()).toList() ?? const [],
        timestamp: DateTime.fromMillisecondsSinceEpoch(
            (j['timestamp'] as num?)?.toInt() ?? DateTime.now().millisecondsSinceEpoch),
      );
}

class DeviceInfoItem {
  final String id;
  final String friendlyName;
  final String technicalRole;
  final String pinOrBus;
  final bool isOnline;
  final bool hasWarning;
  final String activeStateText;
  final String currentValueText;
  final String lastUpdatedText;
  final String description;
  final String configSummary;

  const DeviceInfoItem({
    required this.id,
    required this.friendlyName,
    required this.technicalRole,
    required this.pinOrBus,
    required this.isOnline,
    required this.hasWarning,
    required this.activeStateText,
    required this.currentValueText,
    required this.lastUpdatedText,
    required this.description,
    required this.configSummary,
  });
}
