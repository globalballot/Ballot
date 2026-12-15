"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Flag, X } from "lucide-react";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import {
  REPORT_CATEGORIES,
  reportPollSchema,
  type ReportCategory,
} from "@/lib/validators/moderation";

const CATEGORY_LABELS: Record<ReportCategory, string> = {
  spam: "Spam or commercial promotion",
  harassment: "Harassment or targeted abuse",
  hate_speech: "Hate speech or discrimination",
  illegal_content: "Illegal or harmful content",
  misleading_rules: "Misleading poll rules or options",
  other: "Other policy concern",
};

type ReportPollButtonProps = {
  pollId: string;
  pollSlug: string;
  isAuthenticated: boolean;
};

type ReportApiPayload = {
  status?: string;
  reportId?: string;
  error?: {
    code?: string;
    message?: string;
  };
};

export function ReportPollButton({
  pollId,
  pollSlug,
  isAuthenticated,
}: ReportPollButtonProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [category, setCategory] = useState<ReportCategory>("spam");
  const [reason, setReason] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isReported, setIsReported] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function openModal() {
    setErrorMessage(null);
    setIsOpen(true);
    dialogRef.current?.showModal();
  }

  function closeModal() {
    setIsOpen(false);
    setTurnstileToken("");
    dialogRef.current?.close();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const parsed = reportPollSchema.safeParse({
      pollId,
      category,
      reason,
      turnstileToken,
    });

    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ??
          "Provide a valid report reason (5–500 characters)."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`/api/polls/${pollId}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: parsed.data.category,
          reason: parsed.data.reason,
          turnstileToken: parsed.data.turnstileToken,
        }),
      });

      const payload = (await response.json()) as ReportApiPayload;

      if (!response.ok) {
        setErrorMessage(
          payload.error?.message ?? "Unable to submit report right now."
        );
        setTurnstileToken("");
        setTurnstileReset((prev) => prev + 1);
        setIsSubmitting(false);
        return;
      }

      setIsReported(true);
      setIsSubmitting(false);
    } catch {
      setErrorMessage("Network error while submitting report.");
      setTurnstileToken("");
      setTurnstileReset((prev) => prev + 1);
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
      >
        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{isReported ? "Reported" : "Report poll"}</span>
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="report-dialog-title"
        onCancel={() => {
          setIsOpen(false);
          setTurnstileToken("");
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) {
            closeModal();
          }
        }}
        className="m-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/40"
      >
        <div className="p-6">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2
                id="report-dialog-title"
                className="text-base font-semibold text-slate-900"
              >
                Report poll for moderator review
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Reports queue for human moderation without auto-hiding polls.
              </p>
            </div>
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close report dialog"
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {!isAuthenticated ? (
            <div className="mt-5 space-y-4 text-sm text-slate-700">
              <p className="leading-relaxed">
                Sign in with a verified account to submit a report on this poll.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <Link
                  href={`/login?next=${encodeURIComponent(`/polls/${pollSlug}`)}`}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Sign in to report
                </Link>
              </div>
            </div>
          ) : isReported ? (
            <div className="mt-5 space-y-4">
              <div
                className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-relaxed text-emerald-950"
                role="status"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold">Report submitted</p>
                  <p className="mt-1">
                    Thank you. Moderators will review this report in the
                    moderation queue.
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {errorMessage && (
                <div
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
                  role="alert"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="report-category"
                  className="block text-xs font-medium text-slate-800"
                >
                  Reason category
                </label>
                <select
                  id="report-category"
                  name="category"
                  value={category}
                  onChange={(event) =>
                    setCategory(event.target.value as ReportCategory)
                  }
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
                >
                  {REPORT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="report-reason"
                    className="block text-xs font-medium text-slate-800"
                  >
                    Details for moderators
                  </label>
                  <span className="text-xs tabular-nums text-slate-500">
                    {reason.trim().length} / 470
                  </span>
                </div>
                <textarea
                  id="report-reason"
                  name="reason"
                  rows={3}
                  minLength={5}
                  maxLength={470}
                  required
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Describe the rule violation clearly (5–470 characters)..."
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
                />
              </div>

              {isOpen ? (
                <TurnstileWidget
                  action="report_poll"
                  onToken={setTurnstileToken}
                  onExpire={() => setTurnstileToken("")}
                  onError={() => setTurnstileToken("")}
                  resetSignal={turnstileReset}
                />
              ) : null}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting ? "Submitting..." : "Submit Report"}
                </button>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
