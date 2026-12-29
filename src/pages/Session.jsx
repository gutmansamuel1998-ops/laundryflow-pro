import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { createPageUrl } from "@/utils";
import PullToRefresh from "@/components/PullToRefresh";
import { useLaundrySession, useCompletedCount } from "@/hooks/useLaundrySession";
import { useNow } from "@/hooks/useNow";
import { loadName } from "@/lib/loads";
import LoadBoard from "@/components/laundry/LoadBoard";
import { usePrefs, setPrefs, animationsEnabled } from "@/lib/sessionPrefs";
import {
  DEFAULTS,
  PHASE_INFO,
  STEPS,
  bubblesLine,
  getPhase,
  getTimer,
  isAirDry,
  isTimedPhase,
  nextAction,
  phaseInfo,
  rerinseLine,
  shouldOfferRerinse,
} from "@/lib/laundrySession";
import { DEFAULT_FABRIC, FABRIC_OPTIONS, fabricDryHint, fabricDryMinutes } from "@/lib/airDryTimes";
import { describeLoadPlan, nextLoadPlan } from "@/lib/loadPlan";
import { canStartIn, loadLabel, waitNote } from "@/lib/concurrentLoads";
import SessionTimer from "@/components/session/SessionTimer";
import StartSecondLoad from "@/components/session/StartSecondLoad";
import BubblesCard from "@/components/session/BubblesCard";
import SockMatch from "@/components/session/SockMatch";
import StartPanel from "@/components/session/StartPanel";
import AdSlot from "@/components/session/AdSlot";
import CarePanel from "@/components/session/CarePanel";
import ReminderPrompt from "@/components/session/ReminderPrompt";
import { careViewForPhase } from "@/lib/careContent";
import { BigButton, Chip, MinutesStepper, Panel, ToggleRow } from "@/components/session/ui";

const GAME_PAUSE_REASON = {
  wash_elapsed: "Your timer is up. Time to move your clothes.",
  dryer_setup: "It will wake up again when your dryer timer starts.",
  dry_elapsed: "Your timer is up. Time to put your clothes away.",
  put_away: "Time to put your clothes away.",
};

function StepList({ phase }) {
  const current = PHASE_INFO[phase]?.step ?? 0;
  return (
    <div className="step-tracker">
    <ol aria-label="Laundry steps" className="step-tracker__list flex items-start justify-between gap-1">
      {STEPS.map((s, i) => {
        const done = i < current;
        const isNow = i === current && phase !== "done";
        return (
          <li key={s.id} aria-current={isNow ? "step" : undefined} className="step-tracker__item flex flex-1 flex-col items-center text-center">
            <span
              className={
                "flex h-9 w-9 items-center justify-center rounded-full border-2 text-sm font-bold " +
                (done
                  ? "border-primary bg-primary text-primary-foreground"
                  : isNow
                  ? "border-primary ring-4 ring-primary/30"
                  : "border-border text-muted-foreground")
              }
            >
              {done ? "✓" : i + 1}
            </span>
            <span className={"step-tracker__label mt-1 text-xs " + (isNow ? "font-bold" : "")}>
              {s.label}
              <span className="sr-only">{done ? " (done)" : isNow ? " (current step)" : ""}</span>
            </span>
          </li>
        );
      })}
    </ol>
    </div>
  );
}

