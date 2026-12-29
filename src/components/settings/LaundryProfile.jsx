import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { OptionGroup, Panel, ToggleRow } from "@/components/session/ui";

// Account choices carried over from the previous Settings page. Other screens (calendar, household,
// funds, dorm tools, supply emails, the earlier step-by-step screen) still read them.
const PROFILES = [
  { value: "private", label: "Just my home" },
  { value: "dorm", label: "Dorm or shared laundry room" },
  { value: "family", label: "Family household" },
];

export default function LaundryProfile() {
  const [values, setValues] = useState(null); // null until the account has been read
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    base44.auth
      .me()
      .then((u) =>
        setValues({
          laundry_profile: u?.laundry_profile || (u?.laundry_environment === "shared" ? "dorm" : "private"),
          two_person_household: u?.two_person_household === true,
          uses_laundromat: u?.uses_laundromat === true,
          roommate_count: u?.roommate_count || 0,
          dorm_utilities_enabled: u?.dorm_utilities_enabled === true,
          enable_supply_alerts: u?.enable_supply_alerts !== false,
          voice_commands_enabled: u?.voice_commands_enabled === true,
        })
      )
      .catch(() => setFailed(true));
  }, []);

  const save = async (patch) => {
    const before = values;
    setValues({ ...before, ...patch });
    setFailed(false);
    try {
      await base44.auth.updateMe(patch);
    } catch {
      setValues(before);
      setFailed(true);
    }
  };

  const toggle = (key, id, label, hint) => (
    <ToggleRow id={id} label={label} hint={hint} checked={values[key]} onChange={(v) => save({ [key]: v })} />
  );

  return (
    <Panel aria-labelledby="profile-heading" className="space-y-4">
      <h2 id="profile-heading" className="text-xl font-semibold">
        Your laundry setup
      </h2>
      {values && (
        <>
          <OptionGroup
            legend="Where do you do laundry?"
            name="laundry-profile"
            value={values.laundry_profile}
            onChange={(v) => save({ laundry_profile: v })}
            options={PROFILES}
          />
          {values.laundry_profile === "private" && (
            <>
              {toggle("two_person_household", "two-person", "Two-person household")}
              {toggle("uses_laundromat", "laundromat", "I use a laundromat", "Adds Laundry funds under More tools.")}
            </>
          )}
          {values.laundry_profile === "dorm" ? (
            <label className="block text-base">
              Number of roommates
              <select
                className="mt-2 block min-h-[48px] w-full rounded-2xl border-2 border-border bg-background px-3"
                value={values.roommate_count}
                onChange={(e) => save({ roommate_count: Number(e.target.value) })}
              >
                {["None", "1", "2", "3", "4 or more"].map((label, count) => (
                  <option key={label} value={count}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            toggle("dorm_utilities_enabled", "dorm-tools", "I use a shared laundry room", "Adds Dorm tools under More tools.")
          )}
          {toggle("enable_supply_alerts", "supply-emails", "Low supply emails", "An email when a supply is running low.")}
          {toggle(
            "voice_commands_enabled",
            "voice-commands",
            "Voice commands",
            "Hands-free control on the step-by-step screen opened from Load history."
          )}
        </>
      )}
      {failed && (
        <p role="alert" className="text-base">
          Couldn't reach your account. Check your connection and try again.
        </p>
      )}
    </Panel>
  );
}
