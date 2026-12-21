import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart' show kIsWeb, debugPrint;
import 'package:flutter/material.dart';

import 'app.dart';
import 'firebase_options.dart';
import 'services/notification_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  String? startupError;

  // Khởi tạo Firebase: nếu lỗi thì KHÔNG để app treo màn hình trắng
  try {
    await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    ).timeout(const Duration(seconds: 15));
  } catch (e) {
    startupError = 'Lỗi khởi tạo Firebase:\n$e';
    debugPrint(startupError);
  }

  // Khởi tạo thông báo: lỗi thì bỏ qua, app vẫn chạy
  if (!kIsWeb) {
    try {
      await NotificationService.initialize()
          .timeout(const Duration(seconds: 5));
    } catch (e) {
      debugPrint('Lỗi khởi tạo thông báo: $e');
    }
  }

  if (startupError != null) {
    runApp(_StartupErrorApp(message: startupError));
  } else {
    runApp(const BecaApp());
  }
}

/// Màn hình hiển thị lỗi khởi động (thay cho màn hình trắng)
class _StartupErrorApp extends StatelessWidget {
  final String message;
  const _StartupErrorApp({required this.message});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        backgroundColor: const Color(0xFF0B1E33),
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Center(
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.error_outline,
                        color: Colors.redAccent, size: 64),
                    const SizedBox(height: 16),
                    const Text(
                      'Không thể khởi động ứng dụng',
                      style: TextStyle(
                          color: Colors.white,
                          fontSize: 20,
                          fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 12),
                    SelectableText(
                      message,
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Colors.white70),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
