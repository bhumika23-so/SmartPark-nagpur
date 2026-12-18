/**
 * SmartPark Nagpur — Operator Dashboard Script
 * ---------------------------------------------------------------------------
 * Handles operator navigation, facility CRUD (Add/Edit), manual availability
 * updates (strictly validated: 0 <= available <= totalCapacity, auto-calculated
 * occupied spaces), and advisory driver report review.
 *
 * Security & Integrity Rules:
 * - Only operators can update official parking availability.
 * - Driver reports are advisory only and NEVER alter official counts.
 * - No fake authentication; prepared cleanly for future Supabase integration.
 */

(function () {
  "use strict";

  // Initial Sample Operator Facilities (Demo Data Only)
  const INITIAL_FACILITIES = [
    {
      id: "op-sitabuldi-lot",
      name: "Sitabuldi Main Market Multi-Level Lot",
      address: "Variety Square, Near Sitabuldi Metro Station, Nagpur",
      totalCapacity: 160,
      availableSpaces: 64,
      carCharge: 30,
      bikeCharge: 15,
      status: "Open",
      lastUpdated: "Sample: 8 mins ago",
      isDemoData: true
    },
    {
      id: "op-zero-mile-lot",
      name: "Zero Mile Freedom Park & Ride",
      address: "Zero Mile Metro Precinct, Civil Lines Edge, Nagpur",
      totalCapacity: 120,
      availableSpaces: 52,
      carCharge: 25,
      bikeCharge: 10,
      status: "Open",
      lastUpdated: "Sample: 12 mins ago",
      isDemoData: true
    },
    {
      id: "op-dharampeth-lot",
      name: "Dharampeth West High Court Plaza",
      address: "West High Court Road, Dharampeth, Nagpur",
      totalCapacity: 90,
      availableSpaces: 14,
      carCharge: 35,
      bikeCharge: 15,
      status: "Open",
      lastUpdated: "Sample: 5 mins ago",
      isDemoData: true
    }
  ];

  // Initial Sample Driver Reports (Advisory Only)
  const INITIAL_REPORTS = [
    {
      id: "rep-101",
      facilityId: "op-dharampeth-lot",
      facilityName: "Dharampeth West High Court Plaza",
      issue: "Count Significantly Off",
      comment: "Arrived at 6:40 PM and gate attendant noted only 3 car bays remained open.",
      submittedAt: "Sample: 18 mins ago",
      driverLabel: "Driver Report #101 (Sample)",
      status: "pending",
      reviewedAt: null
    },
    {
      id: "rep-102",
      facilityId: "op-sitabuldi-lot",
      facilityName: "Sitabuldi Main Market Multi-Level Lot",
      issue: "Spaces Available",
      comment: "Upper deck level 2 appears to have extra 2-wheeler slots available.",
      submittedAt: "Sample: 42 mins ago",
      driverLabel: "Driver Report #102 (Sample)",
      status: "pending",
      reviewedAt: null
    },
    {
      id: "rep-103",
      facilityId: "op-zero-mile-lot",
      facilityName: "Zero Mile Freedom Park & Ride",
      issue: "Incorrect Charges",
      comment: "Weekend evening signage at Gate 2 showed ₹25/hr for cars.",
      submittedAt: "Sample: Yesterday",
      driverLabel: "Driver Report #103 (Sample)",
      status: "reviewed",
      reviewedAt: "Reviewed (Sample)"
    }
  ];

  const state = {
    activeView: "dashboard",
    facilities: INITIAL_FACILITIES.map((item) => ({ ...item })),
    reports: INITIAL_REPORTS.map((item) => ({ ...item })),
    reportFilter: "all",
    supabaseUser: null
  };

  // DOM Elements
  const sidebar = document.getElementById("op-sidebar");
  const backdrop = document.getElementById("op-backdrop");
  const mobileMenuBtn = document.getElementById("op-mobile-menu-btn");
  const sidebarCloseBtn = document.getElementById("op-sidebar-close");
  const navLinks = document.querySelectorAll(".op-nav-link[data-view]");
  const jumpButtons = document.querySelectorAll("[data-jump]");
  const logoutBtn = document.getElementById("op-logout-btn");

  const views = {
    dashboard: document.getElementById("view-dashboard"),
    facilities: document.getElementById("view-facilities"),
    availability: document.getElementById("view-availability"),
    reports: document.getElementById("view-reports"),
    profile: document.getElementById("view-profile")
  };

  const kpiTotalSpaces = document.getElementById("kpi-total-spaces");
  const kpiAvailableSpaces = document.getElementById("kpi-available-spaces");
  const kpiOccupiedSpaces = document.getElementById("kpi-occupied-spaces");
  const kpiFacilitiesCount = document.getElementById("kpi-facilities-count");
  const pendingReportsBadge = document.getElementById("pending-reports-badge");

  const overviewFacilityList = document.getElementById("overview-facility-list");
  const overviewReportsList = document.getElementById("overview-reports-list");
  const facilitiesGrid = document.getElementById("facilities-grid");
  const availabilityList = document.getElementById("availability-list");
  const operatorReportsList = document.getElementById("operator-reports-list");
  const reportFilterButtons = document.querySelectorAll("[data-report-filter]");

  const addFacilityBtn = document.getElementById("add-facility-btn");
  const editorModal = document.getElementById("facility-editor-modal");
  const editorTitle = document.getElementById("facility-editor-title");
  const editorForm = document.getElementById("facility-editor-form");
  const editorIdInput = document.getElementById("editor-facility-id");
  const editorNameInput = document.getElementById("editor-name");
  const editorAddressInput = document.getElementById("editor-address");
  const editorCapacityInput = document.getElementById("editor-capacity");
  const editorStatusSelect = document.getElementById("editor-status");
  const editorCarChargeInput = document.getElementById("editor-car-charge");
  const editorBikeChargeInput = document.getElementById("editor-bike-charge");
  const editorError = document.getElementById("editor-error");
  const closeEditorBtn = document.getElementById("close-facility-editor");
  const cancelEditorBtn = document.getElementById("cancel-facility-editor");

  const reviewModal = document.getElementById("review-report-modal");
  const reviewFacilitySubtitle = document.getElementById("review-report-facility");
  const reviewBody = document.getElementById("review-report-body");
  const closeReviewModalBtn = document.getElementById("close-review-modal");
  const cancelReviewModalBtn = document.getElementById("cancel-review-modal");
  const confirmMarkReviewedBtn = document.getElementById("confirm-mark-reviewed-btn");

  const opSessionPill = document.getElementById("op-session-pill");
  const opProfileAuthBadge = document.getElementById("op-profile-auth-badge");
  const opProfileName = document.getElementById("op-profile-name");
  const opProfileEmail = document.getElementById("op-profile-email");
  const opProfileFacilityCount = document.getElementById("op-profile-facility-count");
  const opProfileBackendStatus = document.getElementById("op-profile-backend-status");

  const toast = document.getElementById("op-toast");
  let toastTimer = null;
  let activeReviewReportId = null;

  function escapeHtml(value) {
    const div = document.createElement("div");
    div.textContent = String(value);
    return div.innerHTML;
  }

  function formatCurrentTimestamp() {
    return (
      "Updated manually at " +
      new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) +
      " (Session)"
    );
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add("hidden");
    }, 3400);
  }

  // Supabase Client Helper (ready for future integration)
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

  async function syncSupabaseSession() {
    const client = getSupabaseClient();
    if (!client) return;

    try {
      const { data } = await client.auth.getUser();
      if (data && data.user) {
        state.supabaseUser = data.user;
        const meta = data.user.user_metadata || {};

        if (opSessionPill) opSessionPill.textContent = "Operator: " + (data.user.email || "");
        if (opProfileAuthBadge) opProfileAuthBadge.textContent = "SUPABASE AUTHENTICATED";
        if (opProfileName) opProfileName.textContent = meta.full_name || "Parking Operator";
        if (opProfileEmail) opProfileEmail.textContent = data.user.email || "";
        if (opProfileBackendStatus) opProfileBackendStatus.textContent = "Connected to Supabase Auth";
      }
    } catch (err) {
      // Keep preview state when session check cannot run
    }
  }

  // Future Supabase persistence hooks
  async function syncFacilityToSupabase(facility, isNew) {
    const client = getSupabaseClient();
    if (!client) return { synced: false };

    const payload = {
      name: facility.name,
      address: facility.address,
      total_capacity: facility.totalCapacity,
      available_spaces: facility.availableSpaces,
      car_charge_per_hour: facility.carCharge,
      bike_charge_per_hour: facility.bikeCharge,
      status: facility.status,
      updated_at: new Date().toISOString()
    };

    if (isNew) {
      const { error } = await client.from("parking_facilities").insert([payload]);
      return { synced: !error };
    }

    const { error } = await client
      .from("parking_facilities")
      .update(payload)
      .eq("id", facility.id);
    return { synced: !error };
  }

  async function syncReportReviewToSupabase(report) {
    const client = getSupabaseClient();
    if (!client) return { synced: false };

    const { error } = await client
      .from("availability_reports")
      .update({
        status: report.status,
        reviewed_at: new Date().toISOString()
      })
      .eq("id", report.id);
    return { synced: !error };
  }

  // Sidebar / Navigation Helpers
  function openMobileSidebar() {
    if (!sidebar || !backdrop) return;
    sidebar.classList.add("open");
    backdrop.classList.remove("hidden");
    if (mobileMenuBtn) mobileMenuBtn.setAttribute("aria-expanded", "true");
  }

  function closeMobileSidebar() {
    if (!sidebar || !backdrop) return;
    sidebar.classList.remove("open");
    backdrop.classList.add("hidden");
    if (mobileMenuBtn) mobileMenuBtn.setAttribute("aria-expanded", "false");
  }

  function switchView(viewName) {
    if (!views[viewName]) return;
    state.activeView = viewName;

    Object.entries(views).forEach(([key, section]) => {
      if (section) section.classList.toggle("hidden", key !== viewName);
    });

    navLinks.forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-view") === viewName);
    });

    closeMobileSidebar();
  }

  // Calculations & Rendering
  function updateDashboardKPIs() {
    const totalSpaces = state.facilities.reduce((sum, item) => sum + item.totalCapacity, 0);
    const availableSpaces = state.facilities.reduce((sum, item) => sum + item.availableSpaces, 0);
    const occupiedSpaces = Math.max(0, totalSpaces - availableSpaces);
    const pendingCount = state.reports.filter((rep) => rep.status === "pending").length;

    if (kpiTotalSpaces) kpiTotalSpaces.textContent = String(totalSpaces);
    if (kpiAvailableSpaces) kpiAvailableSpaces.textContent = String(availableSpaces);
    if (kpiOccupiedSpaces) kpiOccupiedSpaces.textContent = String(occupiedSpaces);
    if (kpiFacilitiesCount) kpiFacilitiesCount.textContent = String(state.facilities.length);
    if (pendingReportsBadge) pendingReportsBadge.textContent = String(pendingCount);
    if (opProfileFacilityCount) {
      const noun = state.facilities.length === 1 ? "facility" : "facilities";
      opProfileFacilityCount.textContent = `${state.facilities.length} sample ${noun}`;
    }
  }

  function renderOverview() {
    if (overviewFacilityList) {
      overviewFacilityList.innerHTML = state.facilities
        .map((item) => {
          const occupied = Math.max(0, item.totalCapacity - item.availableSpaces);
          const statusClass = item.status === "Open" ? "status-open" : "status-closed";
          return `
            <div class="overview-row">
              <div>
                <h3>${escapeHtml(item.name)}</h3>
                <p>${escapeHtml(item.address)} • ${escapeHtml(item.lastUpdated)}</p>
              </div>
              <div class="overview-row-right">
                <strong>${item.availableSpaces} open / ${occupied} occupied</strong>
                <span class="status-badge ${statusClass}">${escapeHtml(item.status)}</span>
              </div>
            </div>
          `;
        })
        .join("");
    }

    if (overviewReportsList) {
      const topReports = state.reports.slice(0, 3);
      overviewReportsList.innerHTML = topReports
        .map((rep) => {
          const badgeClass = rep.status === "reviewed" ? "reviewed" : "pending";
          const badgeLabel = rep.status === "reviewed" ? "Reviewed" : "Pending Review";
          return `
            <div class="overview-row">
              <div>
                <h3>${escapeHtml(rep.facilityName)}</h3>
                <p>${escapeHtml(rep.issue)} — ${escapeHtml(rep.comment)}</p>
              </div>
              <div class="overview-row-right">
                <span class="report-status-pill ${badgeClass}">${badgeLabel}</span>
              </div>
            </div>
          `;
        })
        .join("");
    }
  }

  function renderFacilities() {
    if (!facilitiesGrid) return;

    facilitiesGrid.innerHTML = state.facilities
      .map((item) => {
        const occupied = Math.max(0, item.totalCapacity - item.availableSpaces);
        const statusClass = item.status === "Open" ? "status-open" : "status-closed";

        return `
          <article class="facility-mgmt-card" data-facility-id="${escapeHtml(item.id)}">
            <div class="facility-card-top">
              <div>
                <span class="area-tag">Sample Facility</span>
                <h3>${escapeHtml(item.name)}</h3>
                <p class="facility-address">${escapeHtml(item.address)}</p>
              </div>
              <span class="status-badge ${statusClass}">${escapeHtml(item.status)}</span>
            </div>

            <div class="facility-metrics-row">
              <div class="metric-chip">
                <span>Total Capacity</span>
                <strong>${item.totalCapacity} spaces</strong>
              </div>
              <div class="metric-chip">
                <span>Available / Occupied</span>
                <strong>${item.availableSpaces} / ${occupied}</strong>
              </div>
              <div class="metric-chip">
                <span>Hourly Charges</span>
                <strong>4W ₹${item.carCharge} • 2W ₹${item.bikeCharge}</strong>
              </div>
            </div>

            <div class="facility-card-footer">
              <span>${escapeHtml(item.lastUpdated)}</span>
              <button
                type="button"
                class="btn btn-outline-dark btn-sm js-edit-facility"
                data-id="${escapeHtml(item.id)}"
              >
                Edit Facility
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderAvailabilityManagement() {
    if (!availabilityList) return;

    availabilityList.innerHTML = state.facilities
      .map((item) => {
        const occupied = Math.max(0, item.totalCapacity - item.availableSpaces);
        const statusClass = item.status === "Open" ? "status-open" : "status-closed";

        return `
          <article class="availability-row-card" data-id="${escapeHtml(item.id)}">
            <div class="availability-info">
              <span class="status-badge ${statusClass}" style="margin-bottom: 6px; display: inline-block;">
                ${escapeHtml(item.status)}
              </span>
              <h3>${escapeHtml(item.name)}</h3>
              <p>${escapeHtml(item.address)}</p>
              <div class="availability-timestamps">${escapeHtml(item.lastUpdated)}</div>
            </div>

            <div class="availability-counts">
              <div class="count-box">
                <span>Total Capacity</span>
                <strong>${item.totalCapacity}</strong>
              </div>
              <div class="count-box">
                <span>Available</span>
                <strong class="js-live-available">${item.availableSpaces}</strong>
              </div>
              <div class="count-box">
                <span>Occupied</span>
                <strong class="js-live-occupied">${occupied}</strong>
              </div>
            </div>

            <div class="availability-editor">
              <label for="avail-input-${escapeHtml(item.id)}" style="font-size: 0.78rem; font-weight: 700;">
                Set Available Spaces (0 – ${item.totalCapacity})
              </label>
              <div class="availability-input-group">
                <button
                  type="button"
                  class="stepper-btn js-step-down"
                  data-id="${escapeHtml(item.id)}"
                  aria-label="Decrease available spaces"
                >
                  &minus;
                </button>
                <input
                  type="number"
                  class="availability-number-input js-avail-input"
                  id="avail-input-${escapeHtml(item.id)}"
                  data-id="${escapeHtml(item.id)}"
                  min="0"
                  max="${item.totalCapacity}"
                  step="1"
                  value="${item.availableSpaces}"
                />
                <button
                  type="button"
                  class="stepper-btn js-step-up"
                  data-id="${escapeHtml(item.id)}"
                  aria-label="Increase available spaces"
                >
                  +
                </button>
                <button
                  type="button"
                  class="btn btn-primary btn-sm js-save-availability"
                  data-id="${escapeHtml(item.id)}"
                >
                  Update
                </button>
              </div>
              <span class="availability-error hidden js-avail-error" role="alert"></span>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderDriverReports() {
    if (!operatorReportsList) return;

    const filtered = state.reports.filter((rep) => {
      if (state.reportFilter === "all") return true;
      return rep.status === state.reportFilter;
    });

    if (filtered.length === 0) {
      operatorReportsList.innerHTML = `
        <div class="empty-state">
          <h3>No driver reports in this filter</h3>
          <p>Switch filter tabs to view all sample driver reports.</p>
        </div>
      `;
      return;
    }

    operatorReportsList.innerHTML = filtered
      .map((rep) => {
        const isReviewed = rep.status === "reviewed";
        const statusLabel = isReviewed ? "Reviewed" : "Pending Review";
        const statusClass = isReviewed ? "reviewed" : "pending";

        return `
          <article class="op-report-card ${statusClass}" data-report-id="${escapeHtml(rep.id)}">
            <div>
              <div class="report-badges-row">
                <span class="report-status-pill ${statusClass}">${statusLabel}</span>
                <span class="amenity-tag">${escapeHtml(rep.issue)}</span>
              </div>
              <h3>${escapeHtml(rep.facilityName)}</h3>
              <p class="op-report-comment">&ldquo;${escapeHtml(rep.comment)}&rdquo;</p>
              <p class="op-report-meta">
                ${escapeHtml(rep.driverLabel)} • ${escapeHtml(rep.submittedAt)}
                ${rep.reviewedAt ? " • " + escapeHtml(rep.reviewedAt) : ""}
              </p>
            </div>

            <div class="op-report-actions">
              <button
                type="button"
                class="btn btn-outline-dark btn-sm js-review-report"
                data-id="${escapeHtml(rep.id)}"
              >
                Review Report
              </button>
              ${
                isReviewed
                  ? ""
                  : `<button
                      type="button"
                      class="btn btn-primary btn-sm js-mark-reviewed"
                      data-id="${escapeHtml(rep.id)}"
                    >
                      Mark as Reviewed
                    </button>`
              }
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderAll() {
    updateDashboardKPIs();
    renderOverview();
    renderFacilities();
    renderAvailabilityManagement();
    renderDriverReports();
  }

  // Modal: Add / Edit Facility
  function openFacilityEditor(facilityId) {
    if (!editorModal || !editorError) return;
    editorError.classList.add("hidden");
    editorError.textContent = "";

    if (!facilityId) {
      editorTitle.textContent = "Add Parking Facility";
      editorIdInput.value = "";
      editorNameInput.value = "";
      editorAddressInput.value = "";
      editorCapacityInput.value = "";
      editorStatusSelect.value = "Open";
      editorCarChargeInput.value = "";
      editorBikeChargeInput.value = "";
    } else {
      const facility = state.facilities.find((item) => item.id === facilityId);
      if (!facility) return;

      editorTitle.textContent = "Edit Parking Facility";
      editorIdInput.value = facility.id;
      editorNameInput.value = facility.name;
      editorAddressInput.value = facility.address;
      editorCapacityInput.value = String(facility.totalCapacity);
      editorStatusSelect.value = facility.status;
      editorCarChargeInput.value = String(facility.carCharge);
      editorBikeChargeInput.value = String(facility.bikeCharge);
    }

    editorModal.classList.remove("hidden");
  }

  function closeFacilityEditor() {
    if (editorModal) editorModal.classList.add("hidden");
  }

  // Modal: Review Driver Report
  function openReviewModal(reportId) {
    const report = state.reports.find((item) => item.id === reportId);
    if (!report || !reviewModal) return;

    activeReviewReportId = report.id;
    const relatedFacility = state.facilities.find((f) => f.id === report.facilityId);
    const officialSnapshot = relatedFacility
      ? `${relatedFacility.availableSpaces} available / ${relatedFacility.totalCapacity} total (${relatedFacility.status})`
      : "Managed facility";

    reviewFacilitySubtitle.textContent = report.facilityName;
    reviewBody.innerHTML = `
      <div class="notice-box">
        <strong>Important Policy:</strong>
        <p style="margin-top: 4px;">
          Driver reports are advisory only and never modify official facility counts automatically.
          If an adjustment is needed, update it manually in <strong>Availability Management</strong>.
        </p>
      </div>

      <div class="modal-detail-grid">
        <div class="detail-tile">
          <span>Reported Issue</span>
          <strong>${escapeHtml(report.issue)}</strong>
        </div>
        <div class="detail-tile">
          <span>Current Official Count</span>
          <strong>${escapeHtml(officialSnapshot)}</strong>
        </div>
      </div>

      <div class="detail-tile">
        <span>Driver Comment</span>
        <strong style="font-weight: 500; margin-top: 4px; display: block;">
          ${escapeHtml(report.comment)}
        </strong>
      </div>
    `;

    if (confirmMarkReviewedBtn) {
      confirmMarkReviewedBtn.classList.toggle("hidden", report.status === "reviewed");
    }

    reviewModal.classList.remove("hidden");
  }

  function closeReviewModal() {
    activeReviewReportId = null;
    if (reviewModal) reviewModal.classList.add("hidden");
  }

  async function markReportAsReviewed(reportId) {
    const report = state.reports.find((item) => item.id === reportId);
    if (!report || report.status === "reviewed") return;

    // Strictly updates report review status ONLY — never mutates official availability
    report.status = "reviewed";
    report.reviewedAt = "Reviewed at " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    await syncReportReviewToSupabase(report);
    renderAll();
    showToast("Report marked as reviewed (official availability unchanged).");
  }

  // Event Bindings: Navigation & Sidebar
  navLinks.forEach((btn) => {
    btn.addEventListener("click", () => {
      switchView(btn.getAttribute("data-view"));
    });
  });

  jumpButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      switchView(btn.getAttribute("data-jump"));
    });
  });

  if (mobileMenuBtn) mobileMenuBtn.addEventListener("click", openMobileSidebar);
  if (sidebarCloseBtn) sidebarCloseBtn.addEventListener("click", closeMobileSidebar);
  if (backdrop) backdrop.addEventListener("click", closeMobileSidebar);

  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      const client = getSupabaseClient();
      if (client) {
        try {
          await client.auth.signOut();
        } catch (err) {
          // Proceed to login page
        }
      }
      window.location.href = "login.html?role=operator";
    });
  }

  // Event Bindings: Facility Add / Edit
  if (addFacilityBtn) {
    addFacilityBtn.addEventListener("click", () => openFacilityEditor(""));
  }

  if (facilitiesGrid) {
    facilitiesGrid.addEventListener("click", (event) => {
      const editBtn = event.target.closest(".js-edit-facility");
      if (editBtn) {
        openFacilityEditor(editBtn.getAttribute("data-id"));
      }
    });
  }

  if (closeEditorBtn) closeEditorBtn.addEventListener("click", closeFacilityEditor);
  if (cancelEditorBtn) cancelEditorBtn.addEventListener("click", closeFacilityEditor);
  if (editorModal) {
    editorModal.addEventListener("click", (event) => {
      if (event.target === editorModal) closeFacilityEditor();
    });
  }

  if (editorForm) {
    editorForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      editorError.classList.add("hidden");
      editorError.textContent = "";

      const existingId = editorIdInput.value.trim();
      const name = editorNameInput.value.trim();
      const address = editorAddressInput.value.trim();
      const totalCapacity = Number(editorCapacityInput.value);
      const status = editorStatusSelect.value;
      const carCharge = Number(editorCarChargeInput.value);
      const bikeCharge = Number(editorBikeChargeInput.value);

      if (!name || !address) {
        editorError.textContent = "Facility name and address are required.";
        editorError.classList.remove("hidden");
        return;
      }

      if (!Number.isInteger(totalCapacity) || totalCapacity < 1) {
        editorError.textContent = "Total capacity must be a whole number of at least 1.";
        editorError.classList.remove("hidden");
        return;
      }

      if (Number.isNaN(carCharge) || carCharge < 0 || Number.isNaN(bikeCharge) || bikeCharge < 0) {
        editorError.textContent = "Parking charges must be 0 or greater.";
        editorError.classList.remove("hidden");
        return;
      }

      if (!existingId) {
        const newFacility = {
          id: "op-" + Date.now(),
          name,
          address,
          totalCapacity,
          availableSpaces: status === "Closed" ? 0 : totalCapacity,
          carCharge,
          bikeCharge,
          status,
          lastUpdated: formatCurrentTimestamp(),
          isDemoData: true
        };
        state.facilities.unshift(newFacility);
        await syncFacilityToSupabase(newFacility, true);
        showToast("Parking facility added.");
      } else {
        const facility = state.facilities.find((item) => item.id === existingId);
        if (!facility) return;

        facility.name = name;
        facility.address = address;
        facility.totalCapacity = totalCapacity;
        facility.carCharge = carCharge;
        facility.bikeCharge = bikeCharge;
        facility.status = status;

        if (status === "Closed") {
          facility.availableSpaces = 0;
        } else if (facility.availableSpaces > totalCapacity) {
          facility.availableSpaces = totalCapacity;
        }
        facility.lastUpdated = formatCurrentTimestamp();

        await syncFacilityToSupabase(facility, false);
        showToast("Facility details updated.");
      }

      closeFacilityEditor();
      renderAll();
    });
  }

  // Event Delegation: Availability Management
  if (availabilityList) {
    availabilityList.addEventListener("click", async (event) => {
      const card = event.target.closest(".availability-row-card");
      if (!card) return;

      const facilityId = card.getAttribute("data-id");
      const facility = state.facilities.find((item) => item.id === facilityId);
      if (!facility) return;

      const input = card.querySelector(".js-avail-input");
      const errorEl = card.querySelector(".js-avail-error");
      const liveAvailableEl = card.querySelector(".js-live-available");
      const liveOccupiedEl = card.querySelector(".js-live-occupied");

      const stepDownBtn = event.target.closest(".js-step-down");
      const stepUpBtn = event.target.closest(".js-step-up");
      const saveBtn = event.target.closest(".js-save-availability");

      if (stepDownBtn || stepUpBtn) {
        const currentVal = Number(input.value);
        const baseVal = Number.isNaN(currentVal) ? facility.availableSpaces : currentVal;
        const nextVal = stepUpBtn
          ? Math.min(facility.totalCapacity, baseVal + 1)
          : Math.max(0, baseVal - 1);

        input.value = String(nextVal);
        if (liveAvailableEl) liveAvailableEl.textContent = String(nextVal);
        if (liveOccupiedEl) liveOccupiedEl.textContent = String(Math.max(0, facility.totalCapacity - nextVal));
        if (errorEl) errorEl.classList.add("hidden");
        return;
      }

      if (saveBtn) {
        const parsed = Number(input.value);
        if (errorEl) errorEl.classList.add("hidden");

        if (input.value.trim() === "" || !Number.isInteger(parsed) || parsed < 0) {
          if (errorEl) {
            errorEl.textContent = "Enter a valid whole number (0 or greater).";
            errorEl.classList.remove("hidden");
          }
          return;
        }

        if (parsed > facility.totalCapacity) {
          if (errorEl) {
            errorEl.textContent = `Available spaces cannot exceed total capacity (${facility.totalCapacity}).`;
            errorEl.classList.remove("hidden");
          }
          return;
        }

        facility.availableSpaces = parsed;
        facility.lastUpdated = formatCurrentTimestamp();

        await syncFacilityToSupabase(facility, false);
        renderAll();
        showToast(`Updated ${facility.name}: ${parsed} available / ${facility.totalCapacity - parsed} occupied.`);
      }
    });

    availabilityList.addEventListener("input", (event) => {
      const input = event.target.closest(".js-avail-input");
      if (!input) return;

      const card = input.closest(".availability-row-card");
      const facilityId = input.getAttribute("data-id");
      const facility = state.facilities.find((item) => item.id === facilityId);
      if (!card || !facility) return;

      const errorEl = card.querySelector(".js-avail-error");
      const liveAvailableEl = card.querySelector(".js-live-available");
      const liveOccupiedEl = card.querySelector(".js-live-occupied");

      const val = Number(input.value);
      if (input.value.trim() === "" || !Number.isInteger(val) || val < 0 || val > facility.totalCapacity) {
        if (errorEl) {
          errorEl.textContent = `Must be a whole number between 0 and ${facility.totalCapacity}.`;
          errorEl.classList.remove("hidden");
        }
        return;
      }

      if (errorEl) errorEl.classList.add("hidden");
      if (liveAvailableEl) liveAvailableEl.textContent = String(val);
      if (liveOccupiedEl) liveOccupiedEl.textContent = String(facility.totalCapacity - val);
    });
  }

  // Event Bindings: Driver Reports
  reportFilterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.reportFilter = btn.getAttribute("data-report-filter") || "all";
      reportFilterButtons.forEach((pill) => pill.classList.toggle("active", pill === btn));
      renderDriverReports();
    });
  });

  if (operatorReportsList) {
    operatorReportsList.addEventListener("click", (event) => {
      const reviewBtn = event.target.closest(".js-review-report");
      const markBtn = event.target.closest(".js-mark-reviewed");

      if (reviewBtn) {
        openReviewModal(reviewBtn.getAttribute("data-id"));
      } else if (markBtn) {
        markReportAsReviewed(markBtn.getAttribute("data-id"));
      }
    });
  }

  if (closeReviewModalBtn) closeReviewModalBtn.addEventListener("click", closeReviewModal);
  if (cancelReviewModalBtn) cancelReviewModalBtn.addEventListener("click", closeReviewModal);
  if (reviewModal) {
    reviewModal.addEventListener("click", (event) => {
      if (event.target === reviewModal) closeReviewModal();
    });
  }
  if (confirmMarkReviewedBtn) {
    confirmMarkReviewedBtn.addEventListener("click", () => {
      if (activeReviewReportId) {
        markReportAsReviewed(activeReviewReportId);
      }
      closeReviewModal();
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeFacilityEditor();
      closeReviewModal();
      closeMobileSidebar();
    }
  });

  // Initial Render
  renderAll();
  syncSupabaseSession();
})();
