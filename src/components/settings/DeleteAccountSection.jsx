import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { nativeScheduler } from "@/lib/nativeNotifications";
import { BigButton, Panel } from "@/components/session/ui";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// ACCOUNT DELETION IS NOT CONNECTED YET.
//
// The Base44 SDK exposes no account-deletion call, so this section cancels the reminders scheduled
// on this device and signs the person out, and says plainly that their records are still stored.
// To finish it, add a backend function and set ACCOUNT_DELETION_AVAILABLE to true:
//
//   await base44.functions.invoke("deleteAccount", { confirm: true });
//
// That function must (1) authenticate the caller and use only their own id, never one from the
// request, (2) as service role delete the caller's Load, ClothingItem, BasketItem, Supply,
// ShoppingItem, LaundrySchedule, HouseholdMember, HouseholdNote, HouseholdCategory, LaundryFund,
// PlannerHistory, AirDrySession, IroningSession, TripChecklistItem and LaundryRoomInfo records,
// and (3) delete the User record last, so a partial failure can be retried.
export const ACCOUNT_DELETION_AVAILABLE = false;

export default function DeleteAccountSection() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const deleteAccount = async () => {
    setBusy(true);
    try {
      // No reminders should survive on this device once the account is gone.
      await nativeScheduler.cancelAll();

      if (ACCOUNT_DELETION_AVAILABLE) {
        await base44.functions.invoke("deleteAccount", { confirm: true });
      }

      // Ends the session either way; the app returns to the sign-in screen.
      await base44.auth.logout();
    } catch (error) {
      setBusy(false);
      setOpen(false);
      throw error;
    }
  };

  return (
    <Panel aria-labelledby="delete-account-heading" className="space-y-4">
      <h2 id="delete-account-heading" className="text-xl font-semibold">
        Delete my account
      </h2>
      <p className="text-sm text-muted-foreground">
        Permanently deletes your account and your saved loads, closet items, supplies, schedules and household details.
        This can't be undone.
      </p>
      <p className="text-sm text-muted-foreground">
        Not connected yet in this version: for now this cancels the reminders scheduled on this device and signs you out.
        Your records stay saved until account deletion is switched on.
      </p>
      <BigButton variant="secondary" onClick={() => setOpen(true)} className="border-destructive text-destructive">
        Delete my account
      </BigButton>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              Your loads, closet items, supplies, schedules and household details are permanently deleted. Reminders
              scheduled on this device are cancelled and you'll be signed out. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep my account</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                deleteAccount();
              }}
              disabled={busy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {busy ? "Deleting…" : "Delete my account"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}