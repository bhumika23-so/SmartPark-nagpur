/**
 * SmartPark Nagpur — Profile Page Logic
 * ---------------------------------------------------------------------------
 * Displays and manages Driver or Operator profile details, enforces role-based
 * restrictions (Drivers cannot view or edit Operator-only facility details),
 * redirects Dashboard navigation by role, validates profile & password forms,
 * and prepares Supabase integration without fake auth or localStorage passwords.
 */

(function () {
  "use strict";

  const SAMPLE_PROFILES = {
    driver: {
      fullName: "Aarav Deshmukh",
      email: "aarav.deshmukh@smartpark.demo",
      mobile: "9876543210",
      accountType: "driver",
      facilityName: "",
      facilityAddress: ""
    },
    operator: {
      fullName: "Meera Kulkarni",
      email: "meera.operator@smartpark.demo",
      mobile: "9823011223",
      accountType: "operator",
      facilityName: "Sitabuldi Main Market Multi-Level Lot",
      facilityAddress: "Variety Square, Near Sitabuldi Metro Station, Nagpur"
    }
  };

  const state = {
    profile: { ...SAMPLE_PROFILES.driver },
    isEditing: false,
    isAuthenticatedSession: false
  };

  // DOM References
  const sidebar = document.getElementById("profile-sidebar");
  const backdrop = document.getElementById("profile-backdrop");
  const mobileMenuBtn = document.getElementById("profile-mobile-menu-btn");
  const sidebarCloseBtn = document.getElementById("profile-sidebar-close");
  const sidebarRoleSubtitle = document.getElementById("sidebar-role-subtitle");
  const navDashboardLink = document.getElementById("nav-dashboard-link");
  const heroDashboardBtn = document.getElementById("hero-dashboard-btn");
  const logoutBtn = document.getElementById("profile-logout-btn");

  const previewRoleSwitch = document.getElementById("preview-role-switch");
  const previewRoleButtons = document.querySelectorAll(".preview-role-btn[data-preview-role]");

  const avatarInitialsEl = document.getElementById("profile-avatar-initials");
  const dataBadgeEl = document.getElementById("profile-data-badge");
  const roleBadgeEl = document.getElementById("profile-role-badge");
  const summaryFullNameEl = document.getElementById("summary-full-name");
  const summaryEmailEl = document.getElementById("summary-email");

  const editModeIndicator = document.getElementById("edit-mode-indicator");
  const editProfileBtn = document.getElementById("edit-profile-btn");
  const profileEditActions = document.getElementById("profile-edit-actions");
  const cancelProfileBtn = document.getElementById("cancel-profile-btn");
  const saveProfileBtn = document.getElementById("save-profile-btn");

  const profileForm = document.getElementById("profile-form");
  const fullNameInput = document.getElementById("profile-full-name");
  const accountTypeInput = document.getElementById("profile-account-type");
  const emailInput = document.getElementById("profile-email");
  const mobileInput = document.getElementById("profile-mobile");
  const profileFeedback = document.getElementById("profile-form-feedback");

  const operatorOnlySection = document.getElementById("operator-only-section");
  const facilityNameInput = document.getElementById("operator-facility-name");
  const facilityAddressInput = document.getElementById("operator-facility-address");

  const passwordForm = document.getElementById("password-form");
  const currentPasswordInput = document.getElementById("current-password");
  const newPasswordInput = document.getElementById("new-password");
  const confirmNewPasswordInput = document.getElementById("confirm-new-password");
  const updatePasswordBtn = document.getElementById("update-password-btn");
  const passwordFeedback = document.getElementById("password-feedback");
  const passwordToggleBtns = document.querySelectorAll(".js-toggle-pw");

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

  function showFeedback(el, message, type) {
    if (!el) return;
    el.textContent = message;
    el.classList.remove("hidden", "success", "error");
    el.classList.add(type);
  }

  function clearFeedback(el) {
    if (!el) return;
    el.textContent = "";
    el.classList.add("hidden");
    el.classList.remove("success", "error");
  }

  function computeInitials(name) {
    const parts = String(name || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return "SP";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function validateMobile(rawMobile) {
    const digitsOnly = rawMobile.replace(/[\s\-+()]/g, "");
    return /^\d{10,13}$/.test(digitsOnly);
  }

  function syncRoleNavigation() {
    const isOperator = state.profile.accountType === "operator";
    const dashboardHref = isOperator ? "operator-dashboard.html" : "driver-dashboard.html";
    const dashboardLabel = isOperator ? "Go to Operator Dashboard" : "Go to Driver Dashboard";

    if (navDashboardLink) navDashboardLink.href = dashboardHref;
    if (heroDashboardBtn) {
      heroDashboardBtn.href = dashboardHref;
      heroDashboardBtn.textContent = dashboardLabel;
    }
    if (sidebarRoleSubtitle) {
      sidebarRoleSubtitle.textContent = isOperator ? "Operator Portal" : "Driver Portal";
    }
  }

  function applyEditMode(editing) {
    state.isEditing = editing;
    const isOperator = state.profile.accountType === "operator";

    if (fullNameInput) fullNameInput.readOnly = !editing;
    if (emailInput) emailInput.readOnly = !editing;
    if (mobileInput) mobileInput.readOnly = !editing;

    // Enforce strict protection: Drivers can NEVER edit operator-only fields
    if (facilityNameInput) {
      facilityNameInput.disabled = !isOperator;
      facilityNameInput.readOnly = !isOperator || !editing;
      facilityNameInput.required = isOperator;
    }

    if (facilityAddressInput) {
      facilityAddressInput.disabled = !isOperator;
      facilityAddressInput.readOnly = !isOperator || !editing;
      facilityAddressInput.required = isOperator;
    }

    if (profileEditActions) profileEditActions.classList.toggle("hidden", !editing);
    if (editProfileBtn) editProfileBtn.classList.toggle("hidden", editing);

    if (editModeIndicator) {
      editModeIndicator.textContent = editing ? "Editing Profile" : "Read-Only View";
      editModeIndicator.classList.toggle("editing", editing);
    }
  }

  function renderProfile() {
    const p = state.profile;
    const isOperator = p.accountType === "operator";
    const roleLabel = isOperator ? "Operator" : "Driver";

    if (avatarInitialsEl) avatarInitialsEl.textContent = computeInitials(p.fullName);
    if (roleBadgeEl) roleBadgeEl.textContent = roleLabel;
    if (summaryFullNameEl) summaryFullNameEl.textContent = p.fullName;
    if (summaryEmailEl) summaryEmailEl.textContent = p.email;
    if (dataBadgeEl) {
      dataBadgeEl.textContent = state.isAuthenticatedSession
        ? "SUPABASE AUTHENTICATED"
        : "SAMPLE PROFILE DATA";
    }

    if (fullNameInput) fullNameInput.value = p.fullName;
    if (accountTypeInput) accountTypeInput.value = roleLabel;
    if (emailInput) emailInput.value = p.email;
    if (mobileInput) mobileInput.value = p.mobile;

    if (operatorOnlySection) {
      operatorOnlySection.classList.toggle("hidden", !isOperator);
    }

    if (facilityNameInput) {
      facilityNameInput.value = isOperator ? p.facilityName : "";
    }
    if (facilityAddressInput) {
      facilityAddressInput.value = isOperator ? p.facilityAddress : "";
    }

    previewRoleButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-preview-role") === p.accountType);
    });

    syncRoleNavigation();
    applyEditMode(state.isEditing);
  }

  // Load authenticated Supabase user profile if configured
  async function loadSupabaseProfile() {
    const client = getSupabaseClient();
    if (!client) return;

    try {
      const { data } = await client.auth.getUser();
      if (!data || !data.user) return;

      const user = data.user;
      const meta = user.user_metadata || {};
      const role = meta.role === "operator" ? "operator" : "driver";

      state.isAuthenticatedSession = true;
      state.profile = {
        fullName: meta.full_name || "SmartPark User",
        email: user.email || "",
        mobile: meta.mobile || "",
        accountType: role,
        facilityName: role === "operator" ? meta.facility_name || "" : "",
        facilityAddress: role === "operator" ? meta.facility_address || "" : ""
      };

      if (previewRoleSwitch) {
        previewRoleSwitch.classList.add("hidden");
      }

      renderProfile();
    } catch (err) {
      // Keep sample preview profile if Supabase session lookup fails
    }
  }

  // Future Supabase profile update hook
  async function saveProfileToSupabase(updated) {
    const client = getSupabaseClient();
    if (!client || !state.isAuthenticatedSession) {
      return { synced: false };
    }

    const metadata = {
      full_name: updated.fullName,
      mobile: updated.mobile
    };

    if (updated.accountType === "operator") {
      metadata.facility_name = updated.facilityName;
      metadata.facility_address = updated.facilityAddress;
    }

    const { error } = await client.auth.updateUser({
      email: updated.email,
      data: metadata
    });

    if (error) {
      throw new Error(error.message);
    }

    return { synced: true };
  }

  // Future Supabase password update hook (never stores password in localStorage)
  async function updatePasswordInSupabase(newPassword) {
    const client = getSupabaseClient();
    if (!client || !state.isAuthenticatedSession) {
      return { synced: false };
    }

    const { error } = await client.auth.updateUser({
      password: newPassword
    });

    if (error) {
      throw new Error(error.message);
    }

    return { synced: true };
  }

  // Mobile Drawer Listeners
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

  if (mobileMenuBtn) mobileMenuBtn.addEventListener("click", openMobileSidebar);
  if (sidebarCloseBtn) sidebarCloseBtn.addEventListener("click", closeMobileSidebar);
  if (backdrop) backdrop.addEventListener("click", closeMobileSidebar);

  // Logout Listener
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
      const roleParam = state.profile.accountType === "operator" ? "operator" : "driver";
      window.location.href = "login.html?role=" + encodeURIComponent(roleParam);
    });
  }

  // Preview Role Toggle (only active in unauthenticated sample preview mode)
  previewRoleButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.isAuthenticatedSession) return;
      const role = btn.getAttribute("data-preview-role");
      if (role !== "driver" && role !== "operator") return;

      state.profile = { ...SAMPLE_PROFILES[role] };
      state.isEditing = false;
      clearFeedback(profileFeedback);
      clearFeedback(passwordFeedback);
      renderProfile();
    });
  });

  // Edit / Cancel Profile
  if (editProfileBtn) {
    editProfileBtn.addEventListener("click", () => {
      clearFeedback(profileFeedback);
      applyEditMode(true);
      if (fullNameInput) fullNameInput.focus();
    });
  }

  if (cancelProfileBtn) {
    cancelProfileBtn.addEventListener("click", () => {
      clearFeedback(profileFeedback);
      state.isEditing = false;
      renderProfile();
    });
  }

  // Save Profile Changes
  if (profileForm) {
    profileForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!state.isEditing) return;

      clearFeedback(profileFeedback);

      const fullName = fullNameInput ? fullNameInput.value.trim() : "";
      const email = emailInput ? emailInput.value.trim() : "";
      const mobile = mobileInput ? mobileInput.value.trim() : "";
      const isOperator = state.profile.accountType === "operator";
      const facilityName = isOperator && facilityNameInput ? facilityNameInput.value.trim() : "";
      const facilityAddress = isOperator && facilityAddressInput ? facilityAddressInput.value.trim() : "";

      if (!fullName || fullName.length < 2) {
        showFeedback(profileFeedback, "Please enter a valid full name.", "error");
        if (fullNameInput) fullNameInput.focus();
        return;
      }

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showFeedback(profileFeedback, "Please enter a valid email address.", "error");
        if (emailInput) emailInput.focus();
        return;
      }

      if (!validateMobile(mobile)) {
        showFeedback(profileFeedback, "Please enter a valid 10-digit mobile number.", "error");
        if (mobileInput) mobileInput.focus();
        return;
      }

      if (isOperator && (!facilityName || !facilityAddress)) {
        showFeedback(
          profileFeedback,
          "Operators must provide both Parking Facility Name and Facility Address.",
          "error"
        );
        return;
      }

      const updatedProfile = {
        ...state.profile,
        fullName,
        email,
        mobile,
        facilityName: isOperator ? facilityName : "",
        facilityAddress: isOperator ? facilityAddress : ""
      };

      if (saveProfileBtn) {
        saveProfileBtn.disabled = true;
        saveProfileBtn.textContent = "Saving...";
      }

      try {
        const result = await saveProfileToSupabase(updatedProfile);
        state.profile = updatedProfile;
        state.isEditing = false;
        renderProfile();

        showFeedback(
          profileFeedback,
          result.synced
            ? "Profile changes saved to your Supabase account."
            : "Profile changes updated in session preview (connect Supabase to persist permanently).",
          "success"
        );
      } catch (err) {
        showFeedback(profileFeedback, err.message || "Could not save profile changes.", "error");
      } finally {
        if (saveProfileBtn) {
          saveProfileBtn.disabled = false;
          saveProfileBtn.textContent = "Save Changes";
        }
      }
    });
  }

  // Password Visibility Toggles
  passwordToggleBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-target");
      const input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;

      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";
      btn.textContent = isHidden ? "Hide" : "Show";
      btn.setAttribute("aria-pressed", String(isHidden));
    });
  });

  // Change Password Form (Prepared for Supabase Integration — Never stores passwords)
  if (passwordForm) {
    passwordForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearFeedback(passwordFeedback);

      const currentPassword = currentPasswordInput ? currentPasswordInput.value : "";
      const newPassword = newPasswordInput ? newPasswordInput.value : "";
      const confirmNewPassword = confirmNewPasswordInput ? confirmNewPasswordInput.value : "";

      if (!currentPassword) {
        showFeedback(passwordFeedback, "Please enter your current password.", "error");
        if (currentPasswordInput) currentPasswordInput.focus();
        return;
      }

      if (!newPassword || newPassword.length < 6) {
        showFeedback(passwordFeedback, "New password must be at least 6 characters long.", "error");
        if (newPasswordInput) newPasswordInput.focus();
        return;
      }

      if (newPassword !== confirmNewPassword) {
        showFeedback(passwordFeedback, "New password and confirmation do not match.", "error");
        if (confirmNewPasswordInput) confirmNewPasswordInput.focus();
        return;
      }

      if (updatePasswordBtn) {
        updatePasswordBtn.disabled = true;
        updatePasswordBtn.textContent = "Updating...";
      }

      try {
        const result = await updatePasswordInSupabase(newPassword);
        passwordForm.reset();

        showFeedback(
          passwordFeedback,
          result.synced
            ? "Password updated successfully via Supabase Auth."
            : "Password validation passed. Connect Supabase Auth in js/supabase-config.js to update real account passwords (nothing was stored in localStorage).",
          "success"
        );
      } catch (err) {
        showFeedback(passwordFeedback, err.message || "Could not update password.", "error");
      } finally {
        if (updatePasswordBtn) {
          updatePasswordBtn.disabled = false;
          updatePasswordBtn.textContent = "Update Password";
        }
      }
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMobileSidebar();
    }
  });

  // Initialize from optional ?role=operator or ?role=driver URL parameter
  const params = new URLSearchParams(window.location.search);
  const requestedRole = (params.get("role") || "").trim().toLowerCase();
  if (requestedRole === "operator") {
    state.profile = { ...SAMPLE_PROFILES.operator };
  }

  renderProfile();
  loadSupabaseProfile();
})();
