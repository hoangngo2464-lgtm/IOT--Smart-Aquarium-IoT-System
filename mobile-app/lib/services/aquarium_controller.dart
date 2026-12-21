// lib/services/aquarium_controller.dart
// ViewModel trung tâm (MVVM) quản lý toàn bộ luồng dữ liệu Firebase, trạng thái ESP32,
// xác nhận lệnh điều khiển, thông báo cục bộ và lưu trữ nhật ký.

import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/aquarium_state.dart';
import 'api_service.dart';
import 'firebase_service.dart';
import 'notification_service.dart';

class CommandResult {
  final bool success;
  final String message;
  const CommandResult({required this.success, required this.message});
}

class AquariumController extends ChangeNotifier {
  AquariumState _state = const AquariumState();
  List<HistoryEntry> _history = [];
  List<EventLogItem> _events = [];
  List<AiPredictionRecord> _aiRecords = [];

  bool _isFirebaseConnected = false;
  bool _isInitialLoading = true;

  // Theo dõi nhịp tim thực tế của ESP32 dựa trên sự thay đổi của /realtime/Timestamp
  int? _lastObservedEspTs;
  DateTime? _lastEspPacketArrival;
  bool _isEspOnline = false;

  // Trạng thái chờ xác nhận lệnh điều khiển (không giả định thành công ngay)
  bool _isSendingPump = false;
  bool _isSendingLight = false;

  // Cài đặt người dùng & hướng dẫn lần đầu
  String _userName = 'Ngô Bỉnh Hoàng';
  String _systemName = 'Bể cá thông minh gia đình';
  bool _notificationsEnabled = true;
  bool _showFirstTimeGuide = true;
  int _refreshSeconds = 2;

  // Cờ chống lặp thông báo
  bool _prevEspOnline = false;
  bool _hasEvaluatedFirstSnapshot = false;
  bool _prevTdsAlert = false;
  bool _prevTurbAlert = false;
  bool _prevSensorError = false;
  int _prevOtaStatus = 0;

  final List<StreamSubscription<dynamic>> _subs = [];
  Timer? _watchdogTimer;

  // ── Getters ──
  AquariumState get state => _state;
  List<HistoryEntry> get history => _history;
  List<EventLogItem> get events => List.unmodifiable(_events);
  List<AiPredictionRecord> get aiRecords => List.unmodifiable(_aiRecords);

  bool get isFirebaseConnected => _isFirebaseConnected;
  bool get isInitialLoading => _isInitialLoading;
  bool get isEspOnline => _isEspOnline && _isFirebaseConnected;

  bool get isSendingPump => _isSendingPump;
  bool get isSendingLight => _isSendingLight;

  String get userName => _userName;
  String get systemName => _systemName;
  bool get notificationsEnabled => _notificationsEnabled;
  bool get showFirstTimeGuide => _showFirstTimeGuide;
  int get refreshSeconds => _refreshSeconds;

  int get unreadWarningCount => _events
      .where((e) => e.severity == EventSeverity.warning || e.severity == EventSeverity.error)
      .length;

  String get lastSeenFormatted {
    final ts = _state.timestamp;
    if (ts == null || ts <= 0) return 'Chưa từng nhận dữ liệu';
    final dt = DateTime.fromMillisecondsSinceEpoch(ts * 1000);
    final now = DateTime.now();
    final sameDay = dt.year == now.year && dt.month == now.month && dt.day == now.day;
    return sameDay
        ? DateFormat('HH:mm:ss').format(dt)
        : DateFormat('HH:mm dd/MM/yyyy').format(dt);
  }

  /// Khởi tạo toàn bộ dịch vụ, dữ liệu lưu cục bộ và lắng nghe Firebase
  Future<void> initialize() async {
    await _loadLocalPreferences();
    await AiService.load();
    _startFirebaseListeners();
    _startWatchdog();
  }

  Future<void> _loadLocalPreferences() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      _userName = prefs.getString('beca_user_name') ?? _userName;
      _systemName = prefs.getString('beca_system_name') ?? _systemName;
      _notificationsEnabled = prefs.getBool('beca_notif_enabled') ?? true;
      _showFirstTimeGuide = prefs.getBool('beca_show_guide_v5') ?? true;
      _refreshSeconds = prefs.getInt('beca_refresh_sec') ?? 2;

