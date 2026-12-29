import React, { useState, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format, addMonths, subMonths, isSameDay, addDays, isSameMonth, startOfMonth, endOfMonth, isAfter } from "date-fns";
import { expandSchedules } from "@/lib/calendarSchedule";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChevronLeft, ChevronRight, CalendarDays, Bell } from "lucide-react";
import { useNavigate } from "react-router-dom";
import CalendarGrid from "@/components/calendar/CalendarGrid";
import PullToRefresh from "@/components/PullToRefresh";
import FrequencyHeatmap from "@/components/calendar/FrequencyHeatmap";
import DayScheduleDrawer from "@/components/calendar/DayScheduleDrawer";
import { isBefore, startOfDay } from "date-fns";
import { useLaundryProfile } from "@/hooks/useLaundryProfile";
import { DEFAULT_HOUSEHOLD_CATEGORIES } from "@/components/household/HouseholdConstants";

export default function LaundryCalendar() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const { isFamily } = useLaundryProfile();

  const { data: schedules = [] } = useQuery({
    queryKey: ["laundry-schedules"],
    queryFn: () => base44.entities.LaundrySchedule.list("-date", 200),
  });

  const { data: householdMembers = [] } = useQuery({
    queryKey: ["household-members"],
    queryFn: () => base44.entities.HouseholdMember.list("-created_date"),
    enabled: isFamily,
    select: (data) => data.map((m) => m.name),
  });

  const { data: customCategories = [] } = useQuery({
    queryKey: ["household-categories"],
    queryFn: () => base44.entities.HouseholdCategory.list("-created_date"),
    enabled: isFamily,
    select: (data) => data.map((c) => c.name),
  });

  const householdCategoryOptions = isFamily
    ? [...DEFAULT_HOUSEHOLD_CATEGORIES.map((c) => c.name), ...customCategories]
    : [];

  // Expand recurring days for exactly what this screen draws: the visible month and the seven-day
  // reminder strip. Shared with the Home card so both read dates the same way.
  const allSchedules = useMemo(() => {
    const today = startOfDay(new Date());
    const monthStart = startOfMonth(month);
    const monthEnd = endOfMonth(month);
    const reminderEnd = addDays(today, 7);
    return expandSchedules(schedules, {
      from: isBefore(monthStart, today) ? monthStart : today,
      to: isAfter(monthEnd, reminderEnd) ? monthEnd : reminderEnd,
    });
  }, [schedules, month]);

  // Home reads the same days through its own summary query, so any change here also refreshes the
  // attention card. Without this, a pickup time set here could stay invisible on Home for a minute.
  const refreshHome = () => queryClient.invalidateQueries({ queryKey: ["v1-calendar-summary"] });

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.LaundrySchedule.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["laundry-schedules"] });
      refreshHome();
    },
  });

  // The calendar redraws the moment a day is saved or removed; a failed save restores the old list.
  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.LaundrySchedule.update(id, data),
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: ["laundry-schedules"] });
      const previous = queryClient.getQueryData(["laundry-schedules"]);
      queryClient.setQueryData(["laundry-schedules"], (old = []) => old.map(s => (s.id === id ? { ...s, ...data } : s)));
      return { previous };
    },
    onError: (_error, _vars, context) => queryClient.setQueryData(["laundry-schedules"], context?.previous ?? []),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["laundry-schedules"] });
      refreshHome();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.LaundrySchedule.delete(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["laundry-schedules"] });
      const previous = queryClient.getQueryData(["laundry-schedules"]);
      queryClient.setQueryData(["laundry-schedules"], (old = []) => old.filter(s => s.id !== id));
      return { previous };
    },
    onError: (_error, _vars, context) => queryClient.setQueryData(["laundry-schedules"], context?.previous ?? []),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["laundry-schedules"] });
      refreshHome();
    },
  });

  const handleDayClick = (day) => {
    setSelectedDay(day);
    setDrawerOpen(true);
  };

  const daySchedules = selectedDay
    ? allSchedules.filter((s) => !s._virtual && isSameDay(new Date(s.date + "T00:00:00"), selectedDay))
    : [];

  // Upcoming reminders (next 7 days)
  const today = startOfDay(new Date());
  const upcoming = allSchedules
    .filter((s) => s.reminder_enabled && !s.completed)
    .filter((s) => {
      const d = new Date(s.date + "T00:00:00");
      return d >= today && d <= addDays(today, 7);
    })
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .slice(0, 3);

  return (
    <div className="min-h-screen pb-28">
      <PullToRefresh
        onRefresh={() =>
          Promise.all([
            queryClient.invalidateQueries({ queryKey: ["laundry-schedules"] }),
            queryClient.invalidateQueries({ queryKey: ["v1-calendar-summary"] }),
            queryClient.invalidateQueries({ queryKey: ["household-members"] }),
            queryClient.invalidateQueries({ queryKey: ["household-categories"] }),
          ])
        }
      />
      <div className="max-w-lg mx-auto px-5 pt-8">

        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Go back" className="rounded-xl">
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </Button>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Laundry Calendar</h1>
            <p className="text-sm text-muted-foreground">Schedule and track your laundry days. A day with the bell on reminds you that morning.</p>
          </div>
        </div>

        {/* Upcoming reminders */}
        {upcoming.length > 0 && (
          <Card className="p-4 mb-5 border-0 shadow-sm bg-primary/5">
            <div className="flex items-center gap-2 mb-2">
              <Bell className="w-4 h-4 text-primary" />
              <p className="text-sm font-semibold">Upcoming Reminders</p>
            </div>
            <div className="space-y-1.5">
              {upcoming.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2">
                  <span className="text-sm truncate">
                    {s.label || "Laundry Day"}
                    {s.pickup && (
                      <span className="ml-1.5 text-xs font-medium text-amber-800">
                        Pickup{s.pickup_window ? ` · ${s.pickup_window}` : ""}
                      </span>
                    )}
                  </span>
                  <Badge variant="outline" className="text-xs shrink-0">
                    {format(new Date(s.date + "T00:00:00"), "EEE, MMM d")}
                  </Badge>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Calendar */}
        <Card className="p-5 border-0 shadow-sm mb-4">
          {/* Month nav */}
          <div className="flex items-center justify-between mb-4">
            <Button variant="ghost" size="icon" className="rounded-xl" onClick={() => setMonth((m) => subMonths(m, 1))} aria-label="Previous month">
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </Button>
            <h2 className="text-base font-semibold">{format(month, "MMMM yyyy")}</h2>
            <Button variant="ghost" size="icon" className="rounded-xl" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Next month">
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>

          <CalendarGrid month={month} schedules={allSchedules} onDayClick={handleDayClick} />
        </Card>

        {/* Frequency Heatmap */}
        <Card className="p-5 border-0 shadow-sm mb-4">
          <FrequencyHeatmap month={month} schedules={allSchedules} />
        </Card>

        {/* Legend */}
        <Card className="p-4 border-0 shadow-sm">
          <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">Load Types</p>
          <div className="flex flex-wrap gap-2">
            {[
              { label: "Everyday", color: "bg-blue-400" },
              { label: "Towels", color: "bg-teal-400" },
              { label: "Bedding", color: "bg-purple-400" },
              { label: "Delicates", color: "bg-pink-400" },
              { label: "Mixed", color: "bg-amber-400" },
            ].map(({ label, color }) => (
              <div key={label} className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${color}`} />
                <span className="text-xs text-muted-foreground">{label}</span>
              </div>
            ))}
          </div>
          {/* A pickup day is outlined rather than dotted, so it is a different shape, not just a
              different color. */}
          <div className="mt-3 flex items-center gap-1.5 border-t border-border/50 pt-3">
            <span className="w-3.5 h-3.5 rounded-md ring-2 ring-amber-500" />
            <span className="text-xs text-muted-foreground">Laundry pickup day</span>
          </div>
        </Card>
      </div>

      <DayScheduleDrawer
        day={selectedDay}
        schedules={daySchedules}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onAdd={(data) => createMutation.mutate(data)}
        onUpdate={(id, data) => updateMutation.mutate({ id, data })}
        onDelete={(id) => deleteMutation.mutate(id)}
        isFamily={isFamily}
        householdMembers={householdMembers}
        householdCategoryOptions={householdCategoryOptions}
      />
    </div>
  );
}