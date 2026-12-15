"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, AlertTriangle, CheckCircle2 } from "lucide-react";
import {
  dismissReportSchema,
  moderationActionSchema,
} from "@/lib/validators/moderation";
import type { ModerationActionType, PollStatus } from "@/types/poll";

type PendingConfirmation =
  | { kind: "action"; action: ModerationActionType; label: string; isDestructive?: boolean }
  | { kind: "dismiss"; label: string }
  | null;

type ModerationActionPanelProps = {
  poll: {
    id: string;
    slug: string;
    status: PollStatus;
    creator_id: string;
  };
  reportId?: string;
};

type ApiResponsePayload = {
  status?: string;
  error?: {
    code?: string;
    message?: string;
  };
};

export function ModerationActionPanel({
  poll,
  reportId,
}: ModerationActionPanelProps) {
  const router = useRouter();
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState<PendingConfirmation>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function requestConfirmation(next: PendingConfirmation) {
    setErrorMessage(null);
    setSuccessMessage(null);

    const parsedNotes = dismissReportSchema.safeParse({ notes });
    if (!parsedNotes.success) {
      setErrorMessage(
        parsedNotes.error.issues[0]?.message ??
          "Enter an audit note (3–1000 characters) before taking action."
      );
      return;
    }

    setPending(next);
  }

  async function executeConfirmed() {
    if (!pending) return;

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      if (pending.kind === "dismiss") {
        if (!reportId) {
          setErrorMessage("Missing report identifier.");
          setIsSubmitting(false);
          return;
        }

        const parsed = dismissReportSchema.safeParse({ notes });
        if (!parsed.success) {
          setErrorMessage(
            parsed.error.issues[0]?.message ?? "Audit note is required."
          );
          setIsSubmitting(false);
          return;
        }

        const response = await fetch(
          `/api/admin/moderation/reports/${reportId}/dismiss`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ notes: parsed.data.notes }),
          }
        );

        const payload = (await response.json()) as ApiResponsePayload;
        if (!response.ok) {
          setErrorMessage(
            payload.error?.message ?? "Failed to dismiss report."
          );
          setIsSubmitting(false);
          return;
        }

        setSuccessMessage("Report dismissed.");
        setPending(null);
        setNotes("");
        setIsSubmitting(false);
        router.refresh();
        return;
      }

      const isUserAction =
        pending.action === "suspend_user" ||
        pending.action === "unsuspend_user";

      const parsedAction = moderationActionSchema.safeParse({
        action: pending.action,
        targetPollId: isUserAction ? undefined : poll.id,
        targetUserId: isUserAction ? poll.creator_id : undefined,
        notes,
        resolveReports: !isUserAction,
      });

      if (!parsedAction.success) {
        setErrorMessage(
          parsedAction.error.issues[0]?.message ?? "Invalid moderation input."
        );
        setIsSubmitting(false);
        return;
      }

      const response = await fetch("/api/admin/moderation/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsedAction.data),
      });

      const payload = (await response.json()) as ApiResponsePayload;
      if (!response.ok) {
        setErrorMessage(
          payload.error?.message ?? "Failed to apply moderation action."
        );
        setIsSubmitting(false);
        return;
      }

      setSuccessMessage(`Action applied: ${pending.label}.`);
      setPending(null);
      setNotes("");
      setIsSubmitting(false);
      router.refresh();
    } catch {
      setErrorMessage("Network error while applying moderation action.");
      setIsSubmitting(false);
    }
  }

  const noteInputId = `mod-notes-${reportId ?? poll.id}`;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div>
        <label
          htmlFor={noteInputId}
          className="block text-xs font-medium text-slate-800"
        >
          Audit note (required, 3–1000 characters)
        </label>
        <textarea
          id={noteInputId}
          rows={2}
          maxLength={1000}
          value={notes}
          disabled={isSubmitting}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Document the moderation rationale for the audit log..."
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
        />
      </div>

      {errorMessage && (
        <div
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
          role="alert"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
          role="status"
        >
          <CheckCircle2
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <span>{successMessage}</span>
        </div>
      )}

      {pending ? (
        <div
          className={`space-y-2.5 rounded-lg border px-3.5 py-3 text-xs ${
            pending.kind === "action" && pending.isDestructive
              ? "border-red-300 bg-red-50 text-red-950"
              : "border-amber-300 bg-amber-50 text-amber-950"
          }`}
          role="alertdialog"
          aria-label="Confirm moderation action"
        >
          <div className="flex items-start gap-2 font-medium">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p>Confirm: {pending.label}</p>
              {pending.kind === "action" &&
              pending.action === "suspend_user" ? (
                <p className="mt-1 font-normal">
                  Warning: Suspending this creator blocks them from creating
                  polls, voting, or submitting reports across Ballot.
                </p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={executeConfirmed}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {isSubmitting ? "Applying..." : "Confirm"}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setPending(null)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {poll.status === "open" && (
            <>
              <button
                type="button"
                onClick={() =>
                  requestConfirmation({
                    kind: "action",
                    action: "flag_under_review",
                    label: "Place Under Review",
                  })
                }
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-950 hover:bg-amber-100"
              >
                Place Under Review
              </button>
              <button
                type="button"
                onClick={() =>
                  requestConfirmation({
                    kind: "action",
                    action: "remove_poll",
                    label: "Remove Poll",
                    isDestructive: true,
                  })
                }
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-900 hover:bg-red-100"
              >
                Remove Poll
              </button>
              {reportId ? (
                <button
                  type="button"
                  onClick={() =>
                    requestConfirmation({
                      kind: "dismiss",
                      label: "Dismiss Report",
                    })
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Dismiss Report
                </button>
              ) : null}
            </>
          )}

          {poll.status === "under_review" && (
            <>
              <button
                type="button"
                onClick={() =>
                  requestConfirmation({
                    kind: "action",
                    action: "restore_poll",
                    label: "Restore Poll",
                  })
                }
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100"
              >
                Restore Poll
              </button>
              <button
                type="button"
                onClick={() =>
                  requestConfirmation({
                    kind: "action",
                    action: "remove_poll",
                    label: "Remove Poll",
                    isDestructive: true,
                  })
                }
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-900 hover:bg-red-100"
              >
                Remove Poll
              </button>
            </>
          )}

          {poll.status === "closed" && reportId ? (
            <>
              <button
                type="button"
                onClick={() =>
                  requestConfirmation({
                    kind: "action",
                    action: "remove_poll",
                    label: "Remove Poll",
                    isDestructive: true,
                  })
                }
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-900 hover:bg-red-100"
              >
                Remove Poll
              </button>
              <button
                type="button"
                onClick={() =>
                  requestConfirmation({
                    kind: "dismiss",
                    label: "Dismiss Report",
                  })
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Dismiss Report
              </button>
            </>
          ) : null}

          <button
            type="button"
            onClick={() =>
              requestConfirmation({
                kind: "action",
                action: "suspend_user",
                label: "Suspend Creator",
                isDestructive: true,
              })
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:border-red-300 hover:bg-red-50"
          >
            Suspend Creator
          </button>
        </div>
      )}
    </div>
  );
}
