/**
 * SmartPark Nagpur — Sign Up Page Logic
 * ---------------------------------------------------------------------------
 * Handles Driver vs Parking Operator registration toggle, conditional
 * facility fields, form validation (including password matching), and
 * Supabase Auth preparation without fake authentication or localStorage
 * password storage.
 */

(function () {
  "use strict";

  const ACCOUNT_COPY = {
    driver: {
      eyebrow: "Driver Registration",
      title: "Driver Sign Up",
      subtitle: "Create your commuter account using your name, email, and mobile number.",
      emailPlaceholder: "driver@example.com"
    },
    operator: {
      eyebrow: "Parking Operator Registration",
      title: "Parking Operator Sign Up",
      subtitle: "Register your operator account and parking facility details in Nagpur.",
      emailPlaceholder: "operator@smartparknagpur.in"
    }
  };

  let activeRole = "driver";

  const roleTabs = document.querySelectorAll(".role-tab[data-role]");
  const rolePreviewItems = document.querySelectorAll(".role-preview-item[data-role-preview]");
  const roleInput = document.getElementById("signup-role");

  const roleEyebrow = document.getElementById("signup-role-eyebrow");
  const signupTitle = document.getElementById("signup-title");
  const signupSubtitle = document.getElementById("signup-subtitle");

  const fullNameInput = document.getElementById("signup-name");
  const mobileInput = document.getElementById("signup-mobile");
  const emailInput = document.getElementById("signup-email");
  const passwordInput = document.getElementById("signup-password");
  const confirmPasswordInput = document.getElementById("signup-confirm-password");

  const operatorFieldsContainer = document.getElementById("operator-fields");
  const facilityNameInput = document.getElementById("operator-facility-name");
  const facilityAddressInput = document.getElementById("operator-facility-address");

  const passwordToggleButtons = document.querySelectorAll(".js-toggle-password");
  const signupForm = document.getElementById("signup-form");
  const signupSubmitBtn = document.getElementById("signup-submit-btn");
  const signupStatus = document.getElementById("signup-status");
  const loginRedirectLink = document.getElementById("login-redirect-link");

  function showStatus(message, type) {
    if (!signupStatus) return;
    signupStatus.textContent = message;
    signupStatus.classList.remove("hidden", "info", "error");
    signupStatus.classList.add(type);
  }

  function clearStatus() {
    if (!signupStatus) return;
    signupStatus.textContent = "";
    signupStatus.classList.add("hidden");
    signupStatus.classList.remove("info", "error");
  }

  function setAccountRole(role) {
    if (!ACCOUNT_COPY[role]) return;
    activeRole = role;
    const copy = ACCOUNT_COPY[role];
    const isOperator = role === "operator";

    if (roleInput) roleInput.value = role;
    if (roleEyebrow) roleEyebrow.textContent = copy.eyebrow;
    if (signupTitle) signupTitle.textContent = copy.title;
    if (signupSubtitle) signupSubtitle.textContent = copy.subtitle;
    if (emailInput) emailInput.placeholder = copy.emailPlaceholder;

    if (operatorFieldsContainer) {
      operatorFieldsContainer.classList.toggle("hidden", !isOperator);
    }

    if (facilityNameInput) {
      facilityNameInput.required = isOperator;
      facilityNameInput.disabled = !isOperator;
    }

    if (facilityAddressInput) {
      facilityAddressInput.required = isOperator;
      facilityAddressInput.disabled = !isOperator;
    }

    roleTabs.forEach((tab) => {
      const isSelected = tab.getAttribute("data-role") === role;
      tab.classList.toggle("active", isSelected);
      tab.setAttribute("aria-selected", String(isSelected));
    });

    rolePreviewItems.forEach((item) => {
      const isMatch = item.getAttribute("data-role-preview") === role;
      item.classList.toggle("highlighted", isMatch);
    });

    if (loginRedirectLink) {
      loginRedirectLink.href = "login.html?role=" + encodeURIComponent(role);
    }

    clearStatus();
  }

  roleTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      setAccountRole(tab.getAttribute("data-role"));
    });
  });

  rolePreviewItems.forEach((item) => {
    item.style.cursor = "pointer";
    item.addEventListener("click", () => {
      setAccountRole(item.getAttribute("data-role-preview"));
    });
  });

  // Support optional ?role=operator or ?role=driver query parameter
  const urlParams = new URLSearchParams(window.location.search);
  const initialRole = (urlParams.get("role") || "").trim().toLowerCase();
  setAccountRole(initialRole === "operator" ? "operator" : "driver");

  // Show/Hide Password Toggles
  passwordToggleButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-target");
      const targetInput = targetId ? document.getElementById(targetId) : null;
      if (!targetInput) return;

      const isHidden = targetInput.type === "password";
      targetInput.type = isHidden ? "text" : "password";
      btn.textContent = isHidden ? "Hide" : "Show";
      btn.setAttribute("aria-pressed", String(isHidden));
    });
  });

  function validateMobile(rawMobile) {
    const digitsOnly = rawMobile.replace(/[\s\-+()]/g, "");
    return /^\d{10,13}$/.test(digitsOnly);
  }

  /**
   * Future Supabase registration dispatch.
   * Uses window.SMARTPARK_SUPABASE_CONFIG from js/supabase-config.js when present.
   * Never fakes sign-up or stores passwords in localStorage.
   */
  async function submitToSupabase(payload) {
    const cfg = window.SMARTPARK_SUPABASE_CONFIG;
    const hasSupabase =
      cfg &&
      cfg.url &&
      cfg.anonKey &&
      window.supabase &&
      typeof window.supabase.createClient === "function";

    if (!hasSupabase) {
      return {
        ok: false,
        reason: "NOT_CONFIGURED",
        message:
          "Validation passed for " +
          (payload.role === "operator" ? "Parking Operator" : "Driver") +
          " sign up. Supabase authentication is not configured yet — add your Supabase URL, anon key, and SDK in js/supabase-config.js to create real accounts."
      };
    }

    const client = window.supabase.createClient(cfg.url, cfg.anonKey);
    const metadata = {
      full_name: payload.fullName,
      mobile: payload.mobile,
      role: payload.role
    };

    if (payload.role === "operator") {
      metadata.facility_name = payload.facilityName;
      metadata.facility_address = payload.facilityAddress;
    }

    const { data, error } = await client.auth.signUp({
      email: payload.email,
      password: payload.password,
      options: {
        data: metadata
      }
    });

    if (error) {
      return {
        ok: false,
        reason: "AUTH_ERROR",
        message: error.message
      };
    }

    return {
      ok: true,
      data
    };
  }

  if (signupForm) {
    signupForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearStatus();

      const fullName = fullNameInput ? fullNameInput.value.trim() : "";
      const mobile = mobileInput ? mobileInput.value.trim() : "";
      const email = emailInput ? emailInput.value.trim() : "";
      const password = passwordInput ? passwordInput.value : "";
      const confirmPassword = confirmPasswordInput ? confirmPasswordInput.value : "";
      const facilityName = facilityNameInput ? facilityNameInput.value.trim() : "";
      const facilityAddress = facilityAddressInput ? facilityAddressInput.value.trim() : "";

      if (!fullName || fullName.length < 2) {
        showStatus("Please enter your full name.", "error");
        if (fullNameInput) fullNameInput.focus();
        return;
      }

      if (!validateMobile(mobile)) {
        showStatus("Please enter a valid 10-digit mobile number.", "error");
        if (mobileInput) mobileInput.focus();
        return;
      }

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showStatus("Please enter a valid email address.", "error");
        if (emailInput) emailInput.focus();
        return;
      }

      if (activeRole === "operator") {
        if (!facilityName) {
          showStatus("Please enter your Parking Facility Name.", "error");
          if (facilityNameInput) facilityNameInput.focus();
          return;
        }
        if (!facilityAddress) {
          showStatus("Please enter your Parking Facility Address.", "error");
          if (facilityAddressInput) facilityAddressInput.focus();
          return;
        }
      }

      if (!password || password.length < 6) {
        showStatus("Password must be at least 6 characters long.", "error");
        if (passwordInput) passwordInput.focus();
        return;
      }

      if (password !== confirmPassword) {
        showStatus("Passwords do not match. Please re-enter matching passwords.", "error");
        if (confirmPasswordInput) confirmPasswordInput.focus();
        return;
      }

      if (signupSubmitBtn) {
        signupSubmitBtn.disabled = true;
        signupSubmitBtn.textContent = "Checking Registration...";
      }

      try {
        const result = await submitToSupabase({
          role: activeRole,
          fullName,
          mobile,
          email,
          password,
          facilityName,
          facilityAddress
        });

        if (!result.ok) {
          const type = result.reason === "NOT_CONFIGURED" ? "info" : "error";
          showStatus(result.message, type);
        } else {
          showStatus(
            "Account created! Please check your email to verify your SmartPark Nagpur account before logging in.",
            "info"
          );
          signupForm.reset();
          setAccountRole(activeRole);
        }
      } catch (err) {
        showStatus("Unable to submit registration. Please try again later.", "error");
      } finally {
        if (signupSubmitBtn) {
          signupSubmitBtn.disabled = false;
          signupSubmitBtn.textContent = "Create Account";
        }
      }
    });
  }
})();
