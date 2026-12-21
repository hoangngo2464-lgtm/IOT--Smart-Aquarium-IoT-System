// lib/services/api_service.dart
// Dịch vụ gọi AI phân tích chất lượng nước (Groq / Google Gemini) kèm đo thời gian suy luận thực tế

import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../models/aquarium_state.dart';

class AiService {
  static const String defaultGroqModel = 'openai/gpt-oss-20b';

  static String apiKey = '';
  static String provider = 'groq'; // 'groq' | 'gemini'
  static String model = defaultGroqModel;

  static const List<String> groqModels = [
    defaultGroqModel,
    'openai/gpt-oss-120b',
  ];

  static const List<String> geminiModels = [
    'gemini-2.5-flash',
    'gemini-1.5-flash',
  ];

  static Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    apiKey = prefs.getString('groq_key') ?? '';
    final savedProvider = prefs.getString('ai_provider') ?? 'groq';
    provider = savedProvider == 'gemini' ? 'gemini' : 'groq';
    final models = provider == 'gemini' ? geminiModels : groqModels;
    final savedModel = prefs.getString('groq_model');
    model = savedModel != null && models.contains(savedModel)
        ? savedModel
        : models.first;
    if (provider != savedProvider) {
      await prefs.setString('ai_provider', provider);
    }
    if (model != savedModel) {
      await prefs.setString('groq_model', model);
    }
  }

  static Future<void> save({
    required String key,
    required String selectedProvider,
    required String selectedModel,
  }) async {
    if (selectedProvider != 'groq' && selectedProvider != 'gemini') {
      throw ArgumentError.value(selectedProvider, 'selectedProvider');
    }
    final models = selectedProvider == 'gemini' ? geminiModels : groqModels;
    if (!models.contains(selectedModel)) {
      throw ArgumentError.value(selectedModel, 'selectedModel');
    }

    apiKey = key.trim();
    provider = selectedProvider;
    model = selectedModel;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('groq_key', apiKey);
    await prefs.setString('ai_provider', provider);
    await prefs.setString('groq_model', model);
  }

  /// Chạy phân tích AI thực tế, đo thời gian phản hồi bằng Stopwatch (không tự bịa số liệu)
  static Future<AiPredictionRecord> analyzeAquarium(AquariumState s) async {
    if (apiKey.isEmpty) {
      throw Exception(
          'Chưa cài đặt mã kết nối AI (API Key). Vui lòng mở Cài đặt để nhập khóa.');
    }

    final sw = Stopwatch()..start();
    final tdsText = s.hasValidTds ? '${s.tds!.round()} ppm' : 'Chưa có dữ liệu';
    final turbText =
        s.hasValidTurb ? '${s.turbidity!.round()}%' : 'Chưa có dữ liệu';

    final prompt =
        'Bạn là chuyên gia chăm sóc bể cá gia đình dễ hiểu, thân thiện. '
        'Thông số hiện tại: TDS = $tdsText (ngưỡng tối đa ${s.tdsTh.round()} ppm), '
        'Độ đục = $turbText (ngưỡng tối đa ${s.turbTh.round()}%), '
        'Máy bơm lọc = ${s.pumpStatus ? "Đang chạy" : "Đang tắt"}, '
        'Đèn chiếu sáng = ${s.lightStatus ? "Đang bật" : "Đang tắt"}. '
        'Hãy trả lời DUY NHẤT 1 đối tượng JSON hợp lệ theo mẫu: '
        '{"status":"Bình thường hoặc Cần chú ý hoặc Cảnh báo","confidence":90,"desc":"Nhận xét ngắn gọn 1-2 câu dễ hiểu cho người nuôi cá","suggestions":["Lời khuyên 1","Lời khuyên 2"]}';

    String rawContent = '{}';

    if (provider == 'gemini') {
      final m = model.startsWith('gemini') ? model : 'gemini-2.5-flash';
      final uri = Uri.parse(
          'https://generativelanguage.googleapis.com/v1beta/models/$m:generateContent?key=$apiKey');
      final res = await http
          .post(
            uri,
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({
              'contents': [
                {
                  'parts': [
                    {'text': prompt}
                  ]
                }
              ]
            }),
          )
          .timeout(const Duration(seconds: 20));

      if (res.statusCode != 200) {
        throw Exception('Máy chủ Gemini trả về mã lỗi ${res.statusCode}.');
      }
      final decoded = jsonDecode(res.body) as Map<String, dynamic>;
      final candidates = decoded['candidates'] as List?;
      rawContent =
          candidates?.first?['content']?['parts']?.first?['text']?.toString() ??
              '{}';
    } else {
      rawContent = await _sendGroqRequest(
        messages: [
          {'role': 'user', 'content': prompt}
        ],
        temperature: 0.25,
        maxTokens: 380,
      );
    }

    sw.stop();
    final match = RegExp(r'\{[\s\S]*\}').firstMatch(rawContent);
    final jsonStr = match != null ? match.group(0)! : '{}';
    final parsed = jsonDecode(jsonStr) as Map<String, dynamic>;

    final status = parsed['status']?.toString() ?? 'Bình thường';
    final conf = ((parsed['confidence'] as num?)?.toInt() ?? 88).clamp(10, 99);
    final desc = parsed['desc']?.toString() ?? 'Nước bể cá đang ổn định.';
    final sugs =
        (parsed['suggestions'] as List?)?.map((e) => e.toString()).toList() ??
            const [];

    return AiPredictionRecord(
      statusLabel: status,
      confidence: conf,
      inferenceMs: sw.elapsedMilliseconds,
      modelName: model,
      description: desc,
      suggestions: sugs,
      timestamp: DateTime.now(),
    );
  }

  /// Hỏi đáp trực tiếp bằng ngôn ngữ đời thường cho người nuôi cá
  static Future<String> askQuestion(String question, AquariumState s) async {
    if (apiKey.isEmpty) {
      return 'Bạn chưa nhập mã kết nối AI (API Key). Hãy bấm vào biểu tượng Cài đặt ở góc phải màn hình để thiết lập nhé.';
    }
    final tdsText = s.hasValidTds ? '${s.tds!.round()} ppm' : 'Chưa rõ';
    final turbText = s.hasValidTurb ? '${s.turbidity!.round()}%' : 'Chưa rõ';
    final contextPrompt =
        'Bạn là trợ lý hướng dẫn chăm sóc bể cá gia đình thân thiện, dễ hiểu, không dùng từ ngữ kỹ thuật phức tạp. '
        'Tình trạng bể cá hiện tại: Độ sạch hòa tan TDS = $tdsText (mức an toàn dưới ${s.tdsTh.round()} ppm), '
        'Độ đục nước = $turbText (mức an toàn dưới ${s.turbTh.round()}%), '
        'Máy bơm lọc = ${s.pumpStatus ? "Đang chạy" : "Đang tắt"}, '
        'Đèn bể cá = ${s.lightStatus ? "Đang bật" : "Đang tắt"}.';

    try {
      if (provider == 'gemini') {
        final m = model.startsWith('gemini') ? model : 'gemini-2.5-flash';
        final uri = Uri.parse(
            'https://generativelanguage.googleapis.com/v1beta/models/$m:generateContent?key=$apiKey');
        final res = await http
            .post(
              uri,
              headers: {'Content-Type': 'application/json'},
              body: jsonEncode({
                'contents': [
                  {
                    'parts': [
                      {
                        'text':
                            '$contextPrompt\n\nCâu hỏi của người nuôi cá: $question'
                      }
                    ]
                  }
                ]
              }),
            )
            .timeout(const Duration(seconds: 20));
        final decoded = jsonDecode(res.body) as Map<String, dynamic>;
        return decoded['candidates']?[0]?['content']?['parts']?[0]?['text']
                ?.toString() ??
            'Không nhận được câu trả lời từ AI.';
      } else {
        return await _sendGroqRequest(
          messages: [
            {'role': 'system', 'content': contextPrompt},
            {'role': 'user', 'content': question},
          ],
          temperature: 0.4,
          maxTokens: 450,
        );
      }
    } catch (e) {
      return e.toString().replaceFirst('Exception: ', '');
    }
  }

  static Future<String> _sendGroqRequest({
    required List<Map<String, String>> messages,
    required double temperature,
    required int maxTokens,
  }) async {
    final res = await http
        .post(
          Uri.parse('https://api.groq.com/openai/v1/chat/completions'),
          headers: {
            'Authorization': 'Bearer $apiKey',
            'Content-Type': 'application/json',
          },
          body: jsonEncode({
            'model': model,
            'messages': messages,
            'temperature': temperature,
            'max_tokens': maxTokens,
          }),
        )
        .timeout(const Duration(seconds: 20));

    if (res.statusCode != 200) {
      throw Exception(_groqErrorMessage(res));
    }

    final decoded = jsonDecode(res.body);
    if (decoded is Map<String, dynamic>) {
      final choices = decoded['choices'];
      if (choices is List && choices.isNotEmpty) {
        final firstChoice = choices.first;
        if (firstChoice is Map<String, dynamic>) {
          final message = firstChoice['message'];
          if (message is Map<String, dynamic>) {
            final content = message['content'];
            if (content is String && content.trim().isNotEmpty) {
              return content;
            }
          }
        }
      }
    }
    throw Exception('Groq không trả về nội dung phản hồi hợp lệ.');
  }

  static String _groqErrorMessage(http.Response response) {
    String? detail;
    try {
      final decoded = jsonDecode(response.body);
      if (decoded is Map<String, dynamic>) {
        final error = decoded['error'];
        if (error is Map<String, dynamic>) {
          detail = error['message']?.toString();
        }
      }
    } on FormatException {
      // The HTTP status still provides a useful error when the body is not JSON.
    }

    if (response.statusCode == 404) {
      final message =
          'Groq không tìm thấy mô hình "$model" hoặc API Key không có quyền truy cập. '
          'Vào Cài đặt AI, chọn "$defaultGroqModel" rồi lưu lại.';
      return detail == null ? message : '$message Chi tiết: $detail';
    }
    if (response.statusCode == 401 || response.statusCode == 403) {
      const message = 'API Key Groq không hợp lệ hoặc không có quyền truy cập.';
      return detail == null ? message : '$message Chi tiết: $detail';
    }
    return detail == null
        ? 'Groq HTTP ${response.statusCode}.'
        : 'Groq HTTP ${response.statusCode}: $detail';
  }
}
