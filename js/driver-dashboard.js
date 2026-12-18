/**
 * SmartPark Nagpur — Driver Dashboard Script
 * ---------------------------------------------------------------------------
 * Powers driver parking discovery (search, All/Available/Full filters),
 * navigation views (Dashboard, Find Parking, My Reports, Profile, Logout),
 * map preview modal, and "Report Incorrect Availability" workflow.
 * Structured cleanly for future Supabase integration without fake auth.
 */

(function () {
  "use strict";

  // Facilities are loaded from Supabase; demo records are not used here.
  let facilities = [];

  const state = {
    activeView: "dashboard",
    query: "",
    filter: "All",
    reports: [],
    supabaseUser: null
  };

  // DOM Elements
  const sidebar = document.getElementById("dashboard-sidebar");
  const sidebarBackdrop = document.getElementById("sidebar-backdrop");
  const mobileMenuBtn = document.getElementById("mobile-menu-btn");
  const sidebarCloseBtn = document.getElementById("sidebar-close-btn");
  const sidebarLinks = document.querySelectorAll(".sidebar-link[data-view]");
  const logoutBtn = document.getElementById("logout-btn");

  const overviewSection = document.getElementById("overview-section");
  const explorerSection = document.getElementById("explorer-section");
  const explorerHeading = document.getElementById("explorer-heading");
  const reportsSection = document.getElementById("reports-section");
  const profileSection = document.getElementById("profile-section");

  const kpiTotalHubs = document.getElementById("kpi-total-hubs");
  const kpiOpenSpaces = document.getElementById("kpi-open-spaces");
  const kpiAvailableLots = document.getElementById("kpi-available-lots");
  const kpiReportsCount = document.getElementById("kpi-reports-count");
  const reportsCountBadge = document.getElementById("reports-count-badge");

  const searchInput = document.getElementById("dashboard-search-input");
  const clearSearchBtn = document.getElementById("clear-search-btn");
  const filterButtons = document.querySelectorAll(".filter-pill[data-filter]");
  const resultsCount = document.getElementById("dashboard-results-count");
  const parkingGrid = document.getElementById("dashboard-parking-grid");
  const emptyState = document.getElementById("dashboard-empty-state");
  const resetBtn = document.getElementById("dashboard-reset-btn");

  const reportsList = document.getElementById("reports-list");
  const reportsEmptyState = document.getElementById("reports-empty-state");
  const goFindParkingBtn = document.getElementById("go-find-parking-btn");

  const supabaseSessionPill = document.getElementById("supabase-session-pill");
  const profileAuthBadge = document.getElementById("profile-auth-badge");
  const profileName = document.getElementById("profile-name");
  const profileEmail = document.getElementById("profile-email");
  const profileMobile = document.getElementById("profile-mobile");
  const profileBackendStatus = document.getElementById("profile-backend-status");

  const mapModal = document.getElementById("map-modal");
  const mapModalTitle = document.getElementById("map-modal-title");
  const mapModalAddress = document.getElementById("map-modal-address");
  const mapModalBody = document.getElementById("map-modal-body");
  const mapModalExternalLink = document.getElementById("map-modal-external-link");
  const closeMapModalBtn = document.getElementById("close-map-modal");
  const mapModalCancelBtn = document.getElementById("map-modal-cancel");

  const reportModal = document.getElementById("report-modal");
  const reportFacilitySubtitle = document.getElementById("report-facility-subtitle");
  const reportFacilityIdInput = document.getElementById("report-facility-id");
  const reportIssueSelect = document.getElementById("report-issue-select");
  const reportNoteInput = document.getElementById("report-note-input");
  const reportForm = document.getElementById("report-form");
  const closeReportModalBtn = document.getElementById("close-report-modal");
  const reportModalCancelBtn = document.getElementById("report-modal-cancel");

  const toast = document.getElementById("dashboard-toast");
  let toastTimeout = null;

  function escapeHtml(value) {
    const div = document.createElement("div");
    div.textContent = String(value);
    return div.innerHTML;
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove("hidden");
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toast.classList.add("hidden");
    }, 3400);
  }

  function getSupabaseClient() {
    const cfg = window.SMARTPARK_SUPABASE_CONFIG;
    if (
      cfg &&
      cfg.url &&
      cfg.anonKey &&
      window.supabase &&
      typeof window.supabase.createClient === "function"
    ) {
      return window.supabase.createClient(cfg.url, cfg.anonKey);
    }
    return null;
  }

  // Load public parking facilities and their official availability from Supabase.
  async function loadFacilitiesFromSupabase() {
    const client = getSupabaseClient();
    if (!client) {
      showToast("Supabase is not configured. Check js/supabase-config.js.");
      updateKPIs();
      renderParkingCards();
      return;
    }

    if (resultsCount) resultsCount.textContent = "Loading parking facilities...";
    const { data, error } = await client
      .from("parking_facilities")
      .select(`
        id, name, area, address, total_capacity,
        car_charge_per_hour, bike_charge_per_hour,
        operating_hours, status, latitude, longitude,
        entry_note, distance_label, amenities,
        parking_availability ( available_spaces, updated_at )
      `)
      .order("name", { ascending: true });

    if (error) {
      console.error("Supabase parking load failed:", error);
      facilities = [];
      updateKPIs();
      renderParkingCards();
      showToast("Could not load parking data: " + error.message);
      return;
    }

    facilities = (data || []).map((row) => {
      const availability = Array.isArray(row.parking_availability)
        ? row.parking_availability[0]
        : row.parking_availability;
      const available = row.status === "Closed" ? 0 : Number(availability?.available_spaces ?? 0);
      const total = Number(row.total_capacity || 0);
      let updatedLabel = "Availability not updated yet";
      if (availability?.updated_at) {
        const date = new Date(availability.updated_at);
        updatedLabel = "Operator update: " + date.toLocaleString();
      }
      return {
        id: row.id,
        name: row.name,
        area: row.area,
        address: row.address,
        status: row.status === "Closed" ? "Full" : (available === 0 ? "Full" : (available <= Math.ceil(total * 0.2) ? "Limited" : "Available")),
        totalSlots: total,
        availableSlots: available,
        carRatePerHour: Number(row.car_charge_per_hour || 0),
        bikeRatePerHour: Number(row.bike_charge_per_hour || 0),
        hours: row.operating_hours || "Hours not specified",
        distanceLabel: row.distance_label || "",
        entryNote: row.entry_note || "Follow the parking facility entrance signs.",
        amenities: row.amenities || [],
        lat: Number(row.latitude || 0),
        lng: Number(row.longitude || 0),
        lastUpdatedLabel: updatedLabel,
        isDemoData: false
      };
    });

    updateKPIs();
    renderParkingCards();
  }

  // Prepare Supabase session check (never creates fake user data)
  async function syncSupabaseSession() {
    const client = getSupabaseClient();
    if (!client) return;

    try {
      const { data } = await client.auth.getUser();
      if (data && data.user) {
        state.supabaseUser = data.user;
        const meta = data.user.user_metadata || {};

        if (supabaseSessionPill) {
          supabaseSessionPill.textContent = "Signed in: " + (data.user.email || "Driver");
        }
        if (profileAuthBadge) profileAuthBadge.textContent = "SUPABASE AUTHENTICATED";
        if (profileName) profileName.textContent = meta.full_name || "Registered Driver";
        if (profileEmail) profileEmail.textContent = data.user.email || "";
        if (profileMobile) profileMobile.textContent = meta.mobile || "Not provided";
        if (profileBackendStatus) profileBackendStatus.textContent = "Connected to Supabase Auth";
      }
    } catch (err) {
      // Leave preview status intact if session lookup fails
    }
  }

  // Future Supabase hook for submitting driver availability discrepancy reports
  async function persistReportToSupabase(reportRecord) {
    const client = getSupabaseClient();
    if (!client) {
      return { synced: false };
    }

    const { error } = await client.from("availability_reports").insert([
      {
        facility_id: reportRecord.facilityId,
        facility_name: reportRecord.facilityName,
        reported_issue: reportRecord.issue,
        notes: reportRecord.note,
        driver_id: state.supabaseUser ? state.supabaseUser.id : null
      }
    ]);

    return { synced: !error };
  }

  function openMobileSidebar() {
    if (!sidebar || !sidebarBackdrop) return;
    sidebar.classList.add("open");
    sidebarBackdrop.classList.remove("hidden");
    if (mobileMenuBtn) mobileMenuBtn.setAttribute("aria-expanded", "true");
  }

  function closeMobileSidebar() {
    if (!sidebar || !sidebarBackdrop) return;
    sidebar.classList.remove("open");
    sidebarBackdrop.classList.add("hidden");
    if (mobileMenuBtn) mobileMenuBtn.setAttribute("aria-expanded", "false");
  }

  function switchView(viewName) {
    state.activeView = viewName;

    sidebarLinks.forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-view") === viewName);
    });

    if (overviewSection) {
      overviewSection.classList.toggle("hidden", viewName !== "dashboard");
    }
    if (explorerSection) {
      const showExplorer = viewName === "dashboard" || viewName === "find-parking";
      explorerSection.classList.toggle("hidden", !showExplorer);
    }
    if (explorerHeading) {
      explorerHeading.textContent =
        viewName === "find-parking"
          ? "Find Parking Across Nagpur"
          : "Nearby Parking Facilities in Nagpur";
    }
    if (reportsSection) {
      reportsSection.classList.toggle("hidden", viewName !== "my-reports");
    }
    if (profileSection) {
      profileSection.classList.toggle("hidden", viewName !== "profile");
    }

    closeMobileSidebar();
  }

  function updateKPIs() {
    const totalOpen = facilities.reduce((sum, item) => sum + item.availableSlots, 0);
    const availableCount = facilities.filter((item) => item.availableSlots > 0).length;

    if (kpiTotalHubs) kpiTotalHubs.textContent = String(facilities.length);
    if (kpiOpenSpaces) kpiOpenSpaces.textContent = String(totalOpen);
    if (kpiAvailableLots) kpiAvailableLots.textContent = String(availableCount);
    if (kpiReportsCount) kpiReportsCount.textContent = String(state.reports.length);
    if (reportsCountBadge) reportsCountBadge.textContent = String(state.reports.length);
  }

  function getFilteredFacilities() {
    const query = state.query.trim().toLowerCase();

    return facilities.filter((item) => {
      const matchesFilter =
        state.filter === "All" ||
        (state.filter === "Available" && item.availableSlots > 0) ||
        (state.filter === "Full" && item.availableSlots === 0);

      const searchable = [item.name, item.area, item.address].join(" ").toLowerCase();
      const matchesQuery = !query || searchable.includes(query);

      return matchesFilter && matchesQuery;
    });
  }

  function getStatusBadgeInfo(item) {
    if (item.availableSlots === 0 || item.status === "Full") {
      return { className: "status-full", label: "Full" };
    }
    if (item.status === "Limited") {
      return { className: "status-limited", label: "Available (Limited)" };
    }
    return { className: "status-available", label: "Available" };
  }

  function renderParkingCards() {
    if (!parkingGrid || !emptyState || !resultsCount) return;

    const filtered = getFilteredFacilities();
    const noun = filtered.length === 1 ? "facility" : "facilities";
    resultsCount.textContent = `Showing ${filtered.length} live ${noun}`;

    if (filtered.length === 0) {
      parkingGrid.innerHTML = "";
      emptyState.classList.remove("hidden");
      return;
    }

    emptyState.classList.add("hidden");

    parkingGrid.innerHTML = filtered
      .map((item) => {
        const badge = getStatusBadgeInfo(item);
        const availabilityTone = item.availableSlots === 0 ? "full" : "open";

        return `
          <article class="dash-parking-card" data-id="${escapeHtml(item.id)}">
            <div class="dash-card-header">
              <div>
                <span class="area-tag">${escapeHtml(item.area)} • Live data</span>
                <h3>${escapeHtml(item.name)}</h3>
                <p class="dash-address">${escapeHtml(item.address)}</p>
              </div>
              <span class="status-badge ${badge.className}">
                ${escapeHtml(badge.label)}
              </span>
            </div>

            <div class="spaces-summary-grid">
              <div class="space-stat">
                <span>Total Spaces</span>
                <strong>${item.totalSlots}</strong>
              </div>
              <div class="space-stat ${availabilityTone}">
                <span>Available Spaces</span>
                <strong>${item.availableSlots}</strong>
              </div>
            </div>

            <div class="charges-box">
              <span>Parking Charges</span>
              <strong>4W: ₹${item.carRatePerHour}/hr • 2W: ₹${item.bikeRatePerHour}/hr</strong>
            </div>

            <div class="updated-meta">
              <span>${escapeHtml(item.lastUpdatedLabel)}</span>
              <span>${escapeHtml(item.hours)}</span>
            </div>

            <div class="dash-card-actions">
              <button
                type="button"
                class="btn btn-primary btn-sm js-view-map"
                data-id="${escapeHtml(item.id)}"
              >
                View on Map
              </button>
              <button
                type="button"
                class="report-btn js-report-availability"
                data-id="${escapeHtml(item.id)}"
              >
                Report Incorrect Availability
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderReports() {
    if (!reportsList || !reportsEmptyState) return;

    if (state.reports.length === 0) {
      reportsList.innerHTML = "";
      reportsEmptyState.classList.remove("hidden");
      return;
    }

    reportsEmptyState.classList.add("hidden");

    reportsList.innerHTML = state.reports
      .map((rep) => {
        const noteMarkup = rep.note
          ? `<p class="report-note-text">${escapeHtml(rep.note)}</p>`
          : `<p class="report-note-text">No additional notes provided.</p>`;

        return `
          <article class="report-item">
            <div>
              <span class="report-issue-tag">${escapeHtml(rep.issue)}</span>
              <h3>${escapeHtml(rep.facilityName)}</h3>
              ${noteMarkup}
            </div>
            <div class="report-meta-right">
              <div>${escapeHtml(rep.timestamp)}</div>
              <div>${rep.synced ? "Synced to Supabase" : "Session Preview (Supabase Ready)"}</div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function openMapModal(facilityId) {
    const facility = facilities.find((item) => item.id === facilityId);
    if (!facility || !mapModal) return;

    mapModalTitle.textContent = facility.name;
    mapModalAddress.textContent = facility.address;
    mapModalExternalLink.href =
      "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(facility.lat + "," + facility.lng);

    mapModalBody.innerHTML = `
      <div class="notice-box">
        <strong>Entry &amp; Approach Guidance</strong>
        <p style="margin-top: 6px;">
          ${escapeHtml(facility.entryNote)} (${escapeHtml(facility.distanceLabel)})
        </p>
      </div>

      <div class="modal-detail-grid">
        <div class="detail-tile">
          <span>Coordinates</span>
          <strong>${facility.lat.toFixed(4)}, ${facility.lng.toFixed(4)}</strong>
        </div>
        <div class="detail-tile">
          <span>Official Available Spaces</span>
          <strong>${facility.availableSlots} / ${facility.totalSlots}</strong>
        </div>
      </div>

      <p style="font-size: 0.83rem; color: #64748b;">
        * Discovery only. SmartPark Nagpur does not reserve parking slots.
      </p>
    `;

    mapModal.classList.remove("hidden");
  }

  function closeMapModal() {
    if (mapModal) mapModal.classList.add("hidden");
  }

  function openReportModal(facilityId) {
    const facility = facilities.find((item) => item.id === facilityId);
    if (!facility || !reportModal) return;

    if (reportFacilityIdInput) reportFacilityIdInput.value = facility.id;
    if (reportFacilitySubtitle) {
      reportFacilitySubtitle.textContent = `${facility.name} — Currently showing ${facility.availableSlots} / ${facility.totalSlots} spaces (operator-reported)`;
    }
    if (reportNoteInput) reportNoteInput.value = "";

    reportModal.classList.remove("hidden");
  }

  function closeReportModal() {
    if (reportModal) reportModal.classList.add("hidden");
  }

  // Event Bindings: Sidebar & Navigation
  sidebarLinks.forEach((btn) => {
    btn.addEventListener("click", () => {
      switchView(btn.getAttribute("data-view"));
    });
  });

  if (goFindParkingBtn) {
    goFindParkingBtn.addEventListener("click", () => switchView("find-parking"));
  }

  if (mobileMenuBtn) mobileMenuBtn.addEventListener("click", openMobileSidebar);
  if (sidebarCloseBtn) sidebarCloseBtn.addEventListener("click", closeMobileSidebar);
  if (sidebarBackdrop) sidebarBackdrop.addEventListener("click", closeMobileSidebar);

  // Logout Handler (Calls Supabase signOut if configured, then navigates to login.html)
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      const client = getSupabaseClient();
      if (client) {
        try {
          await client.auth.signOut();
        } catch (err) {
          // Proceed to login page even if signOut request fails
        }
      }
      window.location.href = "login.html";
    });
  }

  // Event Bindings: Search & Filters
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      state.query = searchInput.value;
      if (clearSearchBtn) {
        clearSearchBtn.classList.toggle("hidden", state.query.trim().length === 0);
      }
      renderParkingCards();
    });
  }

  if (clearSearchBtn) {
    clearSearchBtn.addEventListener("click", () => {
      state.query = "";
      if (searchInput) {
        searchInput.value = "";
        searchInput.focus();
      }
      clearSearchBtn.classList.add("hidden");
      renderParkingCards();
    });
  }

  filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filter = btn.getAttribute("data-filter") || "All";
      filterButtons.forEach((pill) => {
        pill.classList.toggle("active", pill === btn);
      });
      renderParkingCards();
    });
  });

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      state.query = "";
      state.filter = "All";
      if (searchInput) searchInput.value = "";
      if (clearSearchBtn) clearSearchBtn.classList.add("hidden");
      filterButtons.forEach((pill) => {
        pill.classList.toggle("active", pill.getAttribute("data-filter") === "All");
      });
      renderParkingCards();
    });
  }

  // Event Delegation: Card Buttons
  if (parkingGrid) {
    parkingGrid.addEventListener("click", (event) => {
      const mapBtn = event.target.closest(".js-view-map");
      const reportBtn = event.target.closest(".js-report-availability");

      if (mapBtn) {
        openMapModal(mapBtn.getAttribute("data-id"));
      } else if (reportBtn) {
        openReportModal(reportBtn.getAttribute("data-id"));
      }
    });
  }

  // Modal Close Listeners
  if (closeMapModalBtn) closeMapModalBtn.addEventListener("click", closeMapModal);
  if (mapModalCancelBtn) mapModalCancelBtn.addEventListener("click", closeMapModal);
  if (mapModal) {
    mapModal.addEventListener("click", (event) => {
      if (event.target === mapModal) closeMapModal();
    });
  }

  if (closeReportModalBtn) closeReportModalBtn.addEventListener("click", closeReportModal);
  if (reportModalCancelBtn) reportModalCancelBtn.addEventListener("click", closeReportModal);
  if (reportModal) {
    reportModal.addEventListener("click", (event) => {
      if (event.target === reportModal) closeReportModal();
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMapModal();
      closeReportModal();
      closeMobileSidebar();
    }
  });

  // Report Incorrect Availability Submission
  if (reportForm) {
    reportForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const facilityId = reportFacilityIdInput ? reportFacilityIdInput.value : "";
      const facility = facilities.find((item) => item.id === facilityId);
      if (!facility) return;

      const issue = reportIssueSelect ? reportIssueSelect.value : "Count Significantly Off";
      const note = reportNoteInput ? reportNoteInput.value.trim() : "";

      const record = {
        facilityId: facility.id,
        facilityName: facility.name,
        issue,
        note,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        synced: false
      };

      const syncResult = await persistReportToSupabase(record);
      record.synced = syncResult.synced;

      state.reports.unshift(record);
      updateKPIs();
      renderReports();
      closeReportModal();

      showToast(
        record.synced
          ? "Report submitted to Supabase."
          : "Report recorded in session preview (Supabase ready)."
      );
    });
  }

  // Initial Load
  updateKPIs();
  renderParkingCards();
  renderReports();
  syncSupabaseSession();
  loadFacilitiesFromSupabase();
})();
