// Dark mode for the native shell: the app follows the device's colour scheme and updates live when
// the person changes it, rather than shipping a separate theme switch.
//
// High contrast keeps its own palette: index.css excludes `.high-contrast` from the dark fallback
// and the tokens in src/index.css decide which values win.
const QUERY = "(prefers-color-scheme: dark)";

export function initColorScheme() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};

  const media = window.matchMedia(QUERY);

  const apply = () => {
    const dark = media.matches === true;
    const root = document.documentElement;
    root.classList.toggle("dark", dark);
    // Lets the WebView paint native controls, scrollbars and form fields to match.
    root.style.colorScheme = dark ? "dark" : "light";
  };

  apply();

  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }

  // Older WebViews only expose the deprecated listener API.
  media.addListener(apply);
  return () => media.removeListener(apply);
}