// `finished` is the load that was just completed, so a plan of several loads can say where the
// person is ("Load 1 of 2 done") and offer the next one. A session with no plan shows the same
// screen it always did.
//
// `otherLabel` is set when a SECOND load is still running: finishing one load never hides the other,
// and this screen always offers the way straight back to it.
function Celebration({ count, finished, otherLabel, onContinue, canStartAnother = true, onStartNext, onAgain }) {
  const prefs = usePrefs();
  useEffect(() => {
    if (!animationsEnabled(prefs)) return;
    import("canvas-confetti")
      .then((m) => m.default({ particleCount: 60, spread: 70, origin: { y: 0.7 }, disableForReducedMotion: true }))
      .catch(() => {});
  }, []);

  const nextPlan = finished ? nextLoadPlan(finished) : null;
  const planLine = finished ? describeLoadPlan(finished) : "";
  const loadsLeft = nextPlan ? nextPlan.planned_loads - nextPlan.load_index + 1 : 0;

  return (
    <div className="space-y-5">
      <Panel className="text-center">
        <div
          aria-hidden="true"
          className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-full border-4 border-primary text-4xl font-bold"
        >
          ✓
        </div>
        <p className="text-2xl font-semibold">You did it! Laundry complete!</p>
        {planLine && <p className="mt-1 text-base text-muted-foreground">{planLine} done.</p>}
        <p className="mt-2 text-base text-muted-foreground">
          Every step counted: washed, moved, dried, and put away.
        </p>
        {nextPlan && (
          <p className="mt-3 text-base">
            {loadsLeft === 1
              ? "One more load left in your plan."
              : `${loadsLeft} loads left in your plan.`}
          </p>
        )}
        {count > 0 && (
          <p className="mt-4 text-lg font-medium">
            Loads finished so far: <span className="tabular-nums">{count}</span>
          </p>
        )}
      </Panel>
      {otherLabel && (
        <BigButton variant="secondary" onClick={onContinue}>
          Back to {otherLabel}
        </BigButton>
      )}
      {nextPlan && canStartAnother ? (
        <BigButton onClick={() => onStartNext(nextPlan)}>Start load {nextPlan.load_index}</BigButton>
      ) : canStartAnother ? (
        <BigButton onClick={onAgain}>Start another load</BigButton>
      ) : null}
      <Link
        to={createPageUrl("Home")}
        className="block min-h-[48px] py-3 text-center text-base font-medium underline underline-offset-4"
      >
        Back to Home
      </Link>
    </div>
  );
}

