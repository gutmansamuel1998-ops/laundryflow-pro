import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import * as S from "@/lib/laundrySession";
import * as C from "@/lib/concurrentLoads";
import { rearmAfterExtension } from "@/lib/reminderStore";
import { isNativePlatform } from "@/lib/nativeNotifications";
import { readSessionCache, writeSessionCache } from "@/lib/sessionCache";
import { useOwnerKey } from "@/hooks/useOwnerKey";

const SESSION_KEY = ["v1-session"];
const COUNT_KEY = ["v1-completed-count"];

async function fetchActiveLoads() {
  // More than one load can be active at once (one washing, one drying), so the whole set is kept.
  const loads = await base44.entities.Load.filter({ status: "active" }, "-created_date", 20);
  return C.activeLoads(loads);
}

// The single source of truth for the current laundry session. Every active load is a normal `Load`
// record, so existing data, history and server-side alerts keep working.
//
// One load at a time is still the default and the common case: with a single active load this behaves
// exactly as it always has. When a second load is started while the first is still running, `loads`
// holds both and `load` is the one the screen is working on (`selectLoad`). Every transition below is
// triggered by an explicit user action; nothing here advances a stage because a timer ended.
//
// Several loads can run at once. Pass `loadId` to work on one of them (the Session screen keeps it in
// the address), or `isNew` to start another; with neither, `load` is the oldest active load.
export function useLaundrySession({ loadId = null, isNew = false } = {}) {
  const qc = useQueryClient();
  const native = isNativePlatform();
  const owner = useOwnerKey();
  // Which load the screens are working on. Empty means "the oldest active load", so the choice only
  // exists once a person has actually made one, and it can never point at a load that has finished.
  const [selectedId, setSelectedId] = useState(null);

  const query = useQuery({
    queryKey: SESSION_KEY,
    queryFn: fetchActiveLoads,
    staleTime: 10000,
    refetchInterval: 60000,
    refetchOnWindowFocus: true,
    // Native app: give up quickly when there is no connection so the saved copy can be shown.
    ...(native ? { retry: 1 } : {}),
  });

  // Native app only. Offline = the server cannot be reached right now (paused or failed).
  const offline = native && (query.fetchStatus === "paused" || query.isError);
  // The saved copy is only ever read for the same signed-in person, and only while offline with nothing in memory.
  const cached = useMemo(
    () => (offline && query.data === undefined && owner ? readSessionCache({ owner }) : null),
    [offline, query.data, owner]
  );

  const serverLoads = useMemo(() => (Array.isArray(query.data) ? C.activeLoads(query.data) : []), [query.data]);
  // Offline there is only the one saved copy to show, whichever load was asked for.
  const loads = serverLoads.length || !cached ? serverLoads : [cached];
  // The load the screens work on: the one chosen (in the address, or by tapping a load), or the oldest
  // active load. `isNew` means "start a new load", so nothing is focused.
  const load = isNew ? null : C.focusedLoad(loads, loadId || selectedId);
  // While offline the laundry is view-only: no change can be queued and replayed later.
  const readOnly = offline;
  const showingSaved = !!cached && serverLoads.length === 0;

  // Keep the saved copy equal to the last confirmed server answer (never an unconfirmed change).
  const settled = query.isSuccess && !query.isFetching;
  useEffect(() => {
    if (!native || !owner || !settled) return;
    writeSessionCache({ load, owner });
  }, [native, owner, settled, query.dataUpdatedAt, load?.id]);

  const update = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Load.update(id, data),
    onMutate: async ({ id, data }) => {
      await qc.cancelQueries({ queryKey: SESSION_KEY });
      const previous = qc.getQueryData(SESSION_KEY);
      qc.setQueryData(SESSION_KEY, (old) =>
        Array.isArray(old) ? old.map((l) => (l && l.id === id ? { ...l, ...data } : l)) : old
      );
      return { previous };
    },
    onError: (_err, _vars, ctx) => qc.setQueryData(SESSION_KEY, ctx?.previous ?? []),
    onSettled: () => qc.invalidateQueries({ queryKey: SESSION_KEY }),
  });

  const create = useMutation({
    mutationFn: (data) => base44.entities.Load.create(data),
    onSuccess: (created) => {
      if (!created) return;
      qc.setQueryData(SESSION_KEY, (old) => C.activeLoads([...(Array.isArray(old) ? old : []), created]));
      // A newly started load becomes the one on screen: it is the one the person just acted on.
      setSelectedId(created.id);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: SESSION_KEY }),
  });

  const apply = (data) => update.mutateAsync({ id: load.id, data });

  // Choosing which load to work on changes nothing about the laundry, so it stays available offline
  // too: it is a view choice, not a write.
  const selectLoad = (id) => setSelectedId(id);

  const liveActions = {
    // Start the washer timer. Reuses a never-started legacy load, otherwise creates a new one.
    // `plan` is optional ({ planned_loads, load_index, load_type }): saying how many loads you plan or
    // what is in this one is never required, and leaving it out saves a record with no plan fields at all.
    startWash: async (minutes, plan) => {
      const now = Date.now();
      // The load type picked on the start screen ("Towels") is saved on the record itself.
      const loadType = plan && plan.load_type ? { load_type: plan.load_type } : {};
      if (load) return apply({ ...S.startWashUpdate(load, minutes, now, plan), ...loadType });
      // A letter is only needed when another load is already going.
      const label = loads.length ? C.nextLoadLabel(loads) : undefined;
      return create.mutateAsync({ ...S.newLoadPayload(minutes, now, plan, label), ...loadType });
    },
    // Start a SECOND load in the free machine while another one is still running. Always a new
    // record, and it carries the next free letter so the two loads can be told apart.
    startAnotherLoad: async (minutes, plan) => {
      if (!C.canStartIn(loads, "washer").ok) throw new Error("washer_busy");
      const now = Date.now();
      const label = C.nextLoadLabel(loads);
      const loadType = plan && plan.load_type ? { load_type: plan.load_type } : {};
      return create.mutateAsync({ ...S.newLoadPayload(minutes, now, plan, label), ...loadType });
    },
    confirmTransfer: async () => load && apply(S.confirmTransferUpdate(load, Date.now())),
    // The clothes came out of the washer still soaking: a short rinse and spin, then the ordinary
    // wash timer and reminders apply again. Nothing is special-cased downstream.
    rerinse: async (minutes = S.RERINSE_MINUTES) => load && apply(S.rerinseUpdate(load, minutes, Date.now())),
    startDry: async (minutes, airDry, fabric) =>
      load && apply(S.startDryUpdate(load, minutes, airDry, Date.now(), { fabric })),
    confirmDryDone: async () => load && apply(S.confirmDryDoneUpdate(load, Date.now())),
    complete: async () => {
      if (!load) return null;
      const result = await apply(S.completeUpdate(load, Date.now()));
      qc.invalidateQueries({ queryKey: COUNT_KEY });
      return result;
    },
    cancel: async () => load && apply(S.cancelUpdate(load, Date.now())),
    extend: async (extraMinutes = S.DEFAULTS.extensionMinutes) => {
      if (!load) return null;
      const now = Date.now();
      const data = S.extendUpdate(load, extraMinutes, now);
      const field = load.current_state === "drying" ? "dry_timer_minutes" : "wash_timer_minutes";
      const timer = S.getTimer({ ...load, ...data }, now);
      rearmAfterExtension(load, timer ? timer.remainingMs : 0);
      return apply({ [field]: data[field], ...data });
    },
  };

  // Offline: every action refuses (the screen also disables its buttons), so nothing is queued.
  const actions = readOnly
    ? Object.fromEntries(
        Object.keys(liveActions).map((name) => [name, async () => Promise.reject(new Error("offline"))])
      )
    : liveActions;

  return {
    // Every active load, oldest first, and the one the screen is working on.
    loads,
    load,
    selectLoad,
    isLoading: query.isLoading,
    readOnly,
    showingSaved,
    // True when the session could not be read (offline, or the request failed): screens must show
    // an unavailable status rather than an all-clear.
    fetchFailed: query.isError,
    // True once the server has answered at least once. While false (loading, or offline at startup)
    // "no session" really means "unknown", so nothing may be cancelled on that basis.
    known: query.isSuccess,
    pending: update.isPending || create.isPending || readOnly,
    error: update.error || create.error || null,
    clearError: () => {
      update.reset();
      create.reset();
    },
    actions,
  };
}

export function useCompletedCount() {
  const q = useQuery({
    queryKey: COUNT_KEY,
    queryFn: async () => {
      const loads = await base44.entities.Load.filter({ status: "completed" }, "-created_date", 200);
      return loads.length;
    },
    staleTime: 30000,
  });
  return q.data ?? 0;
}