      final evRaw = prefs.getString('beca_events_v5');
      if (evRaw != null && evRaw.isNotEmpty) {
        final decoded = jsonDecode(evRaw) as List;
        _events = decoded
            .map((e) => EventLogItem.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList();
      }

      final aiRaw = prefs.getString('beca_ai_records_v5');
      if (aiRaw != null && aiRaw.isNotEmpty) {
        final decoded = jsonDecode(aiRaw) as List;
        _aiRecords = decoded
            .map((e) => AiPredictionRecord.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList();
      }
    } catch (_) {
      // Giữ giá trị mặc định an toàn nếu dữ liệu cũ không tương thích
    }
  }

  Future<void> dismissFirstTimeGuide() async {
    _showFirstTimeGuide = false;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('beca_show_guide_v5', false);
  }

  Future<void> resetFirstTimeGuide() async {
    _showFirstTimeGuide = true;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('beca_show_guide_v5', true);
  }

  void _startFirebaseListeners() {
    // 1. Trạng thái kết nối Firebase (.info/connected)
    _subs.add(FirebaseService.connectionStream().listen((connected) {
      _isFirebaseConnected = connected;
      notifyListeners();
    }, onError: (_) {
      _isFirebaseConnected = false;
      notifyListeners();
    }));

    // 2. Nhánh /realtime từ ESP32
    _subs.add(FirebaseService.realtimeRawStream().listen((d) {
      _isInitialLoading = false;
      _isFirebaseConnected = true;

      if (d == null) {
        _isEspOnline = false;
        _state = _state.copyWith(offline: true);
        notifyListeners();
        return;
      }

      final incomingTs = (d['Timestamp'] as num?)?.toInt();
      final reportedOffline = d['offline'] == true;
      final nowSec = DateTime.now().millisecondsSinceEpoch ~/ 1000;

      // Xác định chính xác ESP32 đang thực sự Online hay chỉ là dữ liệu cũ lưu trên Firebase:
      // - Nếu Timestamp vừa mới tăng (khác lần đọc trước) -> chắc chắn ESP32 vừa gửi gói tin mới!
      // - Hoặc ở lần mở app đầu tiên, nếu Timestamp cách thời điểm hiện tại <= 25 giây -> đang Online.
      bool onlineNow = false;
      if (!reportedOffline && incomingTs != null && incomingTs > 0) {
        if (_lastObservedEspTs != null && incomingTs != _lastObservedEspTs) {
          onlineNow = true;
          _lastEspPacketArrival = DateTime.now();
        } else if (_lastObservedEspTs == null) {
          final ageSec = (nowSec - incomingTs).abs();
          if (ageSec <= 25) {
            onlineNow = true;
            _lastEspPacketArrival = DateTime.now();
          }
        } else if (_lastEspPacketArrival != null &&
            DateTime.now().difference(_lastEspPacketArrival!).inSeconds <= 16) {
          onlineNow = true;
        }
      }
      if (incomingTs != null) _lastObservedEspTs = incomingTs;

      _isEspOnline = onlineNow;

      _state = _state.copyWith(
        tds: d['TDS'] != null ? (d['TDS'] as num).toDouble() : null,
        clearTds: d['TDS'] == null,
        turbidity: d['Turbidity'] != null ? (d['Turbidity'] as num).toDouble() : null,
        clearTurbidity: d['Turbidity'] == null,
        pumpStatus: d['PumpStatus'] == true,
        lightStatus: d['LightStatus'] == true,
        controlMode:
            d['ControlMode'] != null ? (d['ControlMode'] as num).toInt() : _state.controlMode,
        lightMode:
            d['LightMode'] != null ? (d['LightMode'] as num).toInt() : _state.lightMode,
        sensorOk: d['sensorOk'] != false,
        offline: !onlineNow,
        timestamp: incomingTs ?? _state.timestamp,
      );

      _evaluateAlertsAndEvents();
      notifyListeners();
    }, onError: (e) {
      _isInitialLoading = false;
      _addEvent(
        eventType: 'System Error',
        title: 'Lỗi đọc dữ liệu trực tuyến',
        description: 'Không thể đồng bộ nhánh /realtime từ máy chủ.',
        severity: EventSeverity.error,
      );
      notifyListeners();
    }));

    // 3. Nhánh /config
    _subs.add(FirebaseService.configRawStream().listen((c) {
      if (c == null) return;
      _state = _state.copyWith(
        controlMode:
            c['ControlMode'] != null ? (c['ControlMode'] as num).toInt() : _state.controlMode,
        lightMode:
            c['LightMode'] != null ? (c['LightMode'] as num).toInt() : _state.lightMode,
        tdsTh: c['tdsTh'] != null ? (c['tdsTh'] as num).toDouble() : _state.tdsTh,
        turbTh: c['turbTh'] != null ? (c['turbTh'] as num).toDouble() : _state.turbTh,
        onHour: c['onHour'] != null ? (c['onHour'] as num).toInt() : _state.onHour,
        offHour: c['offHour'] != null ? (c['offHour'] as num).toInt() : _state.offHour,
        notifMuted: c['notifMuted'] == true,
        otaVersion: c['otaVersion']?.toString() ?? _state.otaVersion,
        otaUrl: c['otaUrl']?.toString() ?? _state.otaUrl,
        otaNote: c['otaNote']?.toString() ?? _state.otaNote,
        otaUpdateCount: c['otaUpdateCount'] != null
            ? (c['otaUpdateCount'] as num).toInt()
            : _state.otaUpdateCount,
      );
      notifyListeners();
    }));

    // 4. Nhánh /ota_status
    _subs.add(FirebaseService.otaRawStream().listen((o) {
      if (o == null) return;
      final newStatus = (o['status'] as num?)?.toInt() ?? 0;
      final newProg = (o['progress'] as num?)?.toInt() ?? 0;
      _state = _state.copyWith(otaStatus: newStatus, otaProgress: newProg);

      if (newStatus == 2 && _prevOtaStatus != 2) {
        _notifyUser(
          'Cập nhật phần mềm hoàn tất',
          'Thiết bị bể cá đã nâng cấp thành công lên bản v${_state.otaVersion}.',
        );
        _addEvent(
          eventType: 'OTA Update',
          title: 'Cập nhật phần mềm hoàn tất',
          description: 'Mạch ESP32 đã nạp xong phiên bản v${_state.otaVersion}.',
          severity: EventSeverity.info,
        );
      } else if (newStatus == 3 && _prevOtaStatus != 3) {
        _addEvent(
          eventType: 'OTA Update',
          title: 'Cập nhật phần mềm thất bại',
          description: 'Quá trình tải hoặc nạp firmware lên ESP32 gặp sự cố.',
          severity: EventSeverity.error,
        );
      }
      _prevOtaStatus = newStatus;
      notifyListeners();
    }));

    // 5. Nhánh /History
    _subs.add(FirebaseService.historyStream().listen((entries) {
      _history = entries;
      notifyListeners();
    }));

    // Đảm bảo không treo trạng thái loading nếu mạng chậm
    Future.delayed(const Duration(seconds: 6), () {
      if (_isInitialLoading) {
        _isInitialLoading = false;
        notifyListeners();
      }
    });
  }

