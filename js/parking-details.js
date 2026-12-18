/**
 * SmartPark Nagpur — Parking Details Page Logic
 * ---------------------------------------------------------------------------
 * Reads facility ID from the URL (?id=...), loads facility details (from
 * Supabase when configured, or clearly labelled sample demo data), renders
 * an interactive Leaflet + OpenStreetMap map, builds a Google Maps directions
 * link, and handles advisory incorrect availability reports.
 */

(function () {
  "use strict";

  // Extended sample metadata matched by facility id (kept separate so js/data.js stays untouched)
  const FACILITY_EXTRA_DEMO = {
    "sitabuldi-central": {
      parkingType: "Multi-Level Commercial Parking",
      openCloseStatus: "Open",
      lastUpdatedDateTime: "Sample update: 18 Dec 2026, 11:30 AM"
    },
    "zero-mile-metro": {
      parkingType: "Metro Park & Ride Hub",
      openCloseStatus: "Open",
      lastUpdatedDateTime: "Sample update: 18 Dec 2026, 11:25 AM"
    },
    "dharampeth-plaza": {
      parkingType: "Commercial Street Plaza Lot",
      openCloseStatus: "Open",
      lastUpdatedDateTime: "Sample update: 18 Dec 2026, 11:35 AM"
    },
    "nagpur-station-east": {
      parkingType: "Transit Station Concourse Lot",
      openCloseStatus: "Open",
      lastUpdatedDateTime: "Sample update: 18 Dec 2026, 11:20 AM"
    },
    "mihan-sez-hub": {
      parkingType: "IT / Business Park Mobility Hub",
      openCloseStatus: "Open",
      lastUpdatedDateTime: "Sample update: 18 Dec 2026, 11:15 AM"
    },
    "medical-square-lot": {
      parkingType: "Civic & Hospital Zone Parking",
      openCloseStatus: "Open",
      lastUpdatedDateTime: "Sample update: 18 Dec 2026, 11:38 AM"
    },
    "ambazari-lakefront": {
      parkingType: "Public Recreation Promenade Lot",
      openCloseStatus: "Open",
      lastUpdatedDateTime: "Sample update: 18 Dec 2026, 11:18 AM"
    }
  };

  const baseData = Array.isArray(window.SMARTPARK_DEMO_DATA)
    ? window.SMARTPARK_DEMO_DATA
    : [];

  const demoFacilities = baseData.map((item) => {
    const extra = FACILITY_EXTRA_DEMO[item.id] || {};
    return {
      ...item,
      parkingType: extra.parkingType || "Public Parking Facility",
      openCloseStatus: extra.openCloseStatus || "Open",
      lastUpdatedDateTime: extra.lastUpdatedDateTime || "Sample demo record"
    };
  });

  // DOM Elements
  const notFoundSection = document.getElementById("not-found-section");
  const notFoundMessage = document.getElementById("not-found-message");
  const detailsContent = document.getElementById("details-content");

  const facilityNameEl = document.getElementById("facility-name");
  const facilityAddressEl = document.getElementById("facility-address");
  const facilityOpenStatusEl = document.getElementById("facility-open-status");
  const facilityTypePillEl = document.getElementById("facility-type-pill");
  const lastUpdatedDisplayEl = document.getElementById("last-updated-display");

  const metricAvailableEl = document.getElementById("metric-available-spaces");
  const metricAvailabilityPercentEl = document.getElementById("metric-availability-percent");
  const metricTotalEl = document.getElementById("metric-total-capacity");
  const metricOccupiedEl = document.getElementById("metric-occupied-spaces");
  const metricChargesEl = document.getElementById("metric-charges");
  const occupancySummaryEl = document.getElementById("occupancy-summary-text");
  const progressBarEl = document.getElementById("availability-progress-bar");

  const specNameEl = document.getElementById("spec-name");
  const specAddressEl = document.getElementById("spec-address");
  const specTypeEl = document.getElementById("spec-type");
  const specHoursEl = document.getElementById("spec-hours");
  const specStatusEl = document.getElementById("spec-status");
  const specCarRateEl = document.getElementById("spec-car-rate");
  const specBikeRateEl = document.getElementById("spec-bike-rate");
  const specEntryNoteEl = document.getElementById("spec-entry-note");
  const specAmenitiesEl = document.getElementById("spec-amenities");

  const coordsChipEl = document.getElementById("coords-chip");
  const mapContainerEl = document.getElementById("parking-map");
  const mapFallbackTextEl = document.getElementById("map-fallback-text");
  const mapDistanceNoteEl = document.getElementById("map-distance-note");

  const getDirectionsBtn = document.getElementById("get-directions-btn");
  const mapDirectionsBtn = document.getElementById("map-directions-btn");
  const sampleFacilitySelect = document.getElementById("sample-facility-select");

  const reportForm = document.getElementById("details-report-form");
  const reportIssueSelect = document.getElementById("details-report-issue");
  const reportCommentInput = document.getElementById("details-report-comment");
  const submitReportBtn = document.getElementById("submit-report-btn");
  const reportFeedback = document.getElementById("details-report-feedback");

  let activeFacility = null;
  let leafletMap = null;

  function escapeHtml(value) {
    const div = document.createElement("div");
    div.textContent = String(value);
    return div.innerHTML;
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

  // Future Supabase fetch hook by facility ID
  async function loadFacilityById(facilityId) {
    const client = getSupabaseClient();
    if (client && facilityId) {
      try {
        const { data, error } = await client
          .from("parking_facilities")
          .select("*")
          .eq("id", facilityId)
          .single();

        if (!error && data) {
          return {
            id: data.id,
            name: data.name,
            address: data.address,
            parkingType: data.parking_type || "Public Parking Facility",
            totalSlots: Number(data.total_capacity || 0),
            availableSlots: Number(data.available_spaces || 0),
            carRatePerHour: Number(data.car_charge_per_hour || 0),
            bikeRatePerHour: Number(data.bike_charge_per_hour || 0),
            hours: data.operating_hours || "Open Daily",
            openCloseStatus: data.status || "Open",
            lastUpdatedDateTime: data.updated_at || "Recently updated",
            entryNote: data.entry_note || "Follow gate signage upon arrival.",
            distanceLabel: data.distance_label || "Nagpur",
            amenities: Array.isArray(data.amenities) ? data.amenities : [],
            lat: Number(data.latitude || 21.1458),
            lng: Number(data.longitude || 79.0882),
            isDemoData: false
          };
        }
      } catch (err) {
        // Fallback to local sample data below
      }
    }

    if (!facilityId) {
      return demoFacilities[0] || null;
    }

    return demoFacilities.find((item) => item.id === facilityId) || null;
  }

  function buildGoogleMapsDirectionsUrl(facility) {
    return (
      "https://www.google.com/maps/dir/?api=1&destination=" +
      encodeURIComponent(facility.lat + "," + facility.lng)
    );
  }

  function populateFacilitySwitcher(currentId) {
    if (!sampleFacilitySelect) return;

    sampleFacilitySelect.innerHTML = demoFacilities
      .map((item) => {
        const selected = item.id === currentId ? "selected" : "";
        return `<option value="${escapeHtml(item.id)}" ${selected}>${escapeHtml(item.name)} (${escapeHtml(item.area)})</option>`;
      })
      .join("");

    sampleFacilitySelect.addEventListener("change", () => {
      const nextId = sampleFacilitySelect.value;
      if (nextId) {
        window.location.href = "parking-details.html?id=" + encodeURIComponent(nextId);
      }
    });
  }

  function renderMap(facility) {
    if (!mapContainerEl) return;

    if (typeof window.L === "undefined") {
      if (mapFallbackTextEl) {
        mapFallbackTextEl.textContent =
          "Interactive Leaflet map could not load offline. Use the Get Directions button below to view " +
          facility.name +
          " on Google Maps.";
      }
      return;
    }

    mapContainerEl.innerHTML = "";

    if (leafletMap) {
      leafletMap.remove();
      leafletMap = null;
    }

    leafletMap = window.L.map("parking-map").setView([facility.lat, facility.lng], 15);

    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors"
    }).addTo(leafletMap);

    const popupMarkup = `
      <strong>${escapeHtml(facility.name)}</strong><br />
      ${escapeHtml(facility.address)}<br />
      <em>Sample open spaces: ${facility.availableSlots} / ${facility.totalSlots}</em>
    `;

    window.L.marker([facility.lat, facility.lng])
      .addTo(leafletMap)
      .bindPopup(popupMarkup)
      .openPopup();
  }

  function renderFacility(facility) {
    activeFacility = facility;

    const total = Number(facility.totalSlots || 0);
    const available = Math.max(0, Math.min(total, Number(facility.availableSlots || 0)));
    const occupied = Math.max(0, total - available);
    const availablePct = total > 0 ? Math.round((available / total) * 100) : 0;

    document.title = facility.name + " — SmartPark Nagpur";

    if (facilityNameEl) facilityNameEl.textContent = facility.name;
    if (facilityAddressEl) facilityAddressEl.textContent = facility.address;
    if (facilityTypePillEl) facilityTypePillEl.textContent = facility.parkingType;
    if (lastUpdatedDisplayEl) lastUpdatedDisplayEl.textContent = facility.lastUpdatedDateTime;

    if (facilityOpenStatusEl) {
      const isClosed = facility.openCloseStatus === "Closed";
      facilityOpenStatusEl.textContent = isClosed ? "Closed" : "Open";
      facilityOpenStatusEl.className = "status-badge " + (isClosed ? "status-full" : "status-available");
    }

    if (metricAvailableEl) metricAvailableEl.textContent = String(available);
    if (metricAvailabilityPercentEl) {
      metricAvailabilityPercentEl.textContent = `${availablePct}% of capacity currently open`;
    }
    if (metricTotalEl) metricTotalEl.textContent = String(total);
    if (metricOccupiedEl) metricOccupiedEl.textContent = String(occupied);
    if (metricChargesEl) {
      metricChargesEl.textContent = `4W ₹${facility.carRatePerHour}/hr • 2W ₹${facility.bikeRatePerHour}/hr`;
    }

    if (occupancySummaryEl) {
      occupancySummaryEl.textContent = `${available} available • ${occupied} occupied (${total} total spaces)`;
    }

    if (progressBarEl) {
      progressBarEl.style.width = `${availablePct}%`;
      progressBarEl.className = "progress-fill";
      if (available === 0) {
        progressBarEl.classList.add("full");
      } else if (availablePct <= 25) {
        progressBarEl.classList.add("limited");
      }
    }

    if (specNameEl) specNameEl.textContent = facility.name;
    if (specAddressEl) specAddressEl.textContent = facility.address;
    if (specTypeEl) specTypeEl.textContent = facility.parkingType;
    if (specHoursEl) specHoursEl.textContent = facility.hours;
    if (specStatusEl) specStatusEl.textContent = facility.openCloseStatus;
    if (specCarRateEl) specCarRateEl.textContent = `₹${facility.carRatePerHour} per hour`;
    if (specBikeRateEl) specBikeRateEl.textContent = `₹${facility.bikeRatePerHour} per hour`;
    if (specEntryNoteEl) specEntryNoteEl.textContent = facility.entryNote;

    if (specAmenitiesEl) {
      specAmenitiesEl.innerHTML = (facility.amenities || [])
        .map((tag) => `<span class="amenity-tag">${escapeHtml(tag)}</span>`)
        .join("");
    }

    if (coordsChipEl) {
      coordsChipEl.textContent = `${facility.lat.toFixed(4)}° N, ${facility.lng.toFixed(4)}° E`;
    }

    if (mapDistanceNoteEl) {
      mapDistanceNoteEl.textContent = `${facility.distanceLabel} • Map by Leaflet & OpenStreetMap.`;
    }

    const directionsUrl = buildGoogleMapsDirectionsUrl(facility);
    if (getDirectionsBtn) getDirectionsBtn.href = directionsUrl;
    if (mapDirectionsBtn) mapDirectionsBtn.href = directionsUrl;

    populateFacilitySwitcher(facility.id);
    renderMap(facility);
  }

  function showReportFeedback(message, type) {
    if (!reportFeedback) return;
    reportFeedback.textContent = message;
    reportFeedback.classList.remove("hidden", "success", "error");
    reportFeedback.classList.add(type);
  }

  // Submit Report Hook (Advisory Only — Never Changes Official Availability)
  async function submitAvailabilityReport(payload) {
    const client = getSupabaseClient();
    if (!client) {
      return {
        synced: false
      };
    }

    const { error } = await client.from("availability_reports").insert([
      {
        facility_id: payload.facilityId,
        facility_name: payload.facilityName,
        reported_issue: payload.issue,
        notes: payload.comment
      }
    ]);

    return {
      synced: !error
    };
  }

  if (reportForm) {
    reportForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!activeFacility) return;

      const issue = reportIssueSelect ? reportIssueSelect.value : "Count Significantly Off";
      const comment = reportCommentInput ? reportCommentInput.value.trim() : "";

      if (!comment || comment.length < 5) {
        showReportFeedback(
          "Please add a brief comment describing what you observed at the parking facility.",
          "error"
        );
        if (reportCommentInput) reportCommentInput.focus();
        return;
      }

      if (submitReportBtn) {
        submitReportBtn.disabled = true;
        submitReportBtn.textContent = "Submitting Report...";
      }

      try {
        const result = await submitAvailabilityReport({
          facilityId: activeFacility.id,
          facilityName: activeFacility.name,
          issue,
          comment
        });

        reportForm.reset();

        showReportFeedback(
          result.synced
            ? "Thank you! Your report has been sent to the parking operator for review. Official availability remains unchanged until verified by the operator."
            : "Thank you! Your report has been recorded in this preview (Supabase not yet configured). Remember: driver reports are reviewed by operators and do not automatically alter official availability.",
          "success"
        );
      } catch (err) {
        showReportFeedback("Could not submit report right now. Please try again.", "error");
      } finally {
        if (submitReportBtn) {
          submitReportBtn.disabled = false;
          submitReportBtn.textContent = "Submit Availability Report";
        }
      }
    });
  }

  // Smoothly focus report comment when clicking Report CTA
  const jumpReportBtn = document.getElementById("jump-to-report-btn");
  const heroReportBtn = document.getElementById("hero-report-btn");
  [jumpReportBtn, heroReportBtn].forEach((btn) => {
    if (btn) {
      btn.addEventListener("click", () => {
        setTimeout(() => {
          if (reportCommentInput) reportCommentInput.focus();
        }, 350);
      });
    }
  });

  // Initialize Page from URL ?id=...
  async function init() {
    const params = new URLSearchParams(window.location.search);
    const requestedId = (params.get("id") || "").trim();

    const facility = await loadFacilityById(requestedId);

    if (!facility) {
      if (detailsContent) detailsContent.classList.add("hidden");
      if (notFoundSection) notFoundSection.classList.remove("hidden");
      if (notFoundMessage && requestedId) {
        notFoundMessage.textContent =
          'No sample parking facility matched the URL ID "' + requestedId + '".';
      }
      return;
    }

    if (notFoundSection) notFoundSection.classList.add("hidden");
    if (detailsContent) detailsContent.classList.remove("hidden");
    renderFacility(facility);
  }

  init();
})();
