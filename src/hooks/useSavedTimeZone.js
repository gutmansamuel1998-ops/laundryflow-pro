import { useEffect } from "react";
import { base44 } from "@/api/base44Client";

// Keeps the account's time zone current, so calendar reminder emails arrive in the person's own morning.
export function useSavedTimeZone() {
  useEffect(() => {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!timezone) return;
    base44.auth
      .me()
      .then((user) => (user && user.timezone !== timezone ? base44.auth.updateMe({ timezone }) : null))
      .catch(() => {});
  }, []);
}
