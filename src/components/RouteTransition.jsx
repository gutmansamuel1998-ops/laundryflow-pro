import React from "react";
import { useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { animationsEnabled, usePrefs } from "@/lib/sessionPrefs";

// A short slide-and-fade between pages.
//
// It wraps page content rather than the whole <Routes>, so the fixed tab bar and the skip link keep
// their own position (a transformed ancestor would re-anchor them). With animations set to reduced
// or off, the children render untouched, exactly as before.
export default function RouteTransition({ children }) {
  const location = useLocation();
  const prefs = usePrefs();

  if (!animationsEnabled(prefs)) return children;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}