  void _startWatchdog() {
    _watchdogTimer = Timer.periodic(const Duration(seconds: 3), (_) {
      if (!_isEspOnline) return;
      if (_lastEspPacketArrival == null) return;
      final elapsedSec = DateTime.now().difference(_lastEspPacketArrival!).inSeconds;
      if (elapsedSec > 16) {
        _isEspOnline = false;
        _prevEspOnline = false;
        _state = _state.copyWith(offline: true);
        _notifyUser(
          'Thiết bị bể cá mất kết nối',
          'ESP32 đã ngừng gửi dữ liệu với hệ thống (Lần cuối: $lastSeenFormatted).',
        );
        _addEvent(
          eventType: 'ESP32 Disconnected',
          title: 'ESP32 mất kết nối',
          description: 'Không nhận được dữ liệu mới từ bể cá quá 16 giây (Lần cuối: $lastSeenFormatted).',
          severity: EventSeverity.error,
        );
        notifyListeners();
      }
    });
  }

  void _evaluateAlertsAndEvents() {
    if (!_hasEvaluatedFirstSnapshot) {
      _hasEvaluatedFirstSnapshot = true;
      _prevEspOnline = _isEspOnline;
      _prevTdsAlert = _state.tdsAlert;
      _prevTurbAlert = _state.turbAlert;
      _prevSensorError = !_state.sensorOk;

      if (_isEspOnline) {
        _addEvent(
          eventType: 'ESP32 Connected',
          title: 'Đã kết nối thiết bị bể cá',
          description: 'Ứng dụng đã đồng bộ dữ liệu trực tiếp với ESP32.',
          severity: EventSeverity.info,
        );
      }
      return;
    }

    // Chuyển trạng thái Online / Offline của ESP32
    if (_isEspOnline && !_prevEspOnline) {
      _notifyUser('Thiết bị bể cá đã kết nối lại', 'Hệ thống giám sát hoạt động bình thường.');
      _addEvent(
        eventType: 'ESP32 Connected',
        title: 'ESP32 kết nối trở lại',
        description: 'Thiết bị bể cá đã gửi dữ liệu trực tuyến trở lại.',
        severity: EventSeverity.info,
      );
    }
    _prevEspOnline = _isEspOnline;

    if (!_isEspOnline) return;

    // Cảm biến lỗi phần cứng
    final sensorErr = !_state.sensorOk;
    if (sensorErr && !_prevSensorError) {
      _notifyUser('Cảnh báo: Đầu đo cảm biến gặp lỗi', 'Vui lòng kiểm tra dây cắm đầu đo trong bể cá.');
      _addEvent(
        eventType: 'System Error',
        title: 'Lỗi tín hiệu cảm biến',
        description: 'Mạch ESP32 báo tín hiệu đọc cảm biến không hợp lệ.',
        severity: EventSeverity.error,
      );
    }
    _prevSensorError = sensorErr;

    // Vượt ngưỡng TDS
    if (_state.tdsAlert && !_prevTdsAlert) {
      _notifyUser(
        'Cảnh báo: Giá trị TDS vượt ngưỡng cài đặt',
        'Hiện tại ${_state.tds?.round()} ppm (Ngưỡng an toàn: ${_state.tdsTh.round()} ppm).',
      );
      _addEvent(
        eventType: 'Sensor Warning',
        title: 'Chỉ số TDS vượt ngưỡng',
        description:
            'TDS đo được ${_state.tds?.round()} ppm, cao hơn mức cài đặt ${_state.tdsTh.round()} ppm.',
        severity: EventSeverity.warning,
      );
    }
    _prevTdsAlert = _state.tdsAlert;

    // Vượt ngưỡng Độ đục
    if (_state.turbAlert && !_prevTurbAlert) {
      _notifyUser(
        'Cảnh báo: Nước bể cá đang bị đục',
        'Độ đục hiện tại ${_state.turbidity?.round()}% (Ngưỡng cài đặt: ${_state.turbTh.round()}%).',
      );
      _addEvent(
        eventType: 'Sensor Warning',
        title: 'Độ đục nước vượt ngưỡng',
        description:
            'Độ đục đo được ${_state.turbidity?.round()}%, cao hơn mức cài đặt ${_state.turbTh.round()}%.',
        severity: EventSeverity.warning,
      );
    }
    _prevTurbAlert = _state.turbAlert;
  }

