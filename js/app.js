/**
 * SmartPark Nagpur — Homepage Interactions
 * ---------------------------------------------------------------------------
 * Handles navigation, location search & filters, hero snapshot preview,
 * facility details/navigation modal, login notice modal, and contact form.
 */

(function () {
  "use strict";

  const facilities = Array.isArray(window.SMARTPARK_DEMO_DATA)
    ? window.SMARTPARK_DEMO_DATA
    : [];

  // Shared filter state
  const state = {
    query: "",
    area: "all",
    vehicle: "all",
    status: "all"
  };

  // DOM References
  const navToggle = document.getElementById("nav-toggle");
  const primaryNav = document.getElementById("primary-nav");
  const navLinks = document.querySelectorAll(".nav-link");

  const searchForm = document.getElementById("parking-search-form");
  const locationInput = document.getElementById("location-input");
  const vehicleSelect = document.getElementById("vehicle-select");
  const areaChips = document.querySelectorAll(".chip[data-area]");
  const statusPills = document.querySelectorAll(".filter-pill[data-status]");
  const resetFiltersBtn = document.getElementById("reset-filters-btn");
  const emptyResetBtn = document.getElementById("empty-reset-btn");

  const parkingGrid = document.getElementById("parking-grid");
  const emptyState = document.getElementById("empty-state");
  const resultsCount = document.getElementById("results-count");

  const statTotalHubs = document.getElementById("stat-total-hubs");
  const statOpenSlots = document.getElementById("stat-open-slots");
  const heroFeaturedList = document.getElementById("hero-featured-list");

  const facilityModal = document.getElementById("facility-modal");
  const modalTitle = document.getElementById("modal-title");
  const modalSubtitle = document.getElementById("modal-subtitle");
  const modalBody = document.getElementById("modal-body");
  const modalMapsLink = document.getElementById("modal-maps-link");
  const closeFacilityModalBtn = document.getElementById("close-facility-modal");
  const modalSecondaryCloseBtn = document.getElementById("modal-secondary-close");

  const contactForm = document.getElementById("contact-form");
  const contactFeedback = document.getElementById("contact-feedback");
  const footerZoneLinks = document.querySelectorAll("[data-footer-area]");

  // Safely escape text before inserting into HTML strings
  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = String(text);
    return div.innerHTML;
  }

  function getStatusClass(status) {
    if (status === "Available") return "status-available";
    if (status === "Limited") return "status-limited";
    return "status-full";
  }

  function getProgressClass(status) {
    if (status === "Limited") return "limited";
    if (status === "Full") return "full";
    return "";
  }

  function getStatusLabel(status) {
    if (status === "Limited") return "Filling Fast";
    return status;
  }

  function buildGoogleMapsUrl(facility) {
    return (
      "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(facility.lat + "," + facility.lng)
    );
  }

  // Render the hero snapshot card with top 3 Nagpur sample hubs
  function renderHeroSnapshot() {
    if (!heroFeaturedList || !statTotalHubs || !statOpenSlots) return;

    const totalOpen = facilities.reduce((sum, item) => sum + item.availableSlots, 0);
    statTotalHubs.textContent = String(facilities.length);
    statOpenSlots.textContent = String(totalOpen);

    const previewItems = facilities.slice(0, 3);
    heroFeaturedList.innerHTML = previewItems
      .map((item) => {
        return `
          <div class="snapshot-row">
            <div>
              <div class="snapshot-row-title">${escapeHtml(item.name)}</div>
              <div class="snapshot-row-meta">${escapeHtml(item.area)} • ₹${item.carRatePerHour}/hr (4W)</div>
            </div>
            <div class="snapshot-row-slots">
              <strong>${item.availableSlots} open</strong>
              <span>of ${item.totalSlots} slots</span>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // Filter facilities based on search query, quick area chip, vehicle type, and status
  function getFilteredFacilities() {
    const query = state.query.trim().toLowerCase();

    return facilities.filter((item) => {
      const matchesArea = state.area === "all" || item.area.toLowerCase() === state.area.toLowerCase();
      const matchesStatus = state.status === "all" || item.status === state.status;
      const matchesVehicle =
        state.vehicle === "all" ||
        (state.vehicle === "car" && item.supportsCar) ||
        (state.vehicle === "bike" && item.supportsBike);

      const searchableText = [item.name, item.area, item.address, item.amenities.join(" ")]
        .join(" ")
        .toLowerCase();
      const matchesQuery = !query || searchableText.includes(query);

      return matchesArea && matchesStatus && matchesVehicle && matchesQuery;
    });
  }

  // Render parking availability cards
  function renderParkingCards() {
    if (!parkingGrid || !emptyState || !resultsCount) return;

    const filtered = getFilteredFacilities();
    const label = filtered.length === 1 ? "location" : "locations";
    resultsCount.textContent = `Showing ${filtered.length} sample ${label}`;

    if (filtered.length === 0) {
      parkingGrid.innerHTML = "";
      emptyState.classList.remove("hidden");
      return;
    }

    emptyState.classList.add("hidden");

    parkingGrid.innerHTML = filtered
      .map((item) => {
        const occupiedRatio =
          item.totalSlots > 0
            ? Math.round(((item.totalSlots - item.availableSlots) / item.totalSlots) * 100)
            : 100;
        const availablePercent = Math.max(0, 100 - occupiedRatio);

        const amenitiesMarkup = item.amenities
          .map((tag) => `<span class="amenity-tag">${escapeHtml(tag)}</span>`)
          .join("");

        return `
          <article class="parking-card" data-facility-id="${escapeHtml(item.id)}">
            <div class="card-top">
              <div>
                <span class="area-tag">${escapeHtml(item.area)}</span>
                <h3>${escapeHtml(item.name)}</h3>
                <p class="parking-address">${escapeHtml(item.address)}</p>
              </div>
              <span class="status-badge ${getStatusClass(item.status)}">
                ${escapeHtml(getStatusLabel(item.status))}
              </span>
            </div>

            <div class="occupancy-block">
              <div class="occupancy-row">
                <span>Reported Slots (Demo)</span>
                <strong>${item.availableSlots} / ${item.totalSlots} open</strong>
              </div>
              <div class="progress-track" aria-hidden="true">
                <div
                  class="progress-fill ${getProgressClass(item.status)}"
                  style="width: ${availablePercent}%"
                ></div>
              </div>
            </div>

            <div class="tariff-row">
              <div class="tariff-box">
                <span>4-Wheeler Rate</span>
                <strong>₹${item.carRatePerHour} / hr</strong>
              </div>
              <div class="tariff-box">
                <span>2-Wheeler Rate</span>
                <strong>₹${item.bikeRatePerHour} / hr</strong>
              </div>
            </div>

            <div class="amenities-list" aria-label="Facility features">
              ${amenitiesMarkup}
            </div>

            <div class="card-actions">
              <button
                type="button"
                class="btn btn-outline-dark btn-sm js-view-details"
                data-id="${escapeHtml(item.id)}"
              >
                View Details
              </button>
              <button
                type="button"
                class="btn btn-primary btn-sm js-navigate"
                data-id="${escapeHtml(item.id)}"
              >
                Navigate
              </button>
            </div>

            <div class="card-demo-caption">
              <span>${escapeHtml(item.hours)}</span>
              <span>Sample Demo Data</span>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function syncAreaChips() {
    areaChips.forEach((chip) => {
      const chipArea = chip.getAttribute("data-area");
      chip.classList.toggle("active", chipArea === state.area);
    });
  }

  function syncStatusPills() {
    statusPills.forEach((pill) => {
      const pillStatus = pill.getAttribute("data-status");
      pill.classList.toggle("active", pillStatus === state.status);
    });
  }

  function resetAllFilters() {
    state.query = "";
    state.area = "all";
    state.vehicle = "all";
    state.status = "all";

    if (locationInput) locationInput.value = "";
    if (vehicleSelect) vehicleSelect.value = "all";

    syncAreaChips();
    syncStatusPills();
    renderParkingCards();
  }

  // Open Facility Modal (used for both View Details & Navigate preview)
  function openFacilityModal(facilityId, focusMode) {
    const facility = facilities.find((item) => item.id === facilityId);
    if (!facility || !facilityModal) return;

    modalTitle.textContent = facility.name;
    modalSubtitle.textContent = `${facility.area} • ${facility.address}`;
    modalMapsLink.href = buildGoogleMapsUrl(facility);

    const headingNote =
      focusMode === "navigate"
        ? "Navigation & Entry Guidance"
        : "Facility & Tariff Overview";

    modalBody.innerHTML = `
      <div class="notice-box">
        <strong>${escapeHtml(headingNote)}</strong>
        <p style="margin-top: 6px;">
          ${escapeHtml(facility.entryNote)} (${escapeHtml(facility.distanceLabel)})
        </p>
      </div>

      <div class="modal-detail-grid">
        <div class="detail-tile">
          <span>Sample Availability</span>
          <strong>${facility.availableSlots} of ${facility.totalSlots} slots open</strong>
        </div>
        <div class="detail-tile">
          <span>Operating Hours</span>
          <strong>${escapeHtml(facility.hours)}</strong>
        </div>
        <div class="detail-tile">
          <span>4-Wheeler Tariff</span>
          <strong>₹${facility.carRatePerHour} / hour</strong>
        </div>
        <div class="detail-tile">
          <span>2-Wheeler Tariff</span>
          <strong>₹${facility.bikeRatePerHour} / hour</strong>
        </div>
      </div>

      <p style="font-size: 0.84rem; color: #64748b;">
        * Displayed slot availability is sample demonstration data. Confirm roadside signage upon arrival.
      </p>
    `;

    facilityModal.classList.remove("hidden");
  }

  function closeFacilityModal() {
    if (facilityModal) facilityModal.classList.add("hidden");
  }

  // Event Listeners: Mobile Navigation
  if (navToggle && primaryNav) {
    navToggle.addEventListener("click", () => {
      const isOpen = primaryNav.classList.toggle("open");
      navToggle.setAttribute("aria-expanded", String(isOpen));
    });

    navLinks.forEach((link) => {
      link.addEventListener("click", () => {
        primaryNav.classList.remove("open");
        navToggle.setAttribute("aria-expanded", "false");
        navLinks.forEach((item) => item.classList.remove("active"));
        link.classList.add("active");
      });
    });
  }

  // Event Listeners: Search Form & Filters
  if (searchForm) {
    searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      state.query = locationInput ? locationInput.value : "";
      state.vehicle = vehicleSelect ? vehicleSelect.value : "all";
      renderParkingCards();

      const previewSection = document.getElementById("availability-preview");
      if (previewSection) {
        previewSection.scrollIntoView({ behavior: "smooth" });
      }
    });
  }

  if (locationInput) {
    locationInput.addEventListener("input", () => {
      state.query = locationInput.value;
      renderParkingCards();
    });
  }

  if (vehicleSelect) {
    vehicleSelect.addEventListener("change", () => {
      state.vehicle = vehicleSelect.value;
      renderParkingCards();
    });
  }

  areaChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      state.area = chip.getAttribute("data-area") || "all";
      state.query = "";
      if (locationInput) locationInput.value = "";
      syncAreaChips();
      renderParkingCards();
    });
  });

  statusPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      state.status = pill.getAttribute("data-status") || "all";
      syncStatusPills();
      renderParkingCards();
    });
  });

  footerZoneLinks.forEach((link) => {
    link.addEventListener("click", () => {
      const area = link.getAttribute("data-footer-area") || "all";
      state.area = area;
      state.query = "";
      if (locationInput) locationInput.value = "";
      syncAreaChips();
      renderParkingCards();
    });
  });

  if (resetFiltersBtn) resetFiltersBtn.addEventListener("click", resetAllFilters);
  if (emptyResetBtn) emptyResetBtn.addEventListener("click", resetAllFilters);

  // Event Delegation for Parking Card Buttons
  if (parkingGrid) {
    parkingGrid.addEventListener("click", (event) => {
      const detailsBtn = event.target.closest(".js-view-details");
      const navBtn = event.target.closest(".js-navigate");

      if (detailsBtn) {
        openFacilityModal(detailsBtn.getAttribute("data-id"), "details");
      } else if (navBtn) {
        openFacilityModal(navBtn.getAttribute("data-id"), "navigate");
      }
    });
  }

  // Modal Close Controls
  if (closeFacilityModalBtn) closeFacilityModalBtn.addEventListener("click", closeFacilityModal);
  if (modalSecondaryCloseBtn) modalSecondaryCloseBtn.addEventListener("click", closeFacilityModal);
  if (facilityModal) {
    facilityModal.addEventListener("click", (event) => {
      if (event.target === facilityModal) closeFacilityModal();
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeFacilityModal();
    }
  });

  // Contact Form Validation & Prototype Feedback
  if (contactForm && contactFeedback) {
    contactForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = document.getElementById("contact-name").value.trim();
      const email = document.getElementById("contact-email").value.trim();
      const message = document.getElementById("contact-message").value.trim();

      contactFeedback.classList.remove("hidden", "success", "error");

      if (!name || !email || !email.includes("@") || !message) {
        contactFeedback.textContent = "Please enter your name, a valid email address, and your message.";
        contactFeedback.classList.add("error");
        return;
      }

      contactFeedback.textContent =
        "Thank you, " +
        name +
        "! Your message has been recorded in this prototype preview (no backend email server connected).";
      contactFeedback.classList.add("success");
      contactForm.reset();
    });
  }

  // Initial Render
  renderHeroSnapshot();
  renderParkingCards();
})();
