import { useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import * as S from "@/lib/laundrySession";
import { sortByUrgency } from "@/lib/loads";
import { rearmAfterExtension } from "@/lib/reminderStore";
import { isNativePlatform } from "@/lib/nativeNotifications";
import { readSessionCache, writeSessionCache } from "@/lib/sessionCache";
import { useOwnerKey } from "@/hooks/useOwnerKey";

const SESSION_KEY = ["v1-session"];
const COUNT_KEY = ["v1-completed-count"];

async function fetchActiveLoads() {
  return (await base44.entities.Load.filter({ status: "active" }, "-created_date", 20)) || [];
}

// The single source of truth for the laundry in progress. Each load is a normal `Load` record,
// so existing data, history and server-side alerts keep working. Every transition below is
// triggered by an explicit user action; nothing here advances a stage because a timer ended.
//
// Several loads can run at once. Pass `loadId` to work on one of them, or `isNew` to start another;
// with neither, `load` is the one that needs the person soonest.
export function useLaundrySession({ loadId = null, isNew = false } = {}) {
  const qc = useQueryClient();
  const native = isNativePlatform();
  const owner = useOwnerKey();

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

  const activeLoads = sortByUrgency(query.data, Date.now());
  const serverLoad = activeLoads[0] || null;
  // Offline there is only the one saved copy to show, whichever load was asked for.
  const loads = serverLoad ? activeLoads : cached ? [cached] : [];
  const chosen = loadId && !(cached && !serverLoad) ? loads.find((l) => l.id === loadId) || null : loads[0] || null;
  const load = isNew ? null : chosen;
  // While offline the laundry is view-only: no change can be queued and replayed later.
  const readOnly = offline;
  const showingSaved = !!cached && !serverLoad;

  // Keep the saved copy equal to the last confirmed server answer (never an unconfirmed change).
  const settled = query.isSuccess && !query.isFetching;
  useEffect(() => {
    if (!native || !owner || !settled) return;
    writeSessionCache({ load: serverLoad, owner });
  }, [native, owner, settled, query.dataUpdatedAt]);

  const update = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Load.update(id, data),
    onMutate: async ({ id, data }) => {
      await qc.cancelQueries({ queryKey: SESSION_KEY });
      const previous = qc.getQueryData(SESSION_KEY);
      qc.setQueryData(SESSION_KEY, (/** @type {any} */ old) => old && old.map((l) => (l.id === id ? { ...l, ...data } : l)));
      return { previous };
    },
    onError: (_err, _vars, ctx) => qc.setQueryData(SESSION_KEY, ctx?.previous),
    onSettled: () => qc.invalidateQueries({ queryKey: SESSION_KEY }),
  });

  const create = useMutation({
    mutationFn: (data) => base44.entities.Load.create(data),
    onSuccess: (created) => qc.setQueryData(SESSION_KEY, (/** @type {any} */ old) => [created, ...(old || [])]),
    onSettled: () => qc.invalidateQueries({ queryKey: SESSION_KEY }),
  });

  const apply = (data) => update.mutateAsync({ id: load.id, data });

  const liveActions = {
    // Start the washer timer. Reuses a never-started legacy load, otherwise creates a new one.
    startWash: async (minutes, loadType) => {
      const now = Date.now();
      if (load && S.getPhase(load, now) === "ready") return apply(S.startWashUpdate(load, minutes, now));
      return create.mutateAsync({ ...S.newLoadPayload(minutes, now), ...(loadType ? { load_type: loadType } : {}) });
    },
    confirmTransfer: async () => load && apply(S.confirmTransferUpdate(load, Date.now())),
    startDry: async (minutes, airDry) => load && apply(S.startDryUpdate(load, minutes, airDry, Date.now())),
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
    load,
    loads,
    readOnly,
    showingSaved,
    isLoading: query.isLoading,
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