  // ── ĐIỀU KHIỂN THIẾT BỊ VỚI XÁC NHẬN THỰC TẾ (Section 5.4) ──

  Future<CommandResult> sendPumpMode(int targetMode) async {
    if (!_isFirebaseConnected) {
      return const CommandResult(
        success: false,
        message: 'Mất kết nối máy chủ Firebase. Chưa thể gửi lệnh lúc này.',
      );
    }
    if (!isEspOnline) {
      return CommandResult(
        success: false,
        message: 'Thiết bị bể cá đang ngoại tuyến (lần cuối: $lastSeenFormatted). Đã khóa điều khiển.',
      );
    }

    _isSendingPump = true;
    notifyListeners();

    final modeNames = ['Tự động', 'Bật', 'Tắt'];
    final label = (targetMode >= 0 && targetMode < modeNames.length)
        ? modeNames[targetMode]
        : '$targetMode';

    try {
      await FirebaseService.setControlMode(targetMode)
          .timeout(const Duration(seconds: 8));

      // Chờ tối đa 5.5 giây để ESP32 đọc /config và phản hồi lại trạng thái trên /realtime
      final deadline = DateTime.now().add(const Duration(milliseconds: 5500));
      bool echoed = false;
      while (DateTime.now().isBefore(deadline)) {
        if (_state.controlMode == targetMode) {
          echoed = true;
          break;
        }
        await Future.delayed(const Duration(milliseconds: 350));
      }

      _isSendingPump = false;
      notifyListeners();

      _addEvent(
        eventType: 'Pump Control',
        title: 'Điều khiển Máy bơm lọc: $label',
        description: echoed
            ? 'Đã gửi lệnh và đồng bộ chế độ "$label" thành công.'
            : 'Đã lưu lệnh "$label" lên máy chủ, đang chờ mạch cập nhật chu kỳ kế tiếp.',
        severity: EventSeverity.info,
      );

      if (targetMode == 1) {
        _notifyUser('Máy bơm lọc', 'Đã chuyển máy bơm lọc sang chế độ BẬT.');
      }

      return CommandResult(
        success: true,
        message: echoed
            ? 'Đã chuyển Máy bơm lọc sang chế độ "$label".'
            : 'Đã ghi lệnh "$label" lên hệ thống, mạch sẽ áp dụng trong vài giây.',
      );
    } catch (e) {
      _isSendingPump = false;
      notifyListeners();
      return const CommandResult(
        success: false,
        message: 'Gửi lệnh điều khiển máy bơm thất bại. Vui lòng kiểm tra mạng.',
      );
    }
  }

