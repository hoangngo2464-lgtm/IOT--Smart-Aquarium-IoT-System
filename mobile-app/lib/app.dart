// lib/app.dart
// Ứng dụng BECA Smart Aquarium v5.0 — Bottom Navigation 5 Tab chuẩn thiết kế thân thiện người dùng

import 'package:flutter/material.dart';
import 'screens/ai_analytics_screen.dart';
import 'screens/devices_screen.dart';
import 'screens/events_screen.dart';
import 'screens/monitoring_screen.dart';
import 'screens/overview_screen.dart';
import 'screens/settings_screen.dart';
import 'services/aquarium_controller.dart';
import 'theme.dart';

class BecaApp extends StatefulWidget {
  const BecaApp({super.key});

  @override
  State<BecaApp> createState() => _BecaAppState();
}

class _BecaAppState extends State<BecaApp> {
  late final AquariumController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AquariumController();
    _controller.initialize();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AquariumScope(
      controller: _controller,
      child: MaterialApp(
        title: 'BECA Smart Aquarium',
        debugShowCheckedModeBanner: false,
        theme: buildLightTheme(),
        home: const MainNavigationShell(),
      ),
    );
  }
}

class MainNavigationShell extends StatefulWidget {
  const MainNavigationShell({super.key});

  @override
  State<MainNavigationShell> createState() => _MainNavigationShellState();
}

class _MainNavigationShellState extends State<MainNavigationShell> {
  int _selectedIndex = 0;

  void _openSettings(BuildContext context) {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const SettingsScreen()),
    );
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = AquariumScope.of(context);
    final warnCount = ctrl.unreadWarningCount;

    final pages = [
      OverviewScreen(
        onOpenEvents: () => setState(() => _selectedIndex = 4),
        onOpenSettings: () => _openSettings(context),
      ),
      const DevicesScreen(),
      const MonitoringScreen(),
      AiAnalyticsScreen(
        onOpenSettings: () => _openSettings(context),
      ),
      const EventsScreen(),
    ];

    return Scaffold(
      body: IndexedStack(
        index: _selectedIndex,
        children: pages,
      ),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          border: Border(top: BorderSide(color: AppColors.border, width: 1)),
        ),
        child: NavigationBar(
          selectedIndex: _selectedIndex,
          onDestinationSelected: (idx) => setState(() => _selectedIndex = idx),
          destinations: [
            const NavigationDestination(
              icon: Icon(Icons.dashboard_outlined),
              selectedIcon: Icon(Icons.dashboard_rounded),
              label: 'Tổng quan',
            ),
            const NavigationDestination(
              icon: Icon(Icons.devices_outlined),
              selectedIcon: Icon(Icons.devices_rounded),
              label: 'Thiết bị',
            ),
            const NavigationDestination(
              icon: Icon(Icons.show_chart_rounded),
              selectedIcon: Icon(Icons.stacked_line_chart_rounded),
              label: 'Giám sát',
            ),
            const NavigationDestination(
              icon: Icon(Icons.auto_awesome_outlined),
              selectedIcon: Icon(Icons.auto_awesome_rounded),
              label: 'AI & Phân tích',
            ),
            NavigationDestination(
              icon: Badge(
                isLabelVisible: warnCount > 0,
                label: Text('$warnCount'),
                child: const Icon(Icons.receipt_long_outlined),
              ),
              selectedIcon: Badge(
                isLabelVisible: warnCount > 0,
                label: Text('$warnCount'),
                child: const Icon(Icons.receipt_long_rounded),
              ),
              label: 'Nhật ký',
            ),
          ],
        ),
      ),
    );
  }
}
