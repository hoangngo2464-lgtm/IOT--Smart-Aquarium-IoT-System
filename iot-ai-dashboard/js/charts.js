/* ==========================================================================
   js/charts.js — Centralized Chart.js Manager
   Clean SaaS styling, zero clutter, tabular monospace axes, multi-series
   ========================================================================== */

Chart.defaults.font.family = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
Chart.defaults.color = "#64748B";
Chart.defaults.borderColor = "#E2E8F0";

const PALETTE = {
  primary:     "#2563EB",
  primaryFill: "rgba(37, 99, 235, 0.08)",
  teal:        "#0D9488",
  tealFill:    "rgba(13, 148, 136, 0.08)",
  success:     "#16A34A",
  warning:     "#F59E0B",
  danger:      "#DC2626",
  slate:       "#64748B",
  muted:       "#CBD5E1"
};

class ChartManager {
  constructor() {
    this.instances = {};
  }

  _destroyIfExists(key) {
    if (this.instances[key]) {
      this.instances[key].destroy();
      delete this.instances[key];
    }
  }

  initAll() {
    this._initDeviceDoughnut();
    this._initDashMainLine();
    this._initRealtimeStream();
    this._initAiClassBar();
    this._initAnalyticsHistory();
    this._initAnalyticsEvents();
  }

  /* 1. Dashboard: Device Status Doughnut */
  _initDeviceDoughnut() {
    const el = document.getElementById("deviceStatusDoughnut");
    if (!el) return;
    this._destroyIfExists("doughnut");
    this.instances.doughnut = new Chart(el, {
      type: "doughnut",
      data: {
        labels: ["Online", "Warning", "Offline", "Error"],
        datasets: [{
          data: [1, 0, 0, 0],
          backgroundColor: [PALETTE.success, PALETTE.warning, PALETTE.slate, PALETTE.danger],
          borderWidth: 2,
          borderColor: "#FFFFFF",
          hoverOffset: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "72%",
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#0F172A",
            padding: 10,
            cornerRadius: 6
          }
        }
      }
    });
  }

  updateDeviceDoughnut(counts) {
    const c = this.instances.doughnut;
    if (!c) return;
    c.data.datasets[0].data = [counts.online, counts.warning, counts.offline, counts.error];
    c.update("none");
  }

