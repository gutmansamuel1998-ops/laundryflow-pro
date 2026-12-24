import React, { Suspense, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Link, useLocation, useNavigate } from "react-router-dom";
import FeedbackModal from "@/components/FeedbackModal";
import SessionReminderEngine from "@/components/notifications/SessionReminderEngine";
import NativeNotificationSync from "@/components/notifications/NativeNotificationSync";
import IroningReminderEngine from "@/components/notifications/IroningReminderEngine";
import RouteTransition from "@/components/RouteTransition";
import PageLoading from "@/components/PageLoading";
import { createPageUrl } from "@/utils";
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
    <div className="min-h-screen bg-background">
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
      <nav aria-label="Main navigation" className="fixed bottom-0 left-0 right-0 bg-background border-t-2 border-border z-50 safe-area-pb">
        <ul className="max-w-lg mx-auto flex items-stretch justify-around px-2 py-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentPageName === item.page;
            return (
              <li key={item.page} className="flex-1">
                <Link
                  to={createPageUrl(item.page)}
                  onClick={(event) => handleTabSelect(event, item)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex flex-col items-center justify-center gap-1 min-h-[60px] rounded-xl px-2 py-2 text-center ${
                    isActive ? "bg-secondary font-bold text-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="w-6 h-6" aria-hidden="true" strokeWidth={isActive ? 2.5 : 1.75} />
                  <span className="text-xs leading-tight">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}