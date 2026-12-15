"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CalendarClock, Lock, Plus, Trash2 } from "lucide-react";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { createPollSchema } from "@/lib/validators/poll";
import type { CategoryRecord, PollType } from "@/types/poll";

type DurationPreset = "24h" | "3d" | "7d" | "30d" | "custom";

const DURATION_OPTIONS: Array<{
  value: DurationPreset;
  label: string;
  hours?: number;
}> = [
  { value: "24h", label: "24 hours", hours: 24 },
  { value: "3d", label: "3 days", hours: 72 },
  { value: "7d", label: "7 days", hours: 168 },
  { value: "30d", label: "30 days", hours: 720 },
  { value: "custom", label: "Custom date & time" },
];

type CreatePollFormProps = {
  categories: CategoryRecord[];
  isSupabaseConfigured: boolean;
};

type ApiErrorPayload = {
  error?: {
    code?: string;
    message?: string;
    fieldErrors?: Record<string, string[]>;
  };
  pollId?: string;
  slug?: string;
};

export function CreatePollForm({
  categories,
  isSupabaseConfigured,
}: CreatePollFormProps) {
  const router = useRouter();

  const [question, setQuestion] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState<number>(
    categories[0]?.id ?? 0
  );
  const [pollType, setPollType] = useState<PollType>("single_choice");
  const [maxChoices, setMaxChoices] = useState<number>(2);
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [durationPreset, setDurationPreset] = useState<DurationPreset>("7d");
  const [customClosesLocal, setCustomClosesLocal] = useState("");

  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isUnverifiedError, setIsUnverifiedError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const effectiveMaxChoices =
    pollType === "single_choice"
      ? 1
      : Math.min(Math.max(maxChoices, 2), Math.max(2, options.length));

  function handleOptionChange(index: number, value: string) {
    setOptions((prev) => prev.map((opt, idx) => (idx === index ? value : opt)));
  }

  function handleAddOption() {
    if (options.length >= 10) return;
    setOptions((prev) => [...prev, ""]);
  }

  function handleRemoveOption(index: number) {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, idx) => idx !== index));
  }

  function resolveClosesAtUtc(): string | null {
    if (durationPreset === "custom") {
      if (!customClosesLocal) return null;
      const parsed = new Date(customClosesLocal);
      if (Number.isNaN(parsed.getTime())) return null;
      return parsed.toISOString();
    }

    const preset = DURATION_OPTIONS.find(
      (item) => item.value === durationPreset
    );
    const hours = preset?.hours ?? 168;
    return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);
    setIsUnverifiedError(false);

    if (!isSupabaseConfigured || categories.length === 0) {
      setFormError(
        "Database categories are not available yet. Verify your Supabase setup and Stage 2 migrations."
      );
      return;
    }

    const closesAtUtc = resolveClosesAtUtc();
    if (!closesAtUtc) {
      setFieldErrors({
        closesAt: "Choose a valid closing date and time in your timezone.",
      });
      return;
    }

    const normalizedOptions = options.map((opt) => opt.trim());
    const payload = {
      question,
      description,
      categoryId,
      pollType,
      maxChoices: effectiveMaxChoices,
      closesAt: closesAtUtc,
      options: normalizedOptions,
    };

    const parsed = createPollSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join(".");
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setFormError("Please review the highlighted poll fields.");
      return;
    }

    if (!turnstileToken) {
      setFormError("Complete the human verification check before publishing.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/polls", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...parsed.data,
          turnstileToken,
        }),
      });

      const result = (await response.json()) as ApiErrorPayload;

      if (!response.ok) {
        if (result.error?.fieldErrors) {
          const nextErrors: Record<string, string> = {};
          for (const [key, messages] of Object.entries(
            result.error.fieldErrors
          )) {
            if (messages[0]) {
              nextErrors[key] = messages[0];
            }
          }
          setFieldErrors(nextErrors);
        }

        if (result.error?.code === "EMAIL_NOT_VERIFIED") {
          setIsUnverifiedError(true);
        }

        setFormError(
          result.error?.message ?? "Unable to create poll. Please try again."
        );
        setTurnstileToken("");
        setTurnstileReset((prev) => prev + 1);
        setIsSubmitting(false);
        return;
      }

      if (result.slug) {
        router.push(`/polls/${result.slug}`);
        router.refresh();
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setFormError("Network error while creating poll. Please try again.");
      setTurnstileToken("");
      setTurnstileReset((prev) => prev + 1);
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div
        className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-xs leading-relaxed text-amber-950"
        role="note"
      >
        <Lock
          className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
          aria-hidden="true"
        />
        <div>
          <p className="font-semibold">Immutable once published</p>
          <p className="mt-0.5">
            Poll questions, options, and closing times are locked permanently
            once published to prevent manipulation.
          </p>
        </div>
      </div>

      {(!isSupabaseConfigured || categories.length === 0) && (
        <div
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-950"
          role="status"
        >
          Supabase categories could not be loaded. Ensure{" "}
          <code className="font-mono">.env.local</code> is configured and Stage
          2 migrations have been applied.
        </div>
      )}

      {formError && (
        <div
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          role="alert"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p>{formError}</p>
            {isUnverifiedError ? (
              <p className="text-xs text-red-800">
                Check your inbox for your Supabase verification link, or{" "}
                <Link
                  href="/login"
                  className="font-medium underline underline-offset-4"
                >
                  sign in again
                </Link>{" "}
                once confirmed.
              </p>
            ) : null}
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
      >
        <fieldset className="space-y-5">
          <legend className="text-lg font-semibold text-slate-900">
            Poll Question &amp; Context
          </legend>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="poll-question"
                className="block text-sm font-medium text-slate-800"
              >
                Poll question
              </label>
              <span className="text-xs tabular-nums text-slate-500">
                {question.trim().length} / 240
              </span>
            </div>
            <input
              id="poll-question"
              name="question"
              type="text"
              required
              maxLength={240}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              aria-invalid={Boolean(fieldErrors.question)}
              aria-describedby={
                fieldErrors.question
                  ? "poll-question-error"
                  : "poll-question-hint"
              }
              placeholder="e.g., Should public AI safety benchmarks publish full evaluation scripts?"
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
            />
            <p id="poll-question-hint" className="mt-1 text-xs text-slate-500">
              10 to 240 characters. Be specific and neutral.
            </p>
            {fieldErrors.question && (
              <p
                id="poll-question-error"
                className="mt-1 text-xs text-red-700"
                role="alert"
              >
                {fieldErrors.question}
              </p>
            )}
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="poll-description"
                className="block text-sm font-medium text-slate-800"
              >
                Context &amp; background (optional)
              </label>
              <span className="text-xs tabular-nums text-slate-500">
                {description.length} / 2000
              </span>
            </div>
            <textarea
              id="poll-description"
              name="description"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby={
                fieldErrors.description ? "poll-description-error" : undefined
              }
              placeholder="Provide neutral background context so global voters share the same baseline."
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
            />
            {fieldErrors.description && (
              <p
                id="poll-description-error"
                className="mt-1 text-xs text-red-700"
                role="alert"
              >
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="poll-category"
              className="block text-sm font-medium text-slate-800"
            >
              Category
            </label>
            <select
              id="poll-category"
              name="categoryId"
              value={categoryId}
              onChange={(event) => setCategoryId(Number(event.target.value))}
              aria-invalid={Boolean(fieldErrors.categoryId)}
              aria-describedby={
                fieldErrors.categoryId ? "poll-category-error" : undefined
              }
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
            >
              {categories.length === 0 ? (
                <option value={0}>No categories available</option>
              ) : (
                categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))
              )}
            </select>
            {fieldErrors.categoryId && (
              <p
                id="poll-category-error"
                className="mt-1 text-xs text-red-700"
                role="alert"
              >
                {fieldErrors.categoryId}
              </p>
            )}
          </div>
        </fieldset>

        <fieldset className="space-y-4 border-t border-slate-100 pt-5">
          <legend className="text-base font-semibold text-slate-900">
            Ballot Rules &amp; Duration
          </legend>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 text-sm transition-colors hover:border-slate-300 has-[:checked]:border-slate-900 has-[:checked]:bg-slate-50">
              <input
                type="radio"
                name="pollType"
                value="single_choice"
                checked={pollType === "single_choice"}
                onChange={() => setPollType("single_choice")}
                className="mt-0.5 h-4 w-4 text-slate-900"
              />
              <span>
                <span className="block font-medium text-slate-900">
                  Single choice
                </span>
                <span className="mt-0.5 block text-xs text-slate-600">
                  Each voter picks 1 option.
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 text-sm transition-colors hover:border-slate-300 has-[:checked]:border-slate-900 has-[:checked]:bg-slate-50">
              <input
                type="radio"
                name="pollType"
                value="multiple_choice"
                checked={pollType === "multiple_choice"}
                onChange={() => setPollType("multiple_choice")}
                className="mt-0.5 h-4 w-4 text-slate-900"
              />
              <span>
                <span className="block font-medium text-slate-900">
                  Multiple choice
                </span>
                <span className="mt-0.5 block text-xs text-slate-600">
                  Each voter can select up to N options.
                </span>
              </span>
            </label>
          </div>

          {pollType === "multiple_choice" && (
            <div className="max-w-xs">
              <label
                htmlFor="poll-max-choices"
                className="block text-sm font-medium text-slate-800"
              >
                Maximum choices per ballot
              </label>
              <input
                id="poll-max-choices"
                name="maxChoices"
                type="number"
                min={2}
                max={Math.min(10, Math.max(2, options.length))}
                value={effectiveMaxChoices}
                onChange={(event) => setMaxChoices(Number(event.target.value))}
                aria-invalid={Boolean(fieldErrors.maxChoices)}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
              />
              {fieldErrors.maxChoices && (
                <p className="mt-1 text-xs text-red-700" role="alert">
                  {fieldErrors.maxChoices}
                </p>
              )}
            </div>
          )}

          <div className="space-y-3">
            <label
              htmlFor="poll-duration"
              className="block text-sm font-medium text-slate-800"
            >
              Closing window
            </label>
            <select
              id="poll-duration"
              name="durationPreset"
              value={durationPreset}
              onChange={(event) =>
                setDurationPreset(event.target.value as DurationPreset)
              }
              className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
            >
              {DURATION_OPTIONS.map((preset) => (
                <option key={preset.value} value={preset.value}>
                  {preset.label}
                </option>
              ))}
            </select>

            {durationPreset === "custom" && (
              <div>
                <label
                  htmlFor="poll-custom-closes-at"
                  className="block text-xs font-medium text-slate-700"
                >
                  Custom closing date &amp; time (your local timezone)
                </label>
                <input
                  id="poll-custom-closes-at"
                  name="customClosesLocal"
                  type="datetime-local"
                  value={customClosesLocal}
                  onChange={(event) => setCustomClosesLocal(event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
                />
              </div>
            )}

            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Must close between 1 hour and 90 days from now; stored in UTC.
              </span>
            </p>
            {fieldErrors.closesAt && (
              <p className="text-xs text-red-700" role="alert">
                {fieldErrors.closesAt}
              </p>
            )}
          </div>
        </fieldset>

        <fieldset className="space-y-3 border-t border-slate-100 pt-5">
          <div className="flex items-center justify-between gap-3">
            <legend className="text-base font-semibold text-slate-900">
              Answer Options ({options.length} / 10)
            </legend>
            <button
              type="button"
              onClick={handleAddOption}
              disabled={options.length >= 10}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add option</span>
            </button>
          </div>
          <p className="text-xs text-slate-600">
            Provide 2 to 10 unique options (1–120 characters each).
          </p>

          <div className="space-y-3">
            {options.map((optValue, index) => {
              const optionError = fieldErrors[`options.${index}`];
              const inputId = `poll-option-${index}`;
              return (
                <div key={inputId}>
                  <label
                    htmlFor={inputId}
                    className="block text-xs font-medium text-slate-700"
                  >
                    Option {index + 1}
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      id={inputId}
                      name={`option_${index}`}
                      type="text"
                      maxLength={120}
                      required
                      value={optValue}
                      onChange={(event) =>
                        handleOptionChange(index, event.target.value)
                      }
                      aria-invalid={Boolean(optionError)}
                      placeholder={`Choice ${index + 1}`}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-2 focus:outline-offset-0 focus:outline-slate-900/20"
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveOption(index)}
                        aria-label={`Remove option ${index + 1}`}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {optionError && (
                    <p className="mt-1 text-xs text-red-700" role="alert">
                      {optionError}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {fieldErrors.options && (
            <p className="text-xs text-red-700" role="alert">
              {fieldErrors.options}
            </p>
          )}
        </fieldset>

        <TurnstileWidget
          action="create_poll"
          onToken={setTurnstileToken}
          onExpire={() => setTurnstileToken("")}
          onError={() => setTurnstileToken("")}
          resetSignal={turnstileReset}
        />

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={isSubmitting || categories.length === 0}
            className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {isSubmitting ? "Publishing poll..." : "Publish Poll"}
          </button>
        </div>
      </form>
    </div>
  );
}
