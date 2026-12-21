/* ==========================================================================
   js/navigation.js — SPA Router, Sidebar Collapse, Mobile Drawer & Topbar UI
   ========================================================================== */

import { store } from "./data.js";

const PAGE_META = {
  dashboard:  { title: "Dashboard Overview",             crumb: "Dashboard" },
  devices:    { title: "Device Management",              crumb: "Device Management" },
  ota:        { title: "OTA Firmware Deployment Center", crumb: "OTA Firmware" },
  monitoring: { title: "Real-time Monitoring",           crumb: "Real-time Monitoring" },
  ai:         { title: "AI Model Monitoring",            crumb: "AI Model Monitoring" },
  analytics:  { title: "Data Analytics",                 crumb: "Data Analytics" },
  events:     { title: "Event History",                  crumb: "Event History" },
  settings:   { title: "System Settings",                crumb: "Settings" }
};

let currentPage = "dashboard";

export function getCurrentPage() {
  return currentPage;
}

export function navigateTo(pageKey) {
  if (!PAGE_META[pageKey]) pageKey = "dashboard";
  currentPage = pageKey;

  // Update active view
  document.querySelectorAll(".page-view").forEach(sec => {
    sec.classList.toggle("active", sec.id === `page-${pageKey}`);
  });

  // Update sidebar active state
  document.querySelectorAll(".nav-btn[data-page]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.page === pageKey);
  });

  // Update breadcrumb & topbar title
  const meta = PAGE_META[pageKey];
  const titleEl = document.getElementById("topbarPageTitle");
  const crumbEl = document.getElementById("breadcrumbCurrent");
  if (titleEl) titleEl.textContent = meta.title;
  if (crumbEl) crumbEl.textContent = meta.crumb;

  // Close mobile drawer if open
  closeMobileDrawer();

  // Trigger resize so Chart.js canvases inside newly shown tabs compute dimensions cleanly
  window.dispatchEvent(new Event("resize"));
}

function closeMobileDrawer() {
  document.getElementById("sidebar")?.classList.remove("drawer-open");
  document.getElementById("drawerBackdrop")?.classList.remove("open");
}

export function showToastUI(type, message) {
  const stack = document.getElementById("toastStack");
  if (!stack) return;
  const item = document.createElement("div");
  const cls = type === "danger" || type === "error" ? "danger"
    : type === "warning" || type === "warn" ? "warning"
    : type === "success" ? "success" : "";
  item.className = `toast-item ${cls}`.trim();
  item.innerHTML = `
    <span style="line-height:1.45">${escapeHtml(message)}</span>
    <button type="button" class="btn btn-sm" style="height:22px;padding:0 6px;font-size:11px">Đóng</button>
  `;
  item.querySelector("button")?.addEventListener("click", () => item.remove());
  stack.appendChild(item);
  setTimeout(() => {
    if (item.parentNode) item.remove();
  }, 4500);
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function initNavigation(onExportCsvShortcut) {
  const appShell = document.getElementById("appShell");
  const sidebar  = document.getElementById("sidebar");
  const backdrop = document.getElementById("drawerBackdrop");

  // Restore sidebar collapsed state
  if (localStorage.getItem("beca_v5_sidebar_collapsed") === "1") {
    appShell?.classList.add("sidebar-collapsed");
  }

  // Desktop collapse toggle
  document.getElementById("collapseSidebarBtn")?.addEventListener("click", () => {
    appShell?.classList.toggle("sidebar-collapsed");
    const isCol = appShell?.classList.contains("sidebar-collapsed");
    localStorage.setItem("beca_v5_sidebar_collapsed", isCol ? "1" : "0");
    setTimeout(() => window.dispatchEvent(new Event("resize")), 180);
  });

  // Mobile drawer toggle
  document.getElementById("mobileMenuBtn")?.addEventListener("click", () => {
    sidebar?.classList.toggle("drawer-open");
    backdrop?.classList.toggle("open");
  });
  backdrop?.addEventListener("click", closeMobileDrawer);

  // Sidebar navigation buttons
  document.querySelectorAll(".nav-btn[data-page]").forEach(btn => {
    btn.addEventListener("click", () => navigateTo(btn.dataset.page));
  });

  // Brand & quick goto links
  document.querySelector("[data-nav='dashboard']")?.addEventListener("click", (e) => {
    e.preventDefault();
    navigateTo("dashboard");
  });
  document.querySelectorAll("[data-goto-page]").forEach(btn => {
    btn.addEventListener("click", () => {
      closeAllDropdowns();
      navigateTo(btn.dataset.gotoPage);
    });
  });

  // Dropdowns (Notifications & User Menu)
  const notifBtn  = document.getElementById("notifTriggerBtn");
  const notifMenu = document.getElementById("notifDropdownMenu");
  const userBtn   = document.getElementById("userTriggerBtn");
  const userMenu  = document.getElementById("userDropdownMenu");

  function closeAllDropdowns() {
    notifMenu?.classList.remove("open");
    userMenu?.classList.remove("open");
  }

  notifBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    userMenu?.classList.remove("open");
    notifMenu?.classList.toggle("open");
  });

  userBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    notifMenu?.classList.remove("open");
    userMenu?.classList.toggle("open");
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".dropdown")) closeAllDropdowns();
  });

  document.getElementById("markNotifReadBtn")?.addEventListener("click", () => {
    store.markAllEventsRead();
  });

  document.getElementById("viewAllEventsFromNotif")?.addEventListener("click", () => {
    closeAllDropdowns();
    navigateTo("events");
  });

  document.getElementById("exportQuickCsvMenuBtn")?.addEventListener("click", () => {
    closeAllDropdowns();
    if (typeof onExportCsvShortcut === "function") onExportCsvShortcut();
  });

  // Live Topbar Clock
  const updateClock = () => {
    const el = document.getElementById("topbarClock");
    if (el) {
      el.textContent = new Date().toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      });
    }
  };
  updateClock();
  setInterval(updateClock, 1000);

  // Toast hook
  store.onToast((type, msg) => showToastUI(type, msg));
}

