import React, { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

const TRIGGER = 56;
const MAX_PULL = 88;

// Pull down from the very top of a page to refresh its data.
//
// Touch only, so desktop and keyboard use are unchanged. The indicator is an overlay that never
// captures taps, and it sits above the content but below the bottom tab bar.
export default function PullToRefresh({ onRefresh, label = "Pull to refresh" }) {
  const [pull, setPull] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const startY = useRef(null);
  const pullRef = useRef(0);
  const busyRef = useRef(false);

  const setPullValue = useCallback((value) => {
    pullRef.current = value;
    setPull(value);
  }, []);

  const refresh = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setRefreshing(true);
    setPullValue(0);
    try {
      await onRefresh?.();
    } finally {
      busyRef.current = false;
      setRefreshing(false);
    }
  }, [onRefresh, setPullValue]);

  useEffect(() => {
    const atTop = () => (window.scrollY || document.documentElement.scrollTop || 0) <= 0;

    const onStart = (event) => {
      if (busyRef.current || event.touches.length !== 1 || !atTop()) return;
      startY.current = event.touches[0].clientY;
      setDragging(true);
    };

    const onMove = (event) => {
      if (startY.current === null) return;
      // The page started scrolling under the finger: hand control back to the browser.
      if (!atTop()) {
        startY.current = null;
        setDragging(false);
        setPullValue(0);
        return;
      }
      const delta = event.touches[0].clientY - startY.current;
      if (delta <= 0) {
        setPullValue(0);
        return;
      }
      if (event.cancelable) event.preventDefault();
      setPullValue(Math.min(delta * 0.5, MAX_PULL));
    };

    const onEnd = () => {
      if (startY.current === null) return;
      startY.current = null;
      setDragging(false);
      if (pullRef.current >= TRIGGER) refresh();
      else setPullValue(0);
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);

    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [refresh, setPullValue]);

  const visible = refreshing || pull > 0;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center safe-area-pt"
      style={{
        transform: `translateY(${refreshing ? 8 : pull}px)`,
        opacity: visible ? 1 : 0,
        transition: dragging ? "opacity 120ms ease" : "transform 160ms ease, opacity 160ms ease",
      }}
    >
      <div className="mt-2 flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm shadow">
        {refreshing ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : null}
        <span role="status" aria-live="polite">
          {refreshing ? "Refreshing…" : pull >= TRIGGER ? "Release to refresh" : label}
        </span>
      </div>
    </div>
  );
}