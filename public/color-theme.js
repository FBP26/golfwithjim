(() => {
  const key = "tee-times-color-theme";
  const root = document.documentElement;
  let saved = null;
  try { saved = localStorage.getItem(key); if (localStorage.getItem("golfEntryKey")) root.dataset.owner = ""; } catch {}
  // Until someone uses the switch, the stats pages follow the device's setting and the tee-time pages are light.
  root.dataset.theme = saved || (location.pathname.includes("/stats/") && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.addEventListener("DOMContentLoaded", () => {
    [...document.querySelectorAll(".toggle-row")]
      .find(row => /Hot Deals only/i.test(row.textContent))
      ?.remove();
    const toggle = document.getElementById("theme-toggle");
    if (!toggle) return;
    toggle.checked = document.documentElement.dataset.theme === "dark";
    toggle.addEventListener("change", () => {
      document.documentElement.dataset.theme = toggle.checked ? "dark" : "light";
      try { localStorage.setItem(key, document.documentElement.dataset.theme); } catch {}
    });
    window.addEventListener("storage", event => {
      if (event.key !== key) return;
      document.documentElement.dataset.theme = event.newValue === "dark" ? "dark" : "light";
      toggle.checked = document.documentElement.dataset.theme === "dark";
    });
  });
})();