  Future<CommandResult> sendLightMode(int targetMode) async {
    if (!_isFirebaseConnected) {
      return const CommandResult(
        success: false,
        message: 'Mất kết nối máy chủ Firebase. Chưa thể gửi lệnh lúc này.',
      );
    }
    if (!isEspOnline) {
      return CommandResult(
        success: false,
        message: 'Thiết bị bể cá đang ngoại tuyến (lần cuối: $lastSeenFormatted). Đã khóa điều khiển.',
      );
    }

    _isSendingLight = true;
    notifyListeners();

    final modeNames = ['Theo lịch', 'Bật', 'Tắt'];
    final label = (targetMode >= 0 && targetMode < modeNames.length)
        ? modeNames[targetMode]
        : '$targetMode';

    try {
      await FirebaseService.setLightMode(targetMode)
          .timeout(const Duration(seconds: 8));

      final deadline = DateTime.now().add(const Duration(milliseconds: 5500));
      bool echoed = false;
      while (DateTime.now().isBefore(deadline)) {
        if (_state.lightMode == targetMode) {
          echoed = true;
          break;
        }
        await Future.delayed(const Duration(milliseconds: 350));
      }

      _isSendingLight = false;
      notifyListeners();

      _addEvent(
        eventType: 'Light Control',
        title: 'Điều khiển Đèn chiếu sáng: $label',
        description: echoed
            ? 'Đã xác nhận chuyển chế độ đèn sang "$label".'
            : 'Đã lưu lệnh đèn "$label" lên máy chủ, chờ mạch đồng bộ.',
        severity: EventSeverity.info,
      );

      return CommandResult(
        success: true,
        message: echoed
            ? 'Đã chuyển Đèn chiếu sáng sang chế độ "$label".'
            : 'Đã gửi lệnh "$label", đèn sẽ cập nhật ở chu kỳ tiếp theo.',
      );
    } catch (e) {
      _isSendingLight = false;
      notifyListeners();
      return const CommandResult(
        success: false,
        message: 'Gửi lệnh điều khiển đèn thất bại. Vui lòng kiểm tra mạng.',
      );
    }
  }