export default function Session() {
  // Which load this screen works on lives in the address, so a refresh, a back tap or a reminder
  // always lands on the same load instead of whichever one happens to be most urgent.
  const [params, setParams] = useSearchParams();
  const loadId = params.get("load");
  const isNew = params.get("new") === "1";
  const { load, loads, isLoading, pending, error, clearError, actions, readOnly, showingSaved } = useLaundrySession({
    loadId,
    isNew,
  });
  const showLoad = (id) => setParams(id ? { load: id } : {}, { replace: true });
  const startAnother = () => setParams({ new: "1" }, { replace: true });
  const queryClient = useQueryClient();
  const prefs = usePrefs();
  const count = useCompletedCount();

  // Two loads can be running at once (one washing, one drying), so the clock follows ALL of them: the
  // screen ticks while any timer runs and wakes at the earliest end, not just the focused load's.
  const timedEnds = loads
    .filter((l) => l.current_state === "washing" || l.current_state === "drying")
    .map((l) => getTimer(l, 0)?.endMs)
    .filter((ms) => Number.isFinite(ms));
  const anyTimed = timedEnds.length > 0;
  const now = useNow(anyTimed, 1000, anyTimed ? Math.min(...timedEnds) : undefined);

  const phase = getPhase(load, now);
  const timer = getTimer(load, now);
  const care = careViewForPhase(phase); // optional, collapsed guidance for this stage (none at Put Away)

  const [justCompleted, setJustCompleted] = useState(false);
  // Kept so the completion screen can still read the plan of the load that just finished: once it is
  // completed it is no longer the active load, so `load` above becomes null.
  const [finishedLoad, setFinishedLoad] = useState(null);
  const [gameOpen, setGameOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [dryMinutes, setDryMinutes] = useState(prefs.defaultDryMinutes);
  const [airDry, setAirDry] = useState(false);
  // Which fabric is on the rack. Only used while air-drying: it sets a realistic check-in length
  // (towels take longer than synthetics) instead of one generic default for everything.
  const [fabric, setFabric] = useState(DEFAULT_FABRIC);

  // Stay on one load: once shown, its id goes in the address, so a change in which load is most urgent
  // never swaps the buttons under the person's finger. A load that has gone is dropped from the address.
  useEffect(() => {
    if (isLoading || isNew || justCompleted) return;
    if (!loadId && load) showLoad(load.id);
    else if (loadId && !load && loads.length > 0) showLoad(null);
  }, [isLoading, isNew, justCompleted, loadId, load?.id, loads.length]);

  // Choices made for one load never carry over to another.
  useEffect(() => {
    if (load) setJustCompleted(false); // a finished-load celebration ends when another load is on screen
    setConfirmCancel(false);
    setAirDry(false);
    setDryMinutes(prefs.defaultDryMinutes);
  }, [load?.id]);

  // Air-drying is read from the saved record, so the wording stays right after a refresh or on
  // another device. In the dryer-setup step nothing is saved yet, so the toggle decides.
  const airDrying = isAirDry(load);
  const info = phaseInfo(phase, { airDry: phase === "dryer_setup" ? airDry : airDrying });
  // Bubbles reads the same saved record as the step guidance above, so the two never disagree.
  const line = bubblesLine(phase, timer, { airDry: phase === "dryer_setup" ? airDry : airDrying });
  // "Load 2 of 3" while a plan has more than one load; empty for a single load or no plan at all.
  const planLabel = describeLoadPlan(load);
  // "Load A" / "Load B" only when more than one load is actually active: with one load the screens
  // keep exactly the wording they always had.
  const focusedLabel = loads.length > 1 && load ? loadLabel(loads, load) : "";

  // Move keyboard / screen-reader focus to the new step heading, but only after the user's own tap
  // (never when a timer merely runs out, which could interrupt what they are doing).
  const headingRef = useRef(null);
  const focusNext = useRef(false);
  useEffect(() => {
    if (focusNext.current && headingRef.current) {
      headingRef.current.focus();
      focusNext.current = false;
    }
  }, [phase, justCompleted]);

  const act = async (fn) => {
    focusNext.current = true;
    try {
      await fn();
    } catch {
      focusNext.current = false;
    }
  };

  const chooseAirDry = (on) => {
    setAirDry(on);
    setDryMinutes(on ? fabricDryMinutes(fabric) : prefs.defaultDryMinutes);
  };

  // Picking a fabric re-suggests the check-in length, unless the person has already typed their own
  // length (a manual value is theirs to keep, so it is only replaced by an explicit chip tap).
  const chooseFabric = (next) => {
    setFabric(next);
    setDryMinutes(fabricDryMinutes(next));
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-lg px-5 pb-32 pt-10">
        <p role="status" className="text-lg">
          Loading your laundry…
        </p>
      </div>
    );
  }

  // The load that just finished is no longer active, so it can no longer be the one on screen. Any
  // load still running becomes the other one, and is offered right here.
  const stillRunning = loads.filter((l) => !finishedLoad || l.id !== finishedLoad.id);
  const otherLabel = stillRunning.length ? loadLabel(loads, stillRunning[0]) : "";

  if (justCompleted) {
    return (
      <div className="mx-auto max-w-lg px-5 pb-32 pt-10">
        <h1 ref={headingRef} tabIndex={-1} className="mb-5 text-3xl font-semibold outline-none">
          Laundry complete
        </h1>
        <Celebration
          count={count}
          finished={finishedLoad}
          otherLabel={otherLabel}
          canStartAnother={stillRunning.length === 0 || canStartIn(loads, "washer").ok}
          onContinue={() =>
            act(async () => {
              setFinishedLoad(null);
              setJustCompleted(false);
            })
          }
          onStartNext={(plan) =>
            act(async () => {
              // Another load is still running: the next one is a separate record in the washer,
              // never a change to the load that is already going.
              if (stillRunning.length) await actions.startAnotherLoad(prefs.defaultWashMinutes, plan);
              else await actions.startWash(prefs.defaultWashMinutes, plan);
              setFinishedLoad(null);
              setJustCompleted(false);
            })
          }
          onAgain={() =>
            act(async () => {
              setFinishedLoad(null);
              setJustCompleted(false);
              // A fresh start screen, never a reuse of the load that just finished.
              startAnother();
            })
          }
        />
      </div>
    );
  }

  const waiting = phase !== "none" && phase !== "ready" && phase !== "done";
  const dryerNote = isNew ? "" : waitNote(loads, load, now);
  // A second load is only offered once this one has left the washer, and only while the washer is free.
  const offerSecond =
    !!load && !readOnly && ["dryer_setup", "dry_running", "dry_elapsed", "put_away"].includes(phase) && canStartIn(loads, "washer").ok;
  const gamePaused = !isTimedPhase(phase);

  return (
    <>
      <PullToRefresh
        onRefresh={() =>
          Promise.all([
            queryClient.invalidateQueries({ queryKey: ["v1-session"] }),
            queryClient.invalidateQueries({ queryKey: ["v1-completed-count"] }),
          ])
        }
      />
      <div className="mx-auto max-w-lg space-y-5 px-5 pb-32 pt-8">
      <header className="space-y-4">
        <div>
          <p className="text-sm text-muted-foreground">
            {phase === "none" || phase === "ready" ? "Laundry session" : `Step ${Math.min(info.step + 1, 5)} of 5`}
            {focusedLabel && ` · ${focusedLabel}`}
          </p>
          <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-semibold outline-none">
            {info.title}
          </h1>
          {/* Only shown when the person said they plan more than one load. */}
          {planLabel && <p className="mt-1 text-sm font-medium text-muted-foreground">{planLabel}</p>}
        </div>
        {/* Two or more loads: all their timers side by side. Tapping one shows its step below. */}
        {loads.length > 1 && <LoadBoard loads={loads} selectedId={isNew ? null : load?.id} onOpen={showLoad} />}
        {/* The clothes are out of the washer but the dryer is still busy with another load. */}
        {dryerNote && (
          <p role="status" className="rounded-2xl border-2 border-border p-4 text-base">
            {dryerNote}
          </p>
        )}
        {loads.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label={loads.length > 1 ? "Add a load" : "Your loads"}>
            {loads.length === 1 && loads.map((l) => (
              <Chip key={l.id} pressed={!isNew && load?.id === l.id} onClick={() => showLoad(l.id)}>
                {loadName(l, loads)}
              </Chip>
            ))}
            {/* Hidden while the fuller "Washer free? Start ..." button is offered below. */}
            {!offerSecond && (
              <Chip pressed={isNew} onClick={startAnother}>
                + New load
              </Chip>
            )}
          </div>
        )}
        <StepList phase={phase} />
      </header>

      {/* Native app only: with no connection the screen is view-only. Nothing is changed or queued. */}
      {readOnly && (
        <div role="status" className="rounded-2xl border-2 p-4 text-base">
          {showingSaved
            ? "You're offline. This is your last saved session. When the timer ends, check your laundry, then confirm the step once you're back online."
            : "You're offline. You can look, but changes wait until you're back online."}
        </div>
      )}

      <SessionTimer phase={phase} timer={timer} airDry={airDrying} />

      <BubblesCard headline={line.headline} detail={line.detail} urgent={phase === "wash_elapsed" || phase === "dry_elapsed"} />

      {/* While a re-rinse runs, say so plainly: the person needs to know why the washer is on again. */}
      {rerinseLine(load) && phase === "wash_running" && (
        <p role="status" className="rounded-2xl border-2 border-border p-4 text-base">
          {rerinseLine(load)}
        </p>
      )}

      {/* Native app only: an optional offer to turn on reminders while a timer is running. */}
      {(phase === "wash_running" || phase === "dry_running") && <ReminderPrompt />}

      {error && (
        <div role="alert" className="space-y-2 rounded-2xl border-2 border-destructive p-4">
          <p className="text-base">That change didn't save. Check your connection and try again.</p>
          <BigButton variant="ghost" onClick={clearError}>
            Dismiss
          </BigButton>
        </div>
      )}

      {/* ── Actions: one clear next step at a time ─────────────────────────── */}
      <section aria-label="Next step" className="space-y-3">
        {(phase === "none" || phase === "ready") && (
          <Panel>
            <StartPanel
              key={load?.id || "new"}
              loadId={loadId}
              isNew={isNew}
              onStarted={(saved) => showLoad(saved?.id || load?.id)}
            />
          </Panel>
        )}

        {phase === "wash_running" && (
          <>
            <p className="text-base">{nextAction(phase)}</p>
            <BigButton variant="secondary" disabled={pending} onClick={() => act(actions.confirmTransfer)}>
              Washer finished early? I moved my clothes
            </BigButton>
            <BigButton variant="ghost" disabled={pending} onClick={() => act(() => actions.extend(DEFAULTS.extensionMinutes))}>
              Cycle is longer? Add {DEFAULTS.extensionMinutes} minutes
            </BigButton>
          </>
        )}

        {phase === "wash_elapsed" && (
          <>
            <BigButton disabled={pending} onClick={() => act(actions.confirmTransfer)}>
              I moved my clothes to the dryer
            </BigButton>
            <BigButton variant="secondary" disabled={pending} onClick={() => act(() => actions.extend(DEFAULTS.extensionMinutes))}>
              Washer is still running: add {DEFAULTS.extensionMinutes} minutes
            </BigButton>
            {/* A separate, clearly-worded offer: the clothes are out but still soaking. It sends the
                session back to the wash step with a short cycle, so nothing downstream is special-cased. */}
            {shouldOfferRerinse(load, phase) && (
              <BigButton variant="ghost" disabled={pending} onClick={() => act(() => actions.rerinse())}>
                They came out soaking wet? Re-rinse for 15 minutes
              </BigButton>
            )}
          </>
        )}

        {phase === "dryer_setup" && (
          <Panel className="space-y-5">
            <ToggleRow
              id="air-dry"
              label="I'll air-dry instead"
              hint="Hang or lay clothes flat. We'll set a check-in timer."
              checked={airDry}
              onChange={chooseAirDry}
            />
            {airDry && (
              <div role="group" aria-label="What are you air-drying?" className="space-y-2">
                <p className="text-base font-semibold">What are you air-drying?</p>
                <div className="flex flex-wrap gap-2">
                  {FABRIC_OPTIONS.map((f) => (
                    <Chip key={f.value} pressed={fabric === f.value} onClick={() => chooseFabric(f.value)}>
                      {f.label}
                    </Chip>
                  ))}
                </div>
                <p className="text-sm text-muted-foreground">{fabricDryHint(fabric)}</p>
              </div>
            )}
            <MinutesStepper
              id="dry-minutes"
              label={airDry ? "Check back in" : "Dryer length"}
              value={dryMinutes}
              onChange={setDryMinutes}
              min={5}
              max={airDry ? 720 : 240}
              step={airDry ? 15 : 5}
              hint="An estimate is fine. You can add more time later."
            />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Common lengths">
              {(airDry ? [60, 120, 240, 480] : [30, 45, 60]).map((m) => (
                <Chip key={m} pressed={dryMinutes === m} onClick={() => setDryMinutes(m)}>
                  {m >= 60 ? `${m / 60} hr` : `${m} min`}
                </Chip>
              ))}
            </div>
            <BigButton
              disabled={pending}
              onClick={() =>
                act(async () => {
                  await actions.startDry(dryMinutes, airDry, airDry ? fabric : null);
                  if (!airDry) setPrefs({ defaultDryMinutes: dryMinutes }); // remember for next time
                })
              }
            >
              {airDry ? "Start air-dry timer" : "I started my dryer"}
            </BigButton>
          </Panel>
        )}

        {phase === "dry_running" && (
          <>
            <p className="text-base">{nextAction(phase, { airDry: airDrying })}</p>
            <BigButton variant="secondary" disabled={pending} onClick={() => act(actions.confirmDryDone)}>
              {airDrying ? "Clothes dry already? Take me to the last step" : "Dryer finished early? Take me to the last step"}
            </BigButton>
            <BigButton variant="ghost" disabled={pending} onClick={() => act(() => actions.extend(DEFAULTS.extensionMinutes))}>
              {airDrying ? "Still damp?" : "Needs longer?"} Add {DEFAULTS.extensionMinutes} minutes
            </BigButton>
          </>
        )}

        {(phase === "dry_elapsed" || phase === "put_away") && (
          <>
            <BigButton
              disabled={pending}
              onClick={() =>
                act(async () => {
                  // Read the plan before completing: afterwards this load is no longer active.
                  const finished = load ? { ...load } : null;
                  // Set first: the load leaves the list as soon as the change is made.
                  setJustCompleted(true);
                  try {
                    await actions.complete();
                    setFinishedLoad(finished);
                  } catch (failure) {
                    setJustCompleted(false);
                    throw failure;
                  }
                })
              }
            >
              I put my clothes away
            </BigButton>
            {phase === "dry_elapsed" && (
              <BigButton variant="secondary" disabled={pending} onClick={() => act(() => actions.extend(DEFAULTS.extensionMinutes))}>
                {airDrying ? "Still damp? Add" : "Dryer needs longer: add"} {DEFAULTS.extensionMinutes} minutes
              </BigButton>
            )}
          </>
        )}
      </section>

      {/* A second load is only ever offered, never assumed. It appears once this load has left the
          washer, and only while the washer really is free. */}
      {offerSecond && <StartSecondLoad />}

      {/* Care guidance for this stage: offered, never imposed. Collapsed by default; keyed by view so a
          new stage starts collapsed. Reads no timer state, so opening it cannot affect the countdown. */}
      {care && <CarePanel key={care.view} view={care.view} label={care.label} headingLevel={2} />}

      {/* ── Optional game: never required, pauses when a timer ends ───────────── */}
      {waiting && prefs.showGame && (
        <Panel aria-label="Optional game">
          <h2 className="text-lg font-semibold">Something to do while you wait (optional)</h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Totally optional. You can finish your laundry without playing.
          </p>
          <BigButton
            variant="secondary"
            aria-expanded={gameOpen}
            aria-controls="game-area"
            onClick={() => setGameOpen((o) => !o)}
          >
            {gameOpen ? "Hide the game" : "Play Sock Match"}
          </BigButton>
          <div id="game-area" className="mt-4">
            {gameOpen && <SockMatch paused={gamePaused} pausedReason={GAME_PAUSE_REASON[phase] || ""} />}
          </div>
        </Panel>
      )}

      {waiting && !prefs.showGame && (
        <p className="text-sm text-muted-foreground">
          The waiting game is turned off. You can turn it on in Settings &amp; Care.
        </p>
      )}

      {waiting && <AdSlot placement="session-waiting" />}

      {waiting && (
        <div className="pt-2">
          {confirmCancel ? (
            <Panel className="space-y-3">
              <p className="text-base font-medium">Cancel this laundry? Your progress stays saved in your history.</p>
              <BigButton
                variant="secondary"
                disabled={pending}
                onClick={() =>
                  act(async () => {
                    await actions.cancel();
                    setConfirmCancel(false);
                  })
                }
              >
                Yes, cancel this laundry
              </BigButton>
              <BigButton variant="ghost" onClick={() => setConfirmCancel(false)}>
                No, keep going
              </BigButton>
            </Panel>
          ) : (
            <BigButton variant="ghost" onClick={() => setConfirmCancel(true)}>
              Something went wrong? Cancel this laundry
            </BigButton>
          )}
        </div>
      )}
      </div>
    </>
  );
}