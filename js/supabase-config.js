/**
 * SmartPark Nagpur — Supabase configuration
 * Add your Project URL and publishable (or legacy anon) key below.
 * Never put a service_role or secret key in this file.
 */

window.SMARTPARK_SUPABASE_CONFIG = {
  url: "https://kfxxpfksutcwsvjmsmgm.supabase.co",
  anonKey: "sb_publishable_vknerEOLzaxQ3zAC3v6M9Q_JDSYfzZP",
  roleRedirects: {
    driver: "driver-dashboard.html",
    operator: "operator-dashboard.html"
  }
};

window.SmartParkAuth = (function () {
  "use strict";

  let client = null;

  function isConfigured() {
    const cfg = window.SMARTPARK_SUPABASE_CONFIG;
    return Boolean(
      cfg &&
      cfg.url && !cfg.url.includes("PASTE_YOUR") &&
      cfg.anonKey && !cfg.anonKey.includes("PASTE_YOUR") &&
      window.supabase &&
      typeof window.supabase.createClient === "function"
    );
  }

  function getClient() {
    if (!isConfigured()) return null;
    if (!client) {
      const cfg = window.SMARTPARK_SUPABASE_CONFIG;
      client = window.supabase.createClient(cfg.url, cfg.anonKey);
    }
    return client;
  }

  async function signInWithEmail({ email, password, role }) {
    const supabaseClient = getClient();

    if (!supabaseClient) {
      return {
        ok: false,
        reason: "NOT_CONFIGURED",
        message: "Supabase is not configured. Add your Project URL and publishable key in js/supabase-config.js."
      };
    }

    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, reason: "AUTH_ERROR", message: error.message };

    const { data: profile, error: profileError } = await supabaseClient
      .from("profiles")
      .select("role, operator_status")
      .eq("id", data.user.id)
      .single();

    if (profileError || !profile) {
      await supabaseClient.auth.signOut();
      return { ok: false, reason: "PROFILE_ERROR", message: "Your account profile could not be loaded. Please contact the project administrator." };
    }

    if (role === "operator" && profile.operator_status === "pending") {
      await supabaseClient.auth.signOut();
      return { ok: false, reason: "PENDING_APPROVAL", message: "Your operator application is awaiting administrator approval. You can sign in after approval." };
    }

    if (profile.role !== role) {
      await supabaseClient.auth.signOut();
      return { ok: false, reason: "ROLE_MISMATCH", message: "This account is not registered as a " + (role === "operator" ? "parking operator" : "driver") + ". Please choose the correct login type." };
    }

    return {
      ok: true,
      data,
      redirectTo: window.SMARTPARK_SUPABASE_CONFIG.roleRedirects[profile.role] || "index.html"
    };
  }

  return { isConfigured, getClient, signInWithEmail };
})();
