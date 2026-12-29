import React, { useState } from "react";
import { format } from "date-fns";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle2, Circle, Trash2, Plus, Bell, BellOff, Truck, PackageCheck, CalendarOff, CalendarCheck, Layers } from "lucide-react";
import { ToggleRow } from "@/components/session/ui";
import LoadCountField from "@/components/laundry/LoadCountField";
import { countLabel, parseLoadCount } from "@/lib/loadPlan";
import {
  DEFAULT_REMINDER_TIME,
  LEAD_OPTIONS,
  describeLead,
  isSkipped,
  reminderTimeOf,
  skipOccurrence,
  unskipOccurrence,
} from "@/lib/calendarReminders";

// A pickup on day D counts as collected when the record says so for that same date, so a recurring
// pickup is cleared one week at a time (see pickupStatus in src/lib/calendarSchedule.js).
const isPickupCollected = (s) => s.pickup === true && s.pickup_collected_on === s.date;

// The pickup time can be set or changed on a day that already exists, so the Home card can always
// show a time instead of "Time not set". It saves when the field is left or Enter is pressed, and
// never saves the same value twice.
function PickupWindowField({ recordId, value = "", onSave }) {
  const [draft, setDraft] = useState(value || "");
  const fieldId = `pickup-window-${recordId}`;

  React.useEffect(() => {
    setDraft(value || "");
  }, [value]);

  const commit = () => {
    const next = draft.trim();
    if (next === (value || "")) return;
    onSave(next);
  };

  return (
    <div className="mt-1 max-w-[16rem]">
      <label htmlFor={fieldId} className="text-xs text-muted-foreground mb-1 block">
        Pickup time (optional)
      </label>
      <Input
        id={fieldId}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        placeholder="e.g. 8–10 AM"
        className="h-11 text-sm"
      />
    </div>
  );
}