  // ── CẬP NHẬT NGƯỠNG, LỊCH ĐÈN & OTA ──

  Future<CommandResult> saveThresholdsAndSchedule({
    required double tdsTh,
    required double turbTh,
    required int onHour,
    required int offHour,
  }) async {
    if (!_isFirebaseConnected) {
      return const CommandResult(
        success: false,
        message: 'Không có kết nối tới Firebase. Chưa thể lưu cài đặt.',
      );
    }
    try {
      await Future.wait([
        FirebaseService.setThresholds(tdsTh, turbTh),
        FirebaseService.setSchedule(onHour, offHour),
      ]).timeout(const Duration(seconds: 8));

      _addEvent(
        eventType: 'Sensor Warning',
        title: 'Cập nhật ngưỡng & lịch đèn',
        description:
            'Đã đặt ngưỡng TDS ${tdsTh.round()} ppm, Độ đục ${turbTh.round()}%, Lịch đèn ${onHour}h–${offHour}h.',
        severity: EventSeverity.info,
      );
      return const CommandResult(
        success: true,
        message: 'Đã đồng bộ ngưỡng cảm biến và lịch chiếu sáng lên hệ thống.',
      );
    } catch (_) {
      return const CommandResult(
        success: false,
        message: 'Lưu cấu hình thất bại. Vui lòng thử lại.',
      );
    }
  }

  Future<CommandResult> startOtaUpdate({
    required String version,
    required String url,
    String? note,
  }) async {
    if (!_isFirebaseConnected) {
      return const CommandResult(
        success: false,
        message: 'Mất kết nối Firebase, không thể gửi yêu cầu cập nhật.',
      );
    }
    try {
      await FirebaseService.triggerOTA(version: version, url: url, note: note)
          .timeout(const Duration(seconds: 8));
      _addEvent(
        eventType: 'OTA Update',
        title: 'Yêu cầu cập nhật phần mềm v$version',
        description: isEspOnline
            ? 'Đã gửi đường dẫn phần mềm mới cho ESP32 bắt đầu tải.'
            : 'Đã lưu bản cập nhật trên máy chủ; mạch sẽ tự tải ngay khi kết nối lại.',
        severity: EventSeverity.info,
      );
      return CommandResult(
        success: true,
        message: isEspOnline
            ? 'Đã gửi lệnh cập nhật v$version tới thiết bị bể cá.'
            : 'Đã xếp hàng bản cập nhật v$version (sẽ chạy khi ESP32 trực tuyến).',
      );
    } catch (_) {
      return const CommandResult(
        success: false,
        message: 'Không thể gửi yêu cầu cập nhật OTA.',
      );
    }
  }

  Future<void> cancelPendingOta() async {
    await FirebaseService.resetOtaQueue();
    _addEvent(
      eventType: 'OTA Update',
      title: 'Hủy hàng đợi cập nhật OTA',
      description: 'Đã xóa đường dẫn cập nhật đang chờ trên máy chủ.',
      severity: EventSeverity.info,
    );
  }

  // ── CHẠY PHÂN TÍCH AI THỰC TẾ ──

  Future<AiPredictionRecord> runAiAnalysis() async {
    final record = await AiService.analyzeAquarium(_state);
    _aiRecords.insert(0, record);
    if (_aiRecords.length > 40) _aiRecords.removeLast();
    await _persistAiRecords();

    final isAbnormal = record.statusLabel.toLowerCase().contains('cảnh báo') ||
        record.statusLabel.toLowerCase().contains('chú ý');

    if (isAbnormal) {
      _notifyUser('AI phát hiện cần chú ý chất lượng nước', record.description);
    }

    _addEvent(
      eventType: 'AI Detection',
      title: 'Phân tích AI: ${record.statusLabel}',
      description: '${record.description} (Độ tin cậy ${record.confidence}%, ${record.inferenceMs} ms).',
      severity: isAbnormal ? EventSeverity.warning : EventSeverity.info,
    );
    notifyListeners();
    return record;
  }

