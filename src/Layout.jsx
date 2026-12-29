import React, { Suspense, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Link, useLocation, useNavigate } from "react-router-dom";
import FeedbackModal from "@/components/FeedbackModal";
import SessionReminderEngine from "@/components/notifications/SessionReminderEngine";
import NativeNotificationSync from "@/components/notifications/NativeNotificationSync";
import IroningReminderEngine from "@/components/notifications/IroningReminderEngine";
import RouteTransition from "@/components/RouteTransition";
import PageLoading from "@/components/PageLoading";
import { createPageUrl } from "@/utils";
import { useSavedTimeZone } from "@/hooks/useSavedTimeZone";
import { applyPrefsToDocument, hasSavedPrefs, seedPrefsFromUser } from "@/lib/sessionPrefs";
import { initColorScheme } from "@/lib/theme";
import { lastActiveTab, lastTabPath, rememberActiveTab, rememberTabPath } from "@/lib/tabStacks";
import { Home, Play, Settings } from "lucide-react";

// V1 navigation: three destinations only. The previous seven-item menu is preserved in
// src/legacy/LayoutLegacy.jsx, and every earlier page still works at its own URL.
const navItems = [
  { page: "Home", label: "Home", icon: Home, root: "/" },
  { page: "Session", label: "Laundry Session", icon: Play, root: "/Session" },
  { page: "SettingsCare", label: "Settings & Care", icon: Settings, root: "/SettingsCare" },
];

// Which tab a path belongs to. Pages reached from a tab (for example a link inside Settings & Care)
// belong to the tab they were opened from.
function tabForPath(pathname) {
  if (pathname === "/" || pathname === "/Home") return "Home";
  if (pathname.startsWith("/Session")) return "Session";
  if (pathname.startsWith("/SettingsCare")) return "SettingsCare";
  return null;
}

export default function Layout({ children, currentPageName }) {
  const location = useLocation();
  const navigate = useNavigate();
  useSavedTimeZone();
  const navRef = useRef(null);
  // P8.9: on an extremely short screen at very large text (e.g. 320x500 at 200%) a pinned bar plus the feedback button
  // would cover most of the screen. Then the bar stops being pinned and sits at the end of the page instead. All three
  // destinations keep their full labels and nothing is hidden; it is just reached by scrolling to the bottom.
  const [compact, setCompact] = useState(false);

  // Keep keyboard focus out from behind the fixed bottom navigation (WCAG 2.2 SC 2.4.11).
  // The nav's real height changes with text size, so measure it and publish it as a CSS
  // variable; index.css uses it as the document's scroll-padding-bottom.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return undefined;
    const root = document.documentElement;
    const publish = () => {
      const height = Math.ceil(nav.getBoundingClientRect().height);
      const rem = parseFloat(window.getComputedStyle(root).fontSize) || 16;
      // P8.11: "tight" = the screen is fewer than 14 text-widths wide (e.g. 320 px at 150%/200% text, 390 px at 200%).
      // index.css then caps the sideways padding of containers, cards and buttons at a few pixels, so the text column keeps
      // its width instead of being squeezed to a few letters per line. Text size is never reduced.
      root.toggleAttribute("data-tight", window.innerWidth / rem < 14);
      // 4.75rem = the feedback button and its gap, which float above the bar. If bar + button would take more than
      // half of the visible height, the bar is not pinned.
      const tooTall = height + 4.75 * rem > 0.5 * window.innerHeight;
      setCompact(tooTall);
      const navH = tooTall ? "0px" : `${height}px`;
      if (root.style.getPropertyValue("--bottom-nav-h") !== navH) root.style.setProperty("--bottom-nav-h", navH);
    };
    publish();
    window.addEventListener("resize", publish);
    // The text-size setting changes the root font size directly; re-measure when it does (publish only writes when a value
    // actually changed, so this cannot loop).
    const rootObserver = typeof MutationObserver === "undefined" ? null : new MutationObserver(publish);
    if (rootObserver) rootObserver.observe(root, { attributes: true, attributeFilter: ["style"] });
    const cleanup = () => {
      if (rootObserver) rootObserver.disconnect();
      window.removeEventListener("resize", publish);
      root.style.removeProperty("--bottom-nav-h");
      root.removeAttribute("data-tight");
    };
    if (typeof ResizeObserver === "undefined") return cleanup;
    const observer = new ResizeObserver(publish);
    observer.observe(nav);
    return () => {
      observer.disconnect();
      cleanup();
    };
  }, []);

  useEffect(() => {
    // Accessibility preferences apply instantly from this device. On a brand-new device,
    // adopt the values already saved on the account (text size, contrast, font, motion).
    applyPrefsToDocument();
    if (!hasSavedPrefs()) {
      base44.auth.me().then(seedPrefsFromUser).catch(() => {});
    }
  }, []);

  // Dark mode follows the device and updates live when it changes.
  useEffect(() => initColorScheme(), []);

  // Remember where each tab was left, so re-opening it continues from there.
  useEffect(() => {
    const tab = tabForPath(location.pathname);
    if (tab) {
      rememberTabPath(tab, location.pathname);
      rememberActiveTab(tab);
    } else {
      const last = lastActiveTab();
      if (last) rememberTabPath(last, location.pathname);
    }
  }, [location.pathname]);

  const handleTabSelect = (event, item) => {
    // Modified clicks and middle clicks keep the browser's own behaviour.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const saved = lastTabPath(item.page);
    // Continue where the tab was left, or go to its first screen when it was already showing.
    const target = saved && saved !== location.pathname ? saved : item.root;
    if (target === location.pathname) return;
    event.preventDefault();
    navigate(target);
  };

  return (
    <div
      className={`min-h-screen bg-background${compact ? " pb-[4.75rem]" : ""}`}
      // The last control on a page must end above both the pinned bar and the floating feedback button.
      style={compact ? undefined : { paddingBottom: "max(0px, calc(var(--bottom-nav-h, 5rem) + 4.75rem - 8rem))" }}
    >
      {/* Skip navigation link — WCAG 2.4.1 */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[200] focus:bg-primary focus:text-primary-foreground focus:px-4 focus:py-2 focus:rounded-lg focus:text-sm focus:font-medium"
      >
        Skip to main content
      </a>
      <SessionReminderEngine currentPageName={currentPageName} />
      {/* Ironing reminders follow the same settings and holds as the session reminders. */}
      <IroningReminderEngine currentPageName={currentPageName} />
      <NativeNotificationSync />
      <main id="main-content" className="safe-area-pt">
        <Suspense fallback={<PageLoading />}>
          <RouteTransition>{children}</RouteTransition>
        </Suspense>
      </main>

      <FeedbackModal />
      <nav ref={navRef} aria-label="Main navigation" className={`${compact ? "relative" : "fixed bottom-0 left-0 right-0 z-50"} bg-background border-t-2 border-border safe-area-pb`}>
        <ul className="max-w-lg mx-auto flex flex-wrap items-stretch justify-around px-0.5 py-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentPageName === item.page;
            return (
              <li key={item.page} className="min-w-min flex-1">
                <Link
                  to={createPageUrl(item.page)}
                  onClick={(event) => handleTabSelect(event, item)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex flex-col items-center justify-center gap-1 min-h-[60px] rounded-xl px-0.5 py-2 text-center ${
                    isActive ? "bg-secondary font-bold text-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="w-6 h-6" aria-hidden="true" strokeWidth={isActive ? 2.5 : 1.75} />
                  <span className="min-w-0 break-words text-xs leading-tight">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}