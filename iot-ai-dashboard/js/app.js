/* ==========================================================================
   js/app.js — Application Bootstrapper & Reactive Lifecycle Orchestrator
   ========================================================================== */

import { store } from "./data.js";
import { charts } from "./charts.js";
import { initNavigation, renderChromeStatus } from "./navigation.js";
import { initDashboard, renderDashboard } from "./dashboard.js";
import { initDevices, renderDevices } from "./devices.js";
import { initOta, renderOta } from "./ota.js";
import { initMonitoring, renderMonitoring } from "./monitoring.js";
import { initAiMonitoring, renderAiMonitoring } from "./ai-monitoring.js";
import { initAnalytics, renderAnalytics, exportAnalyticsCSV } from "./analytics.js";
import { initEvents, renderEvents } from "./events.js";
import { initSettings, renderSettings } from "./settings.js";

function bootstrap() {
  // 1. Render minimal monochrome Lucide Icons
  if (window.lucide) {
    window.lucide.createIcons();
  }

  // 2. Initialize Chart.js canvases
  charts.initAll();

  // 3. Initialize Navigation & All Feature Modules
  initNavigation(exportAnalyticsCSV);
  initDashboard();
  initDevices();
  initOta();
  initMonitoring();
  initAiMonitoring();
  initAnalytics();
  initEvents();
  initSettings();

  // 4. Subscribe UI views to Central Data Store updates
  store.subscribe((topic) => {
    renderChromeStatus();
    renderDashboard();

    if (topic !== "tick") {
      renderDevices();
      renderOta();
      renderAiMonitoring();
      renderEvents();
      renderSettings(topic);
    }

    if (topic === "init" || topic === "history" || topic === "events" || topic === "settings") {
      renderAnalytics();
    }

    renderMonitoring();
  });

  // 5. Start Data Layer (Firebase RTDB + Watchdog + Periodic Telemetry)
  store.init();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}

