// Remembers where each bottom-nav tab was left, so returning to a tab continues where the person
// was instead of always starting at its first screen. Device-only and per browser session: it never
// touches saved data, and a fresh launch starts clean.
const KEY = "lf_tab_last_path_v1";
const LAST_TAB = "__last";

function readAll() {
  try {
    const raw = sessionStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function rememberTabPath(tab, path) {
  if (!tab || typeof path !== "string" || !path.startsWith("/")) return;
  try {
    const map = readAll();
    map[tab] = path;
    sessionStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // storage unavailable (private mode): navigation still works, it just isn't remembered
  }
}

export function lastTabPath(tab) {
  const map = readAll();
  const path = map[tab];
  return typeof path === "string" && path.startsWith("/") ? path : null;
}

export function rememberActiveTab(tab) {
  rememberTabPath(LAST_TAB, tab ? `/${tab}` : null);
}

export function lastActiveTab() {
  const path = lastTabPath(LAST_TAB);
  return path ? path.slice(1) : null;
}