  // ── CÀI ĐẶT CÁ NHÂN & THÔNG BÁO ──

  Future<void> saveAppPreferences({
    required String userName,
    required String systemName,
    required bool notificationsEnabled,
    required int refreshSeconds,
  }) async {
    _userName = userName.trim().isEmpty ? 'Người dùng' : userName.trim();
    _systemName = systemName.trim().isEmpty ? 'Bể cá thông minh' : systemName.trim();
    _notificationsEnabled = notificationsEnabled;
    _refreshSeconds = refreshSeconds;
    notifyListeners();

    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('beca_user_name', _userName);
    await prefs.setString('beca_system_name', _systemName);
    await prefs.setBool('beca_notif_enabled', _notificationsEnabled);
    await prefs.setInt('beca_refresh_sec', _refreshSeconds);

    if (_isFirebaseConnected) {
      await FirebaseService.setNotifMuted(!_notificationsEnabled);
    }
  }

  // ── DANH SÁCH 5 THIẾT BỊ THỰC TẾ CỦA HỆ THỐNG (Section 6) ──

  List<DeviceInfoItem> get devices {
    final online = isEspOnline;
    final lastUp = lastSeenFormatted;
    final s = _state;

    final pumpModeLabel = s.controlMode == 0
        ? 'Tự động theo chất lượng nước'
        : s.controlMode == 1
            ? 'Bật thủ công'
            : 'Tắt thủ công';

    final lightModeLabel = s.lightMode == 0
        ? 'Tự động theo lịch (${s.onHour}:00 – ${s.offHour}:00)'
        : s.lightMode == 1
            ? 'Bật thủ công'
            : 'Tắt thủ công';

    return [
      DeviceInfoItem(
        id: 'ESP32-MAIN',
        friendlyName: 'Bộ điều khiển trung tâm bể cá',
        technicalRole: 'ESP32 Controller',
        pinOrBus: 'Kết nối Wi-Fi 2.4GHz',
        isOnline: online,
        hasWarning: false,
        activeStateText: online ? 'Đang kết nối ổn định' : 'Đang ngoại tuyến',
        currentValueText: 'Phần mềm v${s.otaVersion.replaceFirst(RegExp(r"^[vV]"), "")}',
        lastUpdatedText: lastUp,
        description:
            'Bộ não trung tâm đặt tại bể cá, có nhiệm vụ đọc các đầu đo nước mỗi 2 giây và điều khiển máy bơm, đèn chiếu sáng.',
        configSummary: 'Chu kỳ đồng bộ: 2 giây • Đã cập nhật OTA ${s.otaUpdateCount} lần',
      ),
      DeviceInfoItem(
        id: 'SENSOR-TDS',
        friendlyName: 'Đầu đo chất lượng nước (TDS)',
        technicalRole: 'TDS Sensor',
        pinOrBus: 'Chân tín hiệu GPIO 34',
        isOnline: online && s.sensorOk,
        hasWarning: online && s.tdsAlert,
        activeStateText: !online
            ? 'Mất kết nối'
            : !s.sensorOk
                ? 'Lỗi tín hiệu đầu đo'
                : s.tdsStatusText,
        currentValueText: (online && s.hasValidTds) ? '${s.tds!.round()} ppm' : 'Mất dữ liệu',
        lastUpdatedText: lastUp,
        description:
            'Đo lượng khoáng chất và tạp chất hòa tan trong nước bể cá. Chỉ số càng vượt cao nghĩa là nước cần được thay bớt.',
        configSummary: 'Ngưỡng an toàn tối đa: ${s.tdsTh.round()} ppm',
      ),
      DeviceInfoItem(
        id: 'SENSOR-TURB',
        friendlyName: 'Đầu đo độ trong của nước',
        technicalRole: 'Turbidity Sensor',
        pinOrBus: 'Chân tín hiệu GPIO 35',
        isOnline: online && s.sensorOk,
        hasWarning: online && s.turbAlert,
        activeStateText: !online
            ? 'Mất kết nối'
            : !s.sensorOk
                ? 'Lỗi tín hiệu đầu đo'
                : s.turbStatusText,
        currentValueText:
            (online && s.hasValidTurb) ? '${s.turbidity!.round()}%' : 'Mất dữ liệu',
        lastUpdatedText: lastUp,
        description:
            'Kiểm tra xem nước bể cá có bị đục do thức ăn thừa, cặn bẩn hoặc tảo phát triển hay không.',
        configSummary: 'Ngưỡng độ đục tối đa: ${s.turbTh.round()}%',
      ),
      DeviceInfoItem(
        id: 'ACT-PUMP',
        friendlyName: 'Máy bơm lọc nước tuần hoàn',
        technicalRole: 'Water Pump',
        pinOrBus: 'Công tắc Relay GPIO 25',
        isOnline: online,
        hasWarning: false,
        activeStateText: !online
            ? 'Tạm khóa (Ngoại tuyến)'
            : (s.pumpStatus ? 'Đang chạy lọc nước' : 'Đang dừng'),
        currentValueText: s.pumpStatus ? 'ĐANG CHẠY' : 'ĐANG TẮT',
        lastUpdatedText: lastUp,
        description:
            'Bơm tuần hoàn nước qua bộ lọc để làm sạch cặn bẩn. Ở chế độ Tự động, máy bơm tự bật khi nước vượt ngưỡng bẩn.',
        configSummary: 'Chế độ hiện tại: $pumpModeLabel',
      ),
      DeviceInfoItem(
        id: 'ACT-LIGHT',
        friendlyName: 'Đèn chiếu sáng bể cá',
        technicalRole: 'Aquarium Light',
        pinOrBus: 'Công tắc Relay GPIO 26',
        isOnline: online,
        hasWarning: false,
        activeStateText: !online
            ? 'Tạm khóa (Ngoại tuyến)'
            : (s.lightStatus ? 'Đèn đang sáng' : 'Đèn đang tắt'),
        currentValueText: s.lightStatus ? 'ĐANG BẬT' : 'ĐANG TẮT',
        lastUpdatedText: lastUp,
        description:
            'Cung cấp ánh sáng cho cá và cây thủy sinh phát triển theo đúng nhịp ngày đêm tự nhiên.',
        configSummary: 'Chế độ hiện tại: $lightModeLabel',
      ),
    ];
  }

