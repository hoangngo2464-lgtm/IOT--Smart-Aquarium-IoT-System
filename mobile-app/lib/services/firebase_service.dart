// lib/services/firebase_service.dart
// Repository dữ liệu hợp nhất cho App BECA Smart Aquarium v5.0:
//   - Mặc định kết nối trực tiếp BECA Self-Hosted Server qua đường hầm Ngrok (WebSocket SSL + REST API bảo mật)
//   - Vẫn giữ khả năng chuyển về Firebase Realtime Database nếu tắt useBecaServer

import 'dart:async';
import 'dart:convert';
import 'package:firebase_database/firebase_database.dart';
import 'package:http/http.dart' as http;
import 'package:web_socket_channel/web_socket_channel.dart';
import '../models/aquarium_state.dart';

class FirebaseService {
  // ── Cấu hình kết nối trực tiếp BECA Server (Ngrok cố định) ──
  static bool useBecaServer = true;
  static String serverHttpUrl = 'https://botany-talisman-frugally.ngrok-free.dev';
  static String serverApiKey = 'beca2026';

  static FirebaseDatabase get _db => FirebaseDatabase.instance;

  static final StreamController<bool> _connCtrl = StreamController<bool>.broadcast();
  static final StreamController<Map<dynamic, dynamic>?> _rtCtrl =
      StreamController<Map<dynamic, dynamic>?>.broadcast();
  static final StreamController<Map<dynamic, dynamic>?> _cfgCtrl =
      StreamController<Map<dynamic, dynamic>?>.broadcast();
  static final StreamController<Map<dynamic, dynamic>?> _otaCtrl =
      StreamController<Map<dynamic, dynamic>?>.broadcast();
  static final StreamController<List<HistoryEntry>> _histCtrl =
      StreamController<List<HistoryEntry>>.broadcast();

  static WebSocketChannel? _wsChannel;
  static StreamSubscription<dynamic>? _wsSub;
  static Timer? _reconnectTimer;
  static Timer? _pingTimer;
  static bool _wsStarted = false;
  static bool _wsConnected = false;

  static Map<String, String> _headers({bool jsonBody = false}) => {
        'ngrok-skip-browser-warning': 'true',
        if (serverApiKey.isNotEmpty) 'X-BECA-KEY': serverApiKey,
        if (jsonBody) 'Content-Type': 'application/json',
      };

  static void _ensureServerConnected() {
    if (_wsStarted) return;
    _wsStarted = true;
    _connectWs();
    _fetchInitialHistory();
  }

  static void _connectWs() {
    _reconnectTimer?.cancel();
    _pingTimer?.cancel();
    try {
      _wsSub?.cancel();
      _wsChannel?.sink.close();
    } catch (_) {}

    final cleanHttp = serverHttpUrl.replaceAll(RegExp(r'/+$'), '');
    final wsBase = cleanHttp.replaceFirst(RegExp(r'^http', caseSensitive: false), 'ws');
    final uri = Uri.parse(
        '$wsBase/ws?role=client&key=${Uri.encodeQueryComponent(serverApiKey)}');

    try {
      _wsChannel = WebSocketChannel.connect(uri);
      _wsConnected = true;
      _connCtrl.add(true);

      _pingTimer = Timer.periodic(const Duration(seconds: 25), (_) {
        if (_wsConnected && _wsChannel != null) {
          try {
            _wsChannel!.sink.add(jsonEncode({'type': 'ping'}));
          } catch (_) {}
        }
      });

      _wsSub = _wsChannel!.stream.listen(
        (raw) {
          _wsConnected = true;
          _connCtrl.add(true);
          _handleWsPacket(raw.toString());
        },
        onError: (_) => _scheduleReconnect(),
        onDone: _scheduleReconnect,
        cancelOnError: false,
      );
    } catch (_) {
      _scheduleReconnect();
    }
  }

  static void _scheduleReconnect() {
    _wsConnected = false;
    _connCtrl.add(false);
    _pingTimer?.cancel();
    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(const Duration(seconds: 4), _connectWs);
  }

  static void _handleWsPacket(String raw) {
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return;
      final event = decoded['event']?.toString() ?? '';
      final data = decoded['data'];

      if (event == 'init_snapshot' && data is Map) {
        if (data['realtime'] is Map) {
          final rt = Map<dynamic, dynamic>.from(data['realtime'] as Map);
          if (data['esp32Online'] == false) rt['offline'] = true;
          _rtCtrl.add(rt);
        }
        if (data['config'] is Map) {
          _cfgCtrl.add(Map<dynamic, dynamic>.from(data['config'] as Map));
        }
        if (data['ota_status'] is Map) {
          _otaCtrl.add(Map<dynamic, dynamic>.from(data['ota_status'] as Map));
        }
      } else if (event == 'realtime' && data is Map) {
        _rtCtrl.add(Map<dynamic, dynamic>.from(data));
      } else if (event == 'device_status' && data is Map) {
        final online = data['online'] == true;
        if (!online) {
          _rtCtrl.add({'offline': true});
        }
      } else if (event == 'config' && data is Map) {
        _cfgCtrl.add(Map<dynamic, dynamic>.from(data));
      } else if (event == 'ota_status' && data is Map) {
        _otaCtrl.add(Map<dynamic, dynamic>.from(data));
      } else if (event == 'history_append' || event == 'history_imported') {
        _fetchInitialHistory();
      }
    } catch (_) {}
  }

  static Future<void> _fetchInitialHistory() async {
    try {
      final cleanHttp = serverHttpUrl.replaceAll(RegExp(r'/+$'), '');
      final res = await http
          .get(Uri.parse('$cleanHttp/api/history?limit=1500'), headers: _headers())
          .timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final list = body is Map ? body['entries'] : null;
        if (list is List) {
          final entries = list
              .whereType<Map>()
              .where((e) => e['tds'] != null)
              .map((e) => HistoryEntry.fromMap(e))
              .toList()
            ..sort((a, b) => a.ts.compareTo(b.ts));
          _histCtrl.add(entries);
        }
      }
    } catch (_) {}
  }

  static Future<void> _sendConfigPatch(Map<String, dynamic> patch) async {
    // Ưu tiên đẩy qua WebSocket đang mở (tức thì <1s, 0 tốn request HTTP Ngrok)
    if (_wsConnected && _wsChannel != null) {
      try {
        _wsChannel!.sink.add(jsonEncode({'type': 'set_config', 'data': patch}));
        return;
      } catch (_) {}
    }
    final cleanHttp = serverHttpUrl.replaceAll(RegExp(r'/+$'), '');
    final res = await http
        .patch(
          Uri.parse('$cleanHttp/api/config'),
          headers: _headers(jsonBody: true),
          body: jsonEncode(patch),
        )
        .timeout(const Duration(seconds: 10));
    if (res.statusCode >= 400) {
      throw Exception('BECA Server trả về lỗi HTTP ${res.statusCode}');
    }
  }

  /// Theo dõi trạng thái kết nối thực tế tới máy chủ
  static Stream<bool> connectionStream() {
    if (useBecaServer) {
      _ensureServerConnected();
      return _connCtrl.stream;
    }
    return _db.ref('.info/connected').onValue.map((event) => event.snapshot.value == true);
  }

  /// Lắng nghe dữ liệu /realtime từ ESP32
  static Stream<Map<dynamic, dynamic>?> realtimeRawStream() {
    if (useBecaServer) {
      _ensureServerConnected();
      return _rtCtrl.stream;
    }
    return _db.ref('realtime').onValue.map((event) {
      final val = event.snapshot.value;
      return val is Map ? val : null;
    });
  }

  /// Lắng nghe cấu hình /config
  static Stream<Map<dynamic, dynamic>?> configRawStream() {
    if (useBecaServer) {
      _ensureServerConnected();
      return _cfgCtrl.stream;
    }
    return _db.ref('config').onValue.map((event) {
      final val = event.snapshot.value;
      return val is Map ? val : null;
    });
  }

  /// Lắng nghe tiến độ OTA /ota_status
  static Stream<Map<dynamic, dynamic>?> otaRawStream() {
    if (useBecaServer) {
      _ensureServerConnected();
      return _otaCtrl.stream;
    }
    return _db.ref('ota_status').onValue.map((event) {
      final val = event.snapshot.value;
      return val is Map ? val : null;
    });
  }

  /// Lắng nghe lịch sử /History phục vụ biểu đồ
  static Stream<List<HistoryEntry>> historyStream() {
    if (useBecaServer) {
      _ensureServerConnected();
      return _histCtrl.stream;
    }
    return _db.ref('History').onValue.map((event) {
      final raw = event.snapshot.value;
      if (raw is! Map) return <HistoryEntry>[];
      final entries = raw.values
          .whereType<Map>()
          .where((e) => e['tds'] != null)
          .map((e) => HistoryEntry.fromMap(e))
          .toList()
        ..sort((a, b) => a.ts.compareTo(b.ts));
      return entries;
    });
  }

  // ── Các lệnh ghi cấu hình và điều khiển ──

  static Future<void> setControlMode(int mode) async {
    if (useBecaServer) {
      await _sendConfigPatch({'ControlMode': mode});
      return;
    }
    await _db.ref('config/ControlMode').set(mode);
  }

  static Future<void> setLightMode(int mode) async {
    if (useBecaServer) {
      await _sendConfigPatch({'LightMode': mode});
      return;
    }
    await _db.ref('config/LightMode').set(mode);
  }

  static Future<void> setSchedule(int onHour, int offHour) async {
    if (useBecaServer) {
      await _sendConfigPatch({'onHour': onHour, 'offHour': offHour});
      return;
    }
    await Future.wait([
      _db.ref('config/onHour').set(onHour),
      _db.ref('config/offHour').set(offHour),
    ]);
  }

  static Future<void> setThresholds(double tdsTh, double turbTh) async {
    if (useBecaServer) {
      await _sendConfigPatch({'tdsTh': tdsTh, 'turbTh': turbTh});
      return;
    }
    await Future.wait([
      _db.ref('config/tdsTh').set(tdsTh),
      _db.ref('config/turbTh').set(turbTh),
    ]);
  }

  static Future<void> setNotifMuted(bool muted) async {
    if (useBecaServer) {
      await _sendConfigPatch({'notifMuted': muted});
      return;
    }
    await _db.ref('config/notifMuted').set(muted);
  }

  static Future<void> triggerOTA({
    required String version,
    required String url,
    String? note,
  }) async {
    final cleanVer = version.replaceFirst(RegExp(r'^[vV]'), '').trim();
    if (useBecaServer) {
      await _sendConfigPatch({
        'otaVersion': cleanVer,
        'otaUrl': url.trim(),
        if (note != null) 'otaNote': note.trim(),
        'otaStatus': 1,
        'otaProgress': 0,
      });
      return;
    }
    await Future.wait([
      _db.ref('config/otaVersion').set(cleanVer),
      _db.ref('config/otaUrl').set(url.trim()),
      if (note != null) _db.ref('config/otaNote').set(note.trim()),
      _db.ref('ota_status').set({'status': 1, 'progress': 0}),
    ]);
  }

  static Future<void> resetOtaQueue() async {
    if (useBecaServer) {
      await _sendConfigPatch({'otaUrl': '', 'otaStatus': 0, 'otaProgress': 0});
      return;
    }
    await Future.wait([
      _db.ref('config/otaUrl').set(''),
      _db.ref('ota_status').set({'status': 0, 'progress': 0}),
    ]);
  }
}
