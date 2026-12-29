import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { ToggleRow } from "@/components/session/ui";

// The off switch for calendar reminder emails. Saved on the account, because the server sends them.
export default function CalendarEmailToggle() {
  const [on, setOn] = useState(null); // null until the account has been read
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    base44.auth
      .me()
      .then((user) => setOn(user?.enable_laundry_reminders !== false))
      .catch(() => setFailed(true));
  }, []);

  const change = async (next) => {
    setOn(next);
    setFailed(false);
    try {
      await base44.auth.updateMe({ enable_laundry_reminders: next });
    } catch {
      setOn(!next);
      setFailed(true);
    }
  };

  return (
    <div className="space-y-2">
      <ToggleRow
        id="calendar-emails"
        label="Laundry day emails"
        hint="An email for each Laundry Calendar day that has its bell on: that morning, the night before or about an hour before, as chosen on the day."
        checked={on === true}
        disabled={on === null}
        onChange={change}
      />
      {failed && (
        <p role="alert" className="text-base">
          Couldn't reach your account. Check your connection and try again.
        </p>
      )}
    </div>
  );
}