  // ── NHẬT KÝ SỰ KIỆN & THÔNG BÁO HỆ THỐNG ──

  void _addEvent({
    required String eventType,
    required String title,
    required String description,
    required EventSeverity severity,
  }) {
    final item = EventLogItem(
      id: 'EV-${DateTime.now().millisecondsSinceEpoch}',
      eventType: eventType,
      title: title,
      description: description,
      timestamp: DateTime.now(),
      severity: severity,
    );
    _events.insert(0, item);
    if (_events.length > 150) _events.removeLast();
    _persistEvents();
  }

  Future<void> clearEvents() async {
    _events.clear();
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('beca_events_v5');
  }

  Future<void> _persistEvents() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        'beca_events_v5',
        jsonEncode(_events.map((e) => e.toJson()).toList()),
      );
    } catch (_) {}
  }

  Future<void> _persistAiRecords() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        'beca_ai_records_v5',
        jsonEncode(_aiRecords.map((e) => e.toJson()).toList()),
      );
    } catch (_) {}
  }

  void _notifyUser(String title, String body) {
    if (!_notificationsEnabled || _state.notifMuted) return;
    showLocalNotification(title, body);
  }

  @override
  void dispose() {
    for (final sub in _subs) {
      sub.cancel();
    }
    _watchdogTimer?.cancel();
    super.dispose();
  }
}

/// InheritedNotifier cung cấp AquariumController cho toàn bộ cây Widget
class AquariumScope extends InheritedNotifier<AquariumController> {
  const AquariumScope({
    super.key,
    required AquariumController controller,
    required super.child,
  }) : super(notifier: controller);

  static AquariumController of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<AquariumScope>();
    assert(scope != null, 'Không tìm thấy AquariumScope trong cây Widget.');
    return scope!.notifier!;
  }
}