// The lead time and the day's own time, on a day that already exists. Both save straight away: there
// is no separate "save" step for an existing session, so the calendar and Home always agree.
function LeadControls({ schedule, dateKey, onUpdate }) {
  const lead = schedule.reminder_lead || "none";
  const time = reminderTimeOf(schedule);
  const fieldId = `lead-${schedule.id}`;
  const timeId = `lead-time-${schedule.id}`;

  return (
    <div className="mt-1 space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={fieldId} className="text-xs text-muted-foreground">
          Remind me
        </label>
        <select
          id={fieldId}
          value={lead}
          onChange={(e) => onUpdate(schedule.id, { reminder_lead: e.target.value })}
          className="min-h-[44px] rounded-lg border border-border bg-background px-2 text-xs"
        >
          {LEAD_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {lead === "hour_before" && (
          <>
            <label htmlFor={timeId} className="text-xs text-muted-foreground">
              at
            </label>
            <input
              id={timeId}
              type="time"
              value={time}
              onChange={(e) => onUpdate(schedule.id, { reminder_time: e.target.value || DEFAULT_REMINDER_TIME })}
              className="min-h-[44px] rounded-lg border border-border bg-background px-2 text-xs"
            />
          </>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">{describeLead(schedule)}</p>
      {/* Skipping one week records that date instead of deleting the day, so every other week of a
          repeating schedule still happens. Only a repeating day can be skipped this way. */}
      {schedule.recurring && schedule.recurring !== "none" && (
        <button
          type="button"
          onClick={() =>
            onUpdate(schedule.id, {
              skipped_dates: isSkipped(schedule, dateKey)
                ? unskipOccurrence(schedule, dateKey)
                : skipOccurrence(schedule, dateKey),
            })
          }
          aria-pressed={isSkipped(schedule, dateKey)}
          className="flex min-h-[44px] items-center gap-1 text-xs underline underline-offset-2 text-muted-foreground hover:text-foreground"
        >
          {isSkipped(schedule, dateKey) ? (
            <>
              <CalendarCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Skipped this week (undo)
            </>
          ) : (
            <>
              <CalendarOff className="w-3.5 h-3.5" aria-hidden="true" />
              Skip just this week
            </>
          )}
        </button>
      )}
    </div>
  );
}

// The load count for a day that already exists. It reads as one quiet line ("2 loads planned") and
// only opens the stepper when tapped, so a day nobody has counted stays uncluttered. A generated
// occurrence writes back to the record it came from (_baseId), like the reminder and pickup controls.
function ExistingLoadCount({ schedule, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const targetId = schedule._baseId || schedule.id;
  const count = parseLoadCount(schedule.load_count);
  // Clearing writes null (an empty number field), so the day reads as "not decided" again rather
  // than as zero loads.
  const save = (next) => onUpdate(targetId, { load_count: next === null ? null : next });

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="mt-1 flex min-h-[44px] items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <Layers className="w-3.5 h-3.5" aria-hidden="true" />
        {count === null ? "Plan how many loads" : `${countLabel(count)} planned (change)`}
      </button>
    );
  }

  return (
    <div className="mt-2">
      <LoadCountField
        id={`loads-${targetId}`}
        label="How many loads?"
        value={count}
        onChange={save}
        hint="Blank means you haven't decided — that's a fine answer."
      />
      <button
        type="button"
        onClick={() => setEditing(false)}
        className="mt-1 flex min-h-[44px] items-center text-xs underline underline-offset-2 text-muted-foreground hover:text-foreground"
      >
        Done
      </button>
    </div>
  );
}

const LOAD_OPTIONS = [
  { value: "everyday_clothes", label: "Everyday Clothes" },
  { value: "towels", label: "Towels" },
  { value: "bedding", label: "Bedding" },
  { value: "delicates", label: "Delicates" },
  { value: "mixed", label: "Mixed" },
];

const LOAD_COLORS = {
  everyday_clothes: "bg-blue-100 text-blue-700",
  towels: "bg-teal-100 text-teal-700",
  bedding: "bg-purple-100 text-purple-700",
  delicates: "bg-pink-100 text-pink-700",
  mixed: "bg-amber-100 text-amber-700",
};

export default function DayScheduleDrawer({ day, schedules, open, onClose, onAdd, onUpdate, onDelete, isFamily = false, householdMembers = [], householdCategoryOptions = [] }) {
  const [label, setLabel] = useState("");
  const [recurring, setRecurring] = useState("none");
  const [loadTypes, setLoadTypes] = useState([]);
  // Optional: how many loads this day plans. Left blank unless the person answers, and never needed
  // to save a day (see src/lib/loadPlan.js).
  const [loadCount, setLoadCount] = useState(null);
  const [reminder, setReminder] = useState(true);
  const [adding, setAdding] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [householdCategory, setHouseholdCategory] = useState("");
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [pickup, setPickup] = useState(false);
  const [pickupWindow, setPickupWindow] = useState("");
  const [lead, setLead] = useState("none");
  const [reminderTime, setReminderTime] = useState(DEFAULT_REMINDER_TIME);

  const toggleLoad = (val) =>
    setLoadTypes((prev) => prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]);

  const toggleMember = (name) =>
    setSelectedMembers((prev) => prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]);

  const handleAdd = () => {
    if (loadTypes.length === 0) { setSaveError("Please select at least one load type."); return; }
    setSaveError("");
    onAdd({
      date: format(day, "yyyy-MM-dd"), label, recurring, load_types: loadTypes, reminder_enabled: reminder, completed: false,
      // The lead time and the day's own time are saved with the day, so the reminder is rebuilt from
      // the record on any device instead of living only in this browser.
      reminder_lead: lead,
      reminder_time: reminderTime,
      // Only saved when answered: an unanswered "how many loads?" leaves the day exactly as before.
      ...(loadCount ? { load_count: loadCount } : {}),
      ...(householdCategory ? { household_category: householdCategory } : {}),
      ...(selectedMembers.length > 0 ? { household_members: selectedMembers } : {}),
      ...(pickup ? { pickup: true, ...(pickupWindow.trim() ? { pickup_window: pickupWindow.trim() } : {}) } : {}),
    });
    setLabel(""); setRecurring("none"); setLoadTypes([]); setReminder(true); setAdding(false);
    setHouseholdCategory(""); setSelectedMembers([]); setPickup(false); setPickupWindow("");
    setLead("none"); setReminderTime(DEFAULT_REMINDER_TIME); setLoadCount(null);
  };

  if (!day) return null;

  return (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent side="bottom" className="rounded-t-2xl max-h-[85vh] overflow-y-auto">
        <SheetHeader className="mb-4">
          <SheetTitle>{format(day, "EEEE, MMMM d")}</SheetTitle>
        </SheetHeader>

        {/* Existing sessions */}
        <div className="space-y-3 mb-4">
          {schedules.map((s) => (
            <div key={s.id} className="flex items-start gap-3 p-3 rounded-xl bg-secondary/60">
              <button
                onClick={() => onUpdate(s.id, { completed: !s.completed })}
                aria-label={s.completed ? "Mark as incomplete" : "Mark as complete"}
                aria-pressed={s.completed}
                className="mt-0.5"
              >
                {s.completed
                  ? <CheckCircle2 className="w-5 h-5 text-green-500" aria-hidden="true" />
                  : <Circle className="w-5 h-5 text-muted-foreground" aria-hidden="true" />}
              </button>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-medium ${s.completed ? "line-through text-muted-foreground" : ""}`}>
                  {s.label || "Laundry Day"}
                </p>
                {/* Lead-time reminders and skipping one week belong to the day itself. A generated
                    occurrence writes to the record it came from (_baseId), never to a temporary id. */}
                {s.reminder_enabled && (
                  <LeadControls
                    schedule={{ ...s, id: s._baseId || s.id }}
                    dateKey={s.date}
                    onUpdate={onUpdate}
                  />
                )}
                <div className="flex flex-wrap gap-1 mt-1">
                  {(s.load_types || []).map((lt) => (
                    <Badge key={lt} className={`text-[11px] px-1.5 py-0 ${LOAD_COLORS[lt]}`}>
                      {LOAD_OPTIONS.find((o) => o.value === lt)?.label || lt}
                    </Badge>
                  ))}
                  {s.recurring !== "none" && (
                    <Badge variant="outline" className="text-[11px] px-1.5 py-0">↻ {s.recurring}</Badge>
                  )}
                  {/* Only shown once a number has been given — an uncounted day says nothing at all. */}
                  {parseLoadCount(s.load_count) !== null && (
                    <Badge variant="outline" className="text-[11px] px-1.5 py-0 gap-1">
                      <Layers className="w-3 h-3" aria-hidden="true" />
                      {countLabel(s.load_count)}
                    </Badge>
                  )}
                  {s.household_category && (
                    <Badge className="text-[11px] px-1.5 py-0 bg-violet-100 text-violet-700">{s.household_category}</Badge>
                  )}
                  {(s.household_members || []).map((m) => (
                    <Badge key={m} variant="outline" className="text-[11px] px-1.5 py-0">👤 {m}</Badge>
                  ))}
                  {s.pickup && (
                    <Badge className="text-[11px] px-1.5 py-0 gap-1 bg-amber-100 text-amber-900">
                      <Truck className="w-3 h-3" aria-hidden="true" />
                      Pickup{s.pickup_window ? ` · ${s.pickup_window}` : ""}
                      {isPickupCollected(s) ? " · collected" : ""}
                    </Badge>
                  )}
                  {s.reminder_enabled
                    ? <Bell className="w-3 h-3 text-primary ml-1 mt-0.5" />
                    : <BellOff className="w-3 h-3 text-muted-foreground ml-1 mt-0.5" />}
                </div>

                {/* Pickup controls live on the day itself, so a pickup can be added or cleared
                    without deleting the whole session and building it again. */}
                {s.pickup ? (
                  <div className="mt-1">
                    <div className="flex flex-wrap items-center gap-x-4">
                      <button
                        onClick={() => onUpdate(s.id, { pickup_collected_on: isPickupCollected(s) ? "" : s.date })}
                        aria-pressed={isPickupCollected(s)}
                        className="flex min-h-[44px] items-center gap-1 text-xs underline underline-offset-2 text-muted-foreground hover:text-foreground"
                      >
                        <PackageCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        {isPickupCollected(s) ? "Collected (undo)" : "Mark picked up"}
                      </button>
                      <button
                        onClick={() => onUpdate(s.id, { pickup: false, pickup_collected_on: "" })}
                        className="flex min-h-[44px] items-center text-xs text-muted-foreground hover:text-foreground"
                      >
                        Remove pickup
                      </button>
                    </div>
                    <PickupWindowField
                      recordId={s.id}
                      value={s.pickup_window}
                      onSave={(next) => onUpdate(s.id, { pickup_window: next })}
                    />
                  </div>
                ) : (
                  <button
                    onClick={() => onUpdate(s.id, { pickup: true })}
                    className="mt-1 flex min-h-[44px] items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                    Add laundry pickup
                  </button>
                )}

                {/* Optional load count for this day. Blank is stored as blank, never as zero. */}
                <ExistingLoadCount schedule={s} onUpdate={onUpdate} />
              </div>
              <button
                onClick={() => onDelete(s.id)}
                aria-label={`Delete ${s.label || "Laundry Day"} session`}
                className="text-muted-foreground hover:text-destructive transition-colors"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ))}
          {schedules.length === 0 && !adding && (
            <p className="text-sm text-muted-foreground text-center py-4">No sessions scheduled for this day.</p>
          )}
        </div>

        {/* Add form */}
        {adding ? (
          <div className="space-y-3 border-t border-border/50 pt-4">
            <div>
              <label htmlFor="session-label" className="text-xs text-muted-foreground mb-1 block">Session label (optional)</label>
              <Input
                id="session-label"
                placeholder="e.g. Bedding day"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="rounded-xl"
              />
            </div>
            <fieldset aria-describedby={saveError ? "drawer-save-error" : undefined}>
              <legend className="text-xs text-muted-foreground mb-1.5">
                Load types <span aria-hidden="true" className="text-destructive">*</span>
              </legend>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select load types">
                {LOAD_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    onClick={() => toggleLoad(o.value)}
                    aria-pressed={loadTypes.includes(o.value)}
                    aria-label={o.label}
                    className={`px-3 py-1 rounded-lg text-xs transition-colors ${loadTypes.includes(o.value) ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-secondary/70"}`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </fieldset>
            {/* Optional. Saying how many loads is a planning aid, never a condition for saving the
                day, and the session itself can be started with no number at all. */}
            <LoadCountField
              id="session-load-count"
              label="How many loads? (optional)"
              value={loadCount}
              onChange={setLoadCount}
              hint="Leave it blank if you'd rather decide on the day."
            />
            <div className="flex gap-2">
              <div className="flex-1">
                <label htmlFor="session-recurring" className="sr-only">Repeat schedule</label>
                <Select value={recurring} onValueChange={setRecurring}>
                  <SelectTrigger id="session-recurring" className="rounded-xl">
                    <SelectValue placeholder="Repeat" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No repeat</SelectItem>
                    <SelectItem value="weekly">Weekly</SelectItem>
                    <SelectItem value="biweekly">Every 2 weeks</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="rounded-xl"
                onClick={() => setReminder((r) => !r)}
                aria-label={reminder ? "Disable reminder" : "Enable reminder"}
                aria-pressed={reminder}
              >
                {reminder ? <Bell className="w-4 h-4 text-primary" aria-hidden="true" /> : <BellOff className="w-4 h-4" aria-hidden="true" />}
              </Button>
            </div>

            {/* Lead time: when the reminder arrives. It is stored on the day, so it survives a
                refresh and applies on every device. */}
            {reminder && <div>
              <label htmlFor="session-lead" className="text-xs text-muted-foreground mb-1 block">
                Remind me
              </label>
              <Select value={lead} onValueChange={setLead}>
                <SelectTrigger id="session-lead" className="rounded-xl">
                  <SelectValue placeholder="Reminder" />
                </SelectTrigger>
                <SelectContent>
                  {LEAD_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {LEAD_OPTIONS.find((o) => o.value === lead)?.hint}
              </p>
            </div>}
            {reminder && lead === "hour_before" && (
              <div>
                <label htmlFor="session-time" className="text-xs text-muted-foreground mb-1 block">
                  What time is this laundry day?
                </label>
                <Input
                  id="session-time"
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value || DEFAULT_REMINDER_TIME)}
                  className="rounded-xl"
                />
              </div>
            )}

            <ToggleRow
              id="session-pickup"
              label="Laundry pickup this day"
              hint="Reminds you the day before and on the day"
              checked={pickup}
              onChange={setPickup}
            />
            {pickup && (
              <div>
                <label htmlFor="pickup-window" className="text-xs text-muted-foreground mb-1 block">
                  Pickup window (optional)
                </label>
                <Input
                  id="pickup-window"
                  placeholder="e.g. 8–10 AM"
                  value={pickupWindow}
                  onChange={(e) => setPickupWindow(e.target.value)}
                  className="rounded-xl"
                />
              </div>
            )}
            {isFamily && householdCategoryOptions.length > 0 && (
              <div>
                <label htmlFor="household-category" className="text-xs text-muted-foreground mb-1 block">Household category (optional)</label>
                <Select value={householdCategory} onValueChange={setHouseholdCategory}>
                  <SelectTrigger id="household-category" className="rounded-xl">
                    <SelectValue placeholder="Select a category" />
                  </SelectTrigger>
                  <SelectContent>
                    {householdCategoryOptions.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {isFamily && householdMembers.length > 0 && (
              <div>
                <p id="drawer-members-label" className="text-xs text-muted-foreground mb-1.5">Whose laundry? (optional)</p>
                <div role="group" aria-labelledby="drawer-members-label" className="flex flex-wrap gap-1.5">
                  {householdMembers.map((name) => (
                    <button
                      key={name}
                      onClick={() => toggleMember(name)}
                      aria-pressed={selectedMembers.includes(name)}
                      className={`px-3 py-1 rounded-lg text-xs transition-colors ${selectedMembers.includes(name) ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-secondary/70"}`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {saveError && (
              <p id="drawer-save-error" role="alert" className="text-xs text-destructive flex items-center gap-1">
                <span aria-hidden="true">⚠</span> {saveError}
              </p>
            )}
            <div className="flex gap-2">
              <Button className="flex-1 rounded-xl" onClick={handleAdd}>Save</Button>
              <Button variant="outline" className="flex-1 rounded-xl" onClick={() => { setAdding(false); setSaveError(""); setPickup(false); setPickupWindow(""); }}>Cancel</Button>
            </div>
          </div>
        ) : (
          <Button className="w-full rounded-xl gap-2" variant="outline" onClick={() => setAdding(true)}>
            <Plus className="w-4 h-4" /> Add Session
          </Button>
        )}
      </SheetContent>
    </Sheet>
  );
}