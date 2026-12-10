// Hosted pages share the owner's palette with signed desktop readers.
(() => {
  if (!location.pathname.startsWith("/dashboard/") && location.pathname !== "/admin") return;
  const manager = globalThis.CodexUsageThemes;
  if (!manager) return;
  const pendingKey = "codex-usage-theme-sync-pending";
  const valid = (theme) => manager.themes.some((entry) => entry.id === theme);
  let applying = false;
  let revision = 0;
  let pending = Promise.resolve();
  let restoring = null;
  let unsavedTheme = null;
  let status = null;
  let translate = (key) => ({
    "theme.syncPending": "Synchronisation du thème…",
    "theme.syncReadError": "Synchronisation du thème indisponible. Le thème de ce navigateur reste actif.",
    "theme.syncSaveError": "Thème conservé dans ce navigateur. Synchronisation en attente.",
  })[key];
  try {
    const saved = localStorage.getItem(pendingKey);
    if (valid(saved)) unsavedTheme = saved;
  } catch { /* Tab-local changes still recover while the page stays open. */ }

  function renderStatus(translator) {
    if (translator) translate = translator;
    const target = document.querySelector("#themeSyncStatus");
    if (!target) return;
    target.hidden = !status;
    target.textContent = status ? translate(status) : "";
  }
  function setStatus(value) {
    status = value;
    renderStatus();
  }
  globalThis.CodexUsageThemeSync = Object.freeze({ renderStatus });

  function save(theme) {
    unsavedTheme = theme;
    const started = revision;
    try { localStorage.setItem(pendingKey, theme); } catch { /* Keep the pending selection in memory. */ }
    setStatus("theme.syncPending");
    pending = pending.then(async () => {
      // Rapid selections need only save the newest palette.
      if (started !== revision) return;
      try {
        const response = await fetch("/api/preferences", {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ theme }), cache: "no-store", signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error("Theme synchronization unavailable");
        if (started !== revision) return;
        unsavedTheme = null;
        try {
          if (localStorage.getItem(pendingKey) === theme) localStorage.removeItem(pendingKey);
        } catch { /* A successful response remains authoritative for this tab. */ }
        setStatus(null);
      } catch {
        if (started === revision) setStatus("theme.syncSaveError");
      }
    });
    return pending;
  }
  document.addEventListener("dashboardthemechange", (event) => {
    if (applying || !valid(event.detail)) return;
    revision++;
    void save(event.detail);
  });

  async function restore() {
    // A previous failed save represents the user's latest explicit choice.
    // Retry that choice before accepting a possibly older server preference.
    if (unsavedTheme) return save(unsavedTheme);
    if (restoring) return restoring;
    const started = revision;
    restoring = (async () => {
      try {
        const response = await fetch("/api/preferences", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
        if (!response.ok) throw new Error("Theme synchronization unavailable");
        const body = await response.json();
        if (started !== revision) return;
        if (valid(body?.theme)) {
          applying = true;
          try { manager.setTheme(body.theme); } finally { applying = false; }
          setStatus(null);
        } else if (body?.theme === null) {
          await save(manager.getTheme()); // Migrate only a confirmed missing preference.
        } else throw new Error("Invalid theme preference");
      } catch {
        if (started === revision) setStatus("theme.syncReadError");
      }
    })().finally(() => { restoring = null; });
    return restoring;
  }
  if (unsavedTheme) {
    applying = true;
    try { manager.setTheme(unsavedTheme); } finally { applying = false; }
  }
  void restore();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void restore(); });
  globalThis.addEventListener("online", () => { void restore(); });
})();
