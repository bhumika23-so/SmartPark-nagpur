/**
 * SmartPark Nagpur — Login Page Logic
 * ---------------------------------------------------------------------------
 * Handles role switching (Driver Login vs Parking Operator Login), password
 * visibility toggle, form validation, Sign Up notice, and Supabase-ready
 * authentication dispatch without fake sessions.
 */

(function () {
  "use strict";

  const ROLE_CONTENT = {
    driver: {
      eyebrow: "Driver Portal",
      title: "Driver Login",
      subtitle: "Sign in with your driver account email and password.",
      emailPlaceholder: "driver@example.com",
      submitLabel: "Login as Driver"
    },
    operator: {
      eyebrow: "Parking Operator Portal",
      title: "Parking Operator Login",
      subtitle: "Sign in with your registered parking operator credentials.",
      emailPlaceholder: "operator@smartparknagpur.in",
      submitLabel: "Login as Parking Operator"
    }
  };

  let activeRole = "driver";

  const roleTabs = document.querySelectorAll(".role-tab[data-role]");
  const rolePreviewItems = document.querySelectorAll(".role-preview-item[data-role-preview]");
  const roleInput = document.getElementById("login-role");

  const roleEyebrow = document.getElementById("role-eyebrow");
  const loginTitle = document.getElementById("login-title");
  const loginSubtitle = document.getElementById("login-subtitle");
  const loginEmail = document.getElementById("login-email");
  const loginPassword = document.getElementById("login-password");
  const togglePasswordBtn = document.getElementById("toggle-password");
  const loginSubmitBtn = document.getElementById("login-submit-btn");

  const loginForm = document.getElementById("login-form");
  const authStatus = document.getElementById("auth-status");
  const signupLink = document.getElementById("signup-link");

  function showStatus(message, type) {
    if (!authStatus) return;
    authStatus.textContent = message;
    authStatus.classList.remove("hidden", "info", "error");
    authStatus.classList.add(type);
  }

  function clearStatus() {
    if (!authStatus) return;
    authStatus.textContent = "";
    authStatus.classList.add("hidden");
    authStatus.classList.remove("info", "error");
  }

  function setRole(role) {
    if (!ROLE_CONTENT[role]) return;
    activeRole = role;
    const copy = ROLE_CONTENT[role];

    if (roleInput) roleInput.value = role;
    if (roleEyebrow) roleEyebrow.textContent = copy.eyebrow;
    if (loginTitle) loginTitle.textContent = copy.title;
    if (loginSubtitle) loginSubtitle.textContent = copy.subtitle;
    if (loginEmail) loginEmail.placeholder = copy.emailPlaceholder;
    if (loginSubmitBtn) loginSubmitBtn.textContent = copy.submitLabel;

    roleTabs.forEach((tab) => {
      const isSelected = tab.getAttribute("data-role") === role;
      tab.classList.toggle("active", isSelected);
      tab.setAttribute("aria-selected", String(isSelected));
    });

    rolePreviewItems.forEach((item) => {
      const isMatch = item.getAttribute("data-role-preview") === role;
      item.classList.toggle("highlighted", isMatch);
    });

    if (signupLink) {
      signupLink.href = "signup.html?role=" + encodeURIComponent(role);
    }

    clearStatus();
  }

  // Role Tab Listeners
  roleTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const selectedRole = tab.getAttribute("data-role");
      setRole(selectedRole);
    });
  });

  // Allow clicking the left preview cards to switch roles too
  rolePreviewItems.forEach((item) => {
    item.style.cursor = "pointer";
    item.addEventListener("click", () => {
      const selectedRole = item.getAttribute("data-role-preview");
      setRole(selectedRole);
    });
  });

  // Support ?role=operator or ?role=driver query param for direct deep links
  const urlParams = new URLSearchParams(window.location.search);
  const initialRole = (urlParams.get("role") || "").trim().toLowerCase();
  if (initialRole === "operator" || initialRole === "driver") {
    setRole(initialRole);
  } else {
    setRole("driver");
  }

  // Password Visibility Toggle
  if (togglePasswordBtn && loginPassword) {
    togglePasswordBtn.addEventListener("click", () => {
      const isHidden = loginPassword.type === "password";
      loginPassword.type = isHidden ? "text" : "password";
      togglePasswordBtn.textContent = isHidden ? "Hide" : "Show";
      togglePasswordBtn.setAttribute("aria-pressed", String(isHidden));
      togglePasswordBtn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
    });
  }

  // Form Submission -> Prepared for Supabase Authentication
  if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearStatus();

      const email = loginEmail ? loginEmail.value.trim() : "";
      const password = loginPassword ? loginPassword.value : "";

      if (!email || !email.includes("@")) {
        showStatus("Please enter a valid email address.", "error");
        if (loginEmail) loginEmail.focus();
        return;
      }

      if (!password || password.length < 6) {
        showStatus("Please enter a password of at least 6 characters.", "error");
        if (loginPassword) loginPassword.focus();
        return;
      }

      if (loginSubmitBtn) {
        loginSubmitBtn.disabled = true;
        loginSubmitBtn.textContent = "Checking Supabase Auth...";
      }

      try {
        const result = await window.SmartParkAuth.signInWithEmail({
          email,
          password,
          role: activeRole
        });

        if (!result.ok) {
          const statusType = result.reason === "NOT_CONFIGURED" ? "info" : "error";
          showStatus(result.message, statusType);
        } else if (result.redirectTo) {
          window.location.href = result.redirectTo;
        }
      } catch (err) {
        showStatus("Unable to process login request. Please check your configuration.", "error");
      } finally {
        if (loginSubmitBtn) {
          loginSubmitBtn.disabled = false;
          loginSubmitBtn.textContent = ROLE_CONTENT[activeRole].submitLabel;
        }
      }
    });
  }
})();