  /* 2. Dashboard: Main Dual-Axis Line Chart */
  _initDashMainLine() {
    const el = document.getElementById("dashMainLineChart");
    if (!el) return;
    this._destroyIfExists("dashLine");
    this.instances.dashLine = new Chart(el, {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "TDS (ppm)",
            data: [],
            borderColor: PALETTE.primary,
            backgroundColor: PALETTE.primaryFill,
            borderWidth: 2,
            pointRadius: 2,
            pointHoverRadius: 4,
            tension: 0.3,
            fill: true,
            yAxisID: "yTds"
          },
          {
            label: "Độ đục (%)",
            data: [],
            borderColor: PALETTE.teal,
            backgroundColor: PALETTE.tealFill,
            borderWidth: 2,
            pointRadius: 2,
            pointHoverRadius: 4,
            tension: 0.3,
            fill: false,
            yAxisID: "yTurb"
          }
        ]
      },
      options: this._dualLineOptions("TDS (ppm)", "Độ đục (%)")
    });
  }

  updateDashMainLine(labels, tdsArr, turbArr) {
    const c = this.instances.dashLine;
    if (!c) return;
    c.data.labels = labels;
    c.data.datasets[0].data = tdsArr;
    c.data.datasets[1].data = turbArr;
    c.update("none");
  }

  /* 3. Real-time Monitoring: Sliding Window Chart */
  _initRealtimeStream() {
    const el = document.getElementById("realtimeStreamChart");
    if (!el) return;
    this._destroyIfExists("stream");
    this.instances.stream = new Chart(el, {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "Kênh 1",
            data: [],
            borderColor: PALETTE.primary,
            backgroundColor: PALETTE.primaryFill,
            borderWidth: 2,
            pointRadius: 2,
            tension: 0.25,
            fill: true,
            yAxisID: "yLeft"
          },
          {
            label: "Kênh 2",
            data: [],
            borderColor: PALETTE.warning,
            borderWidth: 2,
            pointRadius: 2,
            tension: 0.25,
            fill: false,
            yAxisID: "yRight"
          }
        ]
      },
      options: this._dualLineOptions("Giá trị kênh 1", "Giá trị kênh 2", "yLeft", "yRight")
    });
  }

  updateRealtimeStream({ labels, s1Label, s1Data, s1Unit, s2Label, s2Data, s2Unit }) {
    const c = this.instances.stream;
    if (!c) return;
    c.data.labels = labels;
    c.data.datasets[0].label = `${s1Label} (${s1Unit})`;
    c.data.datasets[0].data = s1Data;
    c.data.datasets[1].label = `${s2Label} (${s2Unit})`;
    c.data.datasets[1].data = s2Data;
    c.options.scales.yLeft.title.text = `${s1Label} (${s1Unit})`;
    c.options.scales.yRight.title.text = `${s2Label} (${s2Unit})`;
    c.update("none");
  }

  /* 4. AI Model Monitoring: Prediction Class Bar Chart */
  _initAiClassBar() {
    const el = document.getElementById("aiClassBarChart");
    if (!el) return;
    this._destroyIfExists("aiBar");
    this.instances.aiBar = new Chart(el, {
      type: "bar",
      data: {
        labels: ["Optimal", "Moderate", "Critical"],
        datasets: [{
          label: "Số lượt dự đoán",
          data: [0, 0, 0],
          backgroundColor: [PALETTE.success, PALETTE.warning, PALETTE.danger],
          borderRadius: 6,
          barThickness: 32
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false }
        },
        scales: {
          x: { grid: { display: false } },
          y: {
            beginAtZero: true,
            ticks: { precision: 0 },
            title: { display: true, text: "Số lượt" }
          }
        }
      }
    });
  }

  updateAiClassBar(optimal, moderate, critical) {
    const c = this.instances.aiBar;
    if (!c) return;
    c.data.datasets[0].data = [optimal, moderate, critical];
    c.update("none");
  }

  /* 5. Data Analytics: Multi-Day Historical Chart (with Day Slider) */
  _initAnalyticsHistory() {
    const el = document.getElementById("analyticsHistoryChart");
    if (!el) return;
    this._destroyIfExists("analyticsHist");
    this.instances.analyticsHist = new Chart(el, {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "TDS (ppm)",
            data: [],
            borderColor: PALETTE.primary,
            backgroundColor: PALETTE.primaryFill,
            borderWidth: 2,
            pointRadius: 2,
            tension: 0.3,
            fill: true,
            yAxisID: "yTds"
          },
          {
            label: "Độ đục (%)",
            data: [],
            borderColor: PALETTE.teal,
            backgroundColor: PALETTE.tealFill,
            borderWidth: 2,
            pointRadius: 2,
            tension: 0.3,
            fill: false,
            yAxisID: "yTurb"
          }
        ]
      },
      options: this._dualLineOptions("TDS (ppm)", "Độ đục (%)")
    });
  }

  updateAnalyticsHistory(labels, tdsArr, turbArr, filterChannel = "all") {
    const c = this.instances.analyticsHist;
    if (!c) return;
    c.data.labels = labels;
    c.data.datasets[0].data = tdsArr;
    c.data.datasets[0].hidden = filterChannel === "turb";
    c.data.datasets[1].data = turbArr;
    c.data.datasets[1].hidden = filterChannel === "tds";
    c.options.scales.yTds.display = filterChannel !== "turb";
    c.options.scales.yTurb.display = filterChannel !== "tds";
    c.update("none");
  }

  /* 6. Data Analytics: Events Breakdown Chart */
  _initAnalyticsEvents() {
    const el = document.getElementById("analyticsEventsChart");
    if (!el) return;
    this._destroyIfExists("analyticsEvents");
    this.instances.analyticsEvents = new Chart(el, {
      type: "bar",
      data: {
        labels: ["Connected", "Disconnected", "Warning", "Control", "AI", "Error"],
        datasets: [{
          label: "Sự kiện",
          data: [0, 0, 0, 0, 0, 0],
          backgroundColor: PALETTE.primary,
          borderRadius: 5,
          barThickness: 24
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: "Số sự kiện" } }
        }
      }
    });
  }

  updateAnalyticsEvents(countsArr) {
    const c = this.instances.analyticsEvents;
    if (!c) return;
    c.data.datasets[0].data = countsArr;
    c.update("none");
  }

  /* Shared Dual-Axis Line Chart Options */
  _dualLineOptions(leftTitle, rightTitle, leftId = "yTds", rightId = "yTurb") {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "top",
          align: "end",
          labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, font: { size: 12 } }
        },
        tooltip: {
          backgroundColor: "#0F172A",
          titleColor: "#F8FAFC",
          bodyColor: "#E2E8F0",
          padding: 10,
          cornerRadius: 6
        }
      },
      scales: {
        x: {
          grid: { color: "rgba(226, 232, 240, 0.6)" },
          ticks: { maxTicksLimit: 8, maxRotation: 0, font: { size: 11, family: "'JetBrains Mono', monospace" } }
        },
        [leftId]: {
          type: "linear",
          position: "left",
          title: { display: true, text: leftTitle, font: { size: 11, weight: "600" } },
          grid: { color: "rgba(226, 232, 240, 0.7)" },
          ticks: { font: { size: 11, family: "'JetBrains Mono', monospace" } }
        },
        [rightId]: {
          type: "linear",
          position: "right",
          title: { display: true, text: rightTitle, font: { size: 11, weight: "600" } },
          grid: { drawOnChartArea: false },
          ticks: { font: { size: 11, family: "'JetBrains Mono', monospace" } }
        }
      }
    };
  }
}

export const charts = new ChartManager();

