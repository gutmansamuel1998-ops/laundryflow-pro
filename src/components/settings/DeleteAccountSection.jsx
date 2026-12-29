import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { nativeScheduler } from "@/lib/nativeNotifications";
import { clearPrefs } from "@/lib/sessionPrefs";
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

// What the deletion removes, in the person's own words. Shown before and inside the confirmation,
// because both app stores require the consequences to be stated plainly.
const REMOVED_ITEMS = [
  "Active and past laundry loads",
  "Supplies and your shopping list",
  "Your digital closet and laundry basket",
  "Schedules and calendar entries",
  "Household members and notes",
  "Laundry funds",
  "Premium access",
];

export default function DeleteAccountSection() {
  const queryClient = useQueryClient();
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const deleteAccount = async () => {
    setBusy(true);
    setError("");
    try {
      await base44.functions.invoke("deleteAccount", { confirm: true });
    } catch (invokeError) {
      setBusy(false);
      const code = invokeError?.response?.data?.error;
      setError(
        code === "account_not_removed"
          ? "This is the app owner's account, so it can't be deleted from inside the app. Contact support to remove it."
          : "We couldn't delete your account just now. Check your connection and try again."
      );
      return;
    }

    // The account is gone: leave nothing of it on this device.
    try {
      await nativeScheduler.cancelAll();
    } catch {
      // Signing out must not depend on the reminder system.
    }
    queryClient.clear();
    clearPrefs();
    setBusy(false);
    setOpen(false);
    // Ends the session and returns to the sign-in screen.
    logout();
  };

  return (
    <Panel aria-labelledby="delete-account-heading" className="space-y-4">
      <h2 id="delete-account-heading" className="text-xl font-semibold">
        Delete my account
      </h2>
      <p className="text-sm text-muted-foreground">
        Permanently deletes your account and everything saved with it. This can't be undone.
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {REMOVED_ITEMS.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <BigButton
        variant="secondary"
        variant="secondary"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
        className="border-destructive text-red-700 dark:text-red-300"
      >
        Delete my account
      </BigButton>

      <AlertDialog open={open} onOpenChange={(next) => (busy ? null : setOpen(next))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              Everything below is permanently removed from your account, then the account itself is deleted. This can't
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {REMOVED_ITEMS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          {error && (
            <p role="alert" className="rounded-xl border-2 border-destructive px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                deleteAccount();
              }}
              disabled={busy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {busy ? "Deleting…" : error ? "Try again" : "Yes, delete my account"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}