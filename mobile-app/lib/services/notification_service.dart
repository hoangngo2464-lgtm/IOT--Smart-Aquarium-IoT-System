import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

class NotificationService {
  static final FlutterLocalNotificationsPlugin _plugin =
      FlutterLocalNotificationsPlugin();

  static Future<void> initialize() async {
    if (kIsWeb) return;
    const androidSettings = AndroidInitializationSettings('@mipmap/ic_launcher');
    const settings = InitializationSettings(android: androidSettings);
    await _plugin.initialize(settings);
  }

  static Future<void> showLocalNotification(
    String title,
    String body, {
    String? payload,
  }) async {
    if (kIsWeb) return;
    const androidDetails = AndroidNotificationDetails(
      'beca_iot_channel',
      'Be Ca IoT Canh Bao',
      channelDescription: 'Canh bao khi thong so nuoc vuot nguong',
      importance: Importance.high,
      priority: Priority.high,
      ticker: 'ticker',
    );

    await _plugin.show(
      0,
      title,
      body,
      const NotificationDetails(android: androidDetails),
      payload: payload,
    );
  }
}

Future<void> showLocalNotification(
  String title,
  String body, {
  String? payload,
}) {
  return NotificationService.showLocalNotification(
    title,
    body,
    payload: payload,
  );
}