export function renderChromeStatus() {
  const devs = store.getAllDevices();
  const navDevBadge = document.getElementById("navDeviceCount");
  const navEvtBadge = document.getElementById("navEventCount");
  const navOtaBadge = document.getElementById("navOtaVerBadge");
  if (navDevBadge) navDevBadge.textContent = devs.length;
  if (navEvtBadge) navEvtBadge.textContent = store.events.length;
  if (navOtaBadge) navOtaBadge.textContent = "v" + String(store.telemetry.otaVersion || "--").replace(/^v/i, "");

  // Connection Badges
  const mode = store.settings.dataMode;
  const topConnBadge = document.getElementById("topbarConnBadge");
  const topConnText  = document.getElementById("topbarConnText");
  const sbFbBadge    = document.getElementById("sidebarFbBadge");
  const sbEspSync    = document.getElementById("sidebarEspSync");

  if (mode === "local_server") {
    const ok = store.localServerConnected;
    if (topConnBadge) topConnBadge.className = `badge ${ok ? "badge-online" : "badge-offline"}`;
    if (topConnText)  topConnText.textContent = ok ? "SQLite Server Online (WS)" : "Local Server Offline";
    if (sbFbBadge)    { sbFbBadge.className = `badge ${ok ? "badge-online" : "badge-danger"}`; sbFbBadge.textContent = ok ? "SQLite WS" : "Offline"; }
  } else if (mode === "simulation") {
    if (topConnBadge) topConnBadge.className = "badge badge-warning";
    if (topConnText)  topConnText.textContent = "Simulation Mode";
    if (sbFbBadge)    { sbFbBadge.className = "badge badge-warning"; sbFbBadge.textContent = "Simulated"; }
  } else if (store.firebaseConnected && !store.telemetry.espOffline) {
    if (topConnBadge) topConnBadge.className = "badge badge-online";
    if (topConnText)  topConnText.textContent = "Firebase & ESP32 Online";
    if (sbFbBadge)    { sbFbBadge.className = "badge badge-online"; sbFbBadge.textContent = "Connected"; }
  } else if (store.firebaseConnected && store.telemetry.espOffline) {
    if (topConnBadge) topConnBadge.className = "badge badge-warning";
    if (topConnText)  topConnText.textContent = "Firebase OK · ESP32 Offline";
    if (sbFbBadge)    { sbFbBadge.className = "badge badge-online"; sbFbBadge.textContent = "Connected"; }
  } else {
    if (topConnBadge) topConnBadge.className = "badge badge-offline";
    if (topConnText)  topConnText.textContent = "Connecting Firebase...";
    if (sbFbBadge)    { sbFbBadge.className = "badge badge-neutral"; sbFbBadge.textContent = "Syncing"; }
  }

  if (sbEspSync) {
    sbEspSync.textContent = store.telemetry.lastEspTimestamp
      ? new Date(store.telemetry.lastEspTimestamp * 1000).toLocaleTimeString("vi-VN", { hour12: false })
      : "--:--:--";
  }

  // User Profile in Topbar
  const uName = store.settings.userName || "Administrator";
  const initials = uName.split(/\s+/).filter(Boolean).slice(-2).map(w => w[0]?.toUpperCase()).join("") || "AD";
  const elInit = document.getElementById("topbarUserInitials");
  const elName = document.getElementById("topbarUserName");
  const mName  = document.getElementById("menuProfileName");
  const mRole  = document.getElementById("menuProfileRole");
  if (elInit) elInit.textContent = initials;
  if (elName) elName.textContent = uName;
  if (mName)  mName.textContent  = uName;
  if (mRole)  mRole.textContent  = store.settings.userRole || "Administrator";

  // Notification Unread Dot & Dropdown List
  const unreadCount = store.events.filter(e => e.unread).length;
  const dot = document.getElementById("notifUnreadDot");
  if (dot) dot.style.display = unreadCount > 0 ? "block" : "none";

  const listEl = document.getElementById("notifDropdownList");
  if (listEl) {
    const recent = store.events.slice(0, 6);
    if (!recent.length) {
      listEl.innerHTML = `<div class="state-box" style="padding:20px">Chưa có thông báo mới</div>`;
    } else {
      listEl.innerHTML = recent.map(ev => `
        <div style="padding:10px 14px;border-bottom:1px solid var(--border);font-size:12px">
          <div style="display:flex;justify-content:space-between;margin-bottom:3px">
            <strong style="color:var(--text-main)">${escapeHtml(ev.device)}</strong>
            <span class="mono" style="color:var(--text-muted);font-size:11px">${escapeHtml(ev.timeStr.split(" ")[0] || ev.timeStr)}</span>
          </div>
          <div style="color:var(--text-secondary)">${escapeHtml(ev.description)}</div>
        </div>
      `).join("");
    }
  }
}

