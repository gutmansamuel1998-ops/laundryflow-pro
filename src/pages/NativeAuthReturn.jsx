import { useEffect, useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import {
  buildAppLink,
  isValidState,
  isValidToken,
  isValidVerifier,
  tokenFromNavigationUrl,
  TOKEN_KEYS,
} from "@/lib/nativeAuth";

// Opened in the phone's browser after sign-in, only as part of signing in to the native app
// (see src/lib/nativeAuth.js). Base44 has just returned here with the person's token in the address.
// This page stores that token with the app's one-time hand-off (backend function `nativeAuthHandoff`)
// and opens com.laundryfun.pro://auth carrying only the random code the function returned — never the
// token, because another app on the phone can claim that link.
//
// Safety rules:
// - The token is read from the address the browser was first sent to (the navigation entry), because
//   the app strips it from the visible address at startup. It is never read from storage, so nothing
//   else on this site can feed this page a token.
// - It never shows or logs the token, and only runs when the link carries the one-time state and
//   verifier the app created. Opened any other way, it does nothing.
// - After the hand-over, the copy the browser's storage kept is removed.
// - `?out=1` is the landing page after signing out in the browser; it just says so.
function firstNavigationUrl() {
  try {
    const entry = performance.getEntriesByType("navigation")[0];
    return entry && entry.name ? entry.name : null;
  } catch {
    return null;
  }
}

function forgetStoredToken() {
  try {
    for (const key of TOKEN_KEYS) localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export default function NativeAuthReturn() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const state = params.get("s");
  const verifier = params.get("v");
  const signedOut = params.get("out") === "1";
  const [link, setLink] = useState(null);
  const [failed, setFailed] = useState(false);
  const valid = isValidState(state) && isValidVerifier(verifier) && !signedOut;

  useEffect(() => {
    if (!valid) return undefined;
    let cancelled = false;
    (async () => {
      const token = tokenFromNavigationUrl(firstNavigationUrl());
      if (!isValidToken(token)) {
        forgetStoredToken();
        if (!cancelled) setFailed(true);
        return;
      }
      try {
        // The hand-off is made as the person who just signed in, so only their own session is stored.
        base44.auth.setToken(token);
        const response = await base44.functions.invoke("nativeAuthHandoff", {
          action: "create",
          state,
          verifier,
          token,
        });
        const code = response && response.data && response.data.code;
        const built = buildAppLink({ code, state });
        if (!built) {
          if (!cancelled) setFailed(true);
          return;
        }
        if (!cancelled) setLink(built);
        window.location.href = built;
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        forgetStoredToken();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [valid, state, verifier]);

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
      <div className="max-w-sm w-full text-center space-y-4">
        <h1 className="text-xl font-semibold text-slate-900">LaundryFlow Pro</h1>
        {signedOut && <p className="text-slate-600">You're signed out. You can close this window and return to the app.</p>}
        {!valid && !signedOut && (
          <p className="text-slate-600">
            This page is used to finish signing in to the LaundryFlow Pro app. Open the app and tap Sign in to start.
          </p>
        )}
        {valid && !link && !failed && <p className="text-slate-600">Finishing sign-in…</p>}
        {valid && failed && (
          <p role="alert" className="text-slate-600">
            We couldn't finish signing in. Close this window, open the app, and tap Sign in again.
          </p>
        )}
        {valid && link && (
          <>
            <p className="text-slate-600">You're signed in. Returning to the app…</p>
            <a href={link} className="inline-block rounded-lg bg-slate-900 text-white px-5 py-3 font-medium">
              Open LaundryFlow Pro
            </a>
          </>
        )}
      </div>
    </main>
  );
}