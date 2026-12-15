"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Lock,
} from "lucide-react";
import { LocalTimeDisplay } from "@/components/ui/LocalTimeDisplay";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import type { PollOptionRow, PollStatus, PollType } from "@/types/poll";

type VotingCardProps = {
  pollId: string;
  pollSlug: string;
  pollType: PollType;
  maxChoices: number;
  status: PollStatus;
  closesAt: string;
  options: PollOptionRow[];
  isAuthenticated: boolean;
  initialHasVoted: boolean;
};

type VoteErrorPayload = {
  error?: {
    code?: string;
    message?: string;
  };
};

export function VotingCard({
  pollId,
  pollSlug,
  pollType,
  maxChoices,
  status,
  closesAt,
  options,
  isAuthenticated,
  initialHasVoted,
}: VotingCardProps) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [hasVoted, setHasVoted] = useState(initialHasVoted);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isUnverified, setIsUnverified] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (status === "under_review") {
    return (
      <section className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950">
        <div className="flex items-start gap-3">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <div>
            <h2 className="font-semibold">Voting temporarily paused</h2>
            <p className="mt-1 text-xs leading-relaxed">
              This poll is currently under moderation review. Casting ballots
              and viewing tallies are disabled until moderators complete their
              check.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (hasVoted) {
    return (
      <section className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-950 shadow-xs sm:p-8">
        <div className="flex items-start gap-3">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold">
              Your anonymous ballot has been recorded
            </h2>
            <p className="text-xs leading-relaxed text-emerald-900">
              Results will unlock automatically when this poll closes. Because
              cast ballots are stored separately from voter eligibility, your
              selected option is never linked back to your account.
            </p>
            <div className="pt-1 text-xs font-medium text-emerald-900">
              <LocalTimeDisplay
                utcIso={closesAt}
                label="Closes"
                showCountdown
              />
            </div>
          </div>
        </div>
      </section>
    );
  }

  function handleOptionToggle(optionId: string) {
    setErrorMessage(null);
    if (pollType === "single_choice") {
      setSelectedIds([optionId]);
      return;
    }

    setSelectedIds((prev) => {
      if (prev.includes(optionId)) {
        return prev.filter((id) => id !== optionId);
      }
      if (prev.length >= maxChoices) {
        return prev;
      }
      return [...prev, optionId];
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setIsUnverified(false);

    if (selectedIds.length === 0) {
      setErrorMessage("Select at least one option before submitting.");
      return;
    }

    if (!turnstileToken) {
      setErrorMessage("Complete the human verification check first.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`/api/polls/${pollId}/vote`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          optionIds: selectedIds,
          turnstileToken,
        }),
      });

      const payload = (await response.json()) as VoteErrorPayload;

      if (!response.ok) {
        const code = payload.error?.code;

        if (code === "ALREADY_VOTED") {
          setHasVoted(true);
          router.refresh();
          return;
        }

        if (code === "EMAIL_NOT_VERIFIED") {
          setIsUnverified(true);
        }

        if (code === "POLL_CLOSED") {
          router.refresh();
        }

        setErrorMessage(
          payload.error?.message ?? "Unable to submit ballot. Please try again."
        );
        setTurnstileToken("");
        setTurnstileReset((prev) => prev + 1);
        setIsSubmitting(false);
        return;
      }

      setHasVoted(true);
      setIsSubmitting(false);
      router.refresh();
    } catch {
      setErrorMessage("Network error while recording ballot. Please try again.");
      setTurnstileToken("");
      setTurnstileReset((prev) => prev + 1);
      setIsSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      {!isAuthenticated ? (
        <div className="space-y-5">
          <fieldset disabled className="space-y-3">
            <legend className="text-base font-semibold text-slate-900">
              Ballot Options
            </legend>
            <p className="text-xs text-slate-600">
              {pollType === "multiple_choice"
                ? `Multiple choice · Select up to ${maxChoices} options.`
                : "Single choice · One vote per eligible account."}
            </p>
            <div className="space-y-2.5 pt-1">
              {options.map((option) => (
                <div
                  key={option.id}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-700"
                >
                  <span
                    className={`h-4 w-4 shrink-0 border border-slate-300 bg-white ${
                      pollType === "single_choice" ? "rounded-full" : "rounded"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{option.label}</span>
                </div>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-xs text-slate-700">
              <Lock
                className="mt-0.5 h-4 w-4 shrink-0 text-slate-600"
                aria-hidden="true"
              />
              <p className="leading-relaxed">
                Sign in with a verified account to cast one publicly anonymous
                ballot on this poll.
              </p>
            </div>
            <Link
              href={`/login?next=${encodeURIComponent(`/polls/${pollSlug}`)}`}
              className="inline-flex shrink-0 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Sign in to vote
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {errorMessage && (
            <div
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-900"
              role="alert"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p>{errorMessage}</p>
                {isUnverified ? (
                  <p className="text-xs text-red-800">
                    Confirm your email via the verification link in your inbox,
                    then reload this page.
                  </p>
                ) : null}
              </div>
            </div>
          )}

          <fieldset disabled={isSubmitting} className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <legend className="text-base font-semibold text-slate-900">
                Cast your anonymous ballot
              </legend>
              {pollType === "multiple_choice" && (
                <span className="text-xs font-medium text-slate-600">
                  Selected {selectedIds.length} of {maxChoices} max
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">
              {pollType === "multiple_choice"
                ? `Select 1 to ${maxChoices} options. Once submitted, your ballot cannot be changed.`
                : "Select one option. Once submitted, your ballot cannot be changed."}
            </p>

            <div className="space-y-2.5 pt-1">
              {options.map((option) => {
                const inputId = `vote-option-${option.id}`;
                const isSelected = selectedIds.includes(option.id);
                const isChoiceCapped =
                  pollType === "multiple_choice" &&
                  !isSelected &&
                  selectedIds.length >= maxChoices;

                return (
                  <label
                    key={option.id}
                    htmlFor={inputId}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-colors ${
                      isSelected
                        ? "border-slate-900 bg-slate-50 text-slate-900"
                        : "border-slate-200 text-slate-800 hover:border-slate-300 hover:bg-slate-50"
                    } ${isChoiceCapped ? "cursor-not-allowed opacity-60" : ""}`}
                  >
                    <input
                      id={inputId}
                      name="ballot_choice"
                      type={
                        pollType === "multiple_choice" ? "checkbox" : "radio"
                      }
                      value={option.id}
                      checked={isSelected}
                      disabled={isSubmitting || isChoiceCapped}
                      onChange={() => handleOptionToggle(option.id)}
                      className="h-4 w-4 border-slate-300 text-slate-900 focus:ring-slate-900"
                    />
                    <span>{option.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <TurnstileWidget
            action="cast_vote"
            onToken={setTurnstileToken}
            onExpire={() => setTurnstileToken("")}
            onError={() => setTurnstileToken("")}
            resetSignal={turnstileReset}
          />

          <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              Eligibility is checked once; your choice is never tied to your
              account.
            </p>
            <button
              type="submit"
              disabled={isSubmitting || selectedIds.length === 0}
              className="inline-flex shrink-0 items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              {isSubmitting ? "Recording ballot..." : "Submit Anonymous Ballot"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
