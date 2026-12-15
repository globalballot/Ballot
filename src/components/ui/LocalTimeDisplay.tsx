"use client";

import { useSyncExternalStore } from "react";

type LocalTimeDisplayProps = {
  utcIso: string;
  label?: string;
  showCountdown?: boolean;
  className?: string;
};

const emptySubscribe = () => () => {};

let cachedClockNow = Date.now();
const clockListeners = new Set<() => void>();
let clockTimer: number | null = null;

function subscribeClock(callback: () => void) {
  clockListeners.add(callback);
  if (clockTimer === null) {
    cachedClockNow = Date.now();
    clockTimer = window.setInterval(() => {
      cachedClockNow = Date.now();
      clockListeners.forEach((listener) => listener());
    }, 30_000);
  }

  return () => {
    clockListeners.delete(callback);
    if (clockListeners.size === 0 && clockTimer !== null) {
      window.clearInterval(clockTimer);
      clockTimer = null;
    }
  };
}

function getClockNow(): number {
  return cachedClockNow;
}

function getServerClock(): number | null {
  return null;
}

function formatUtcFallback(date: Date): string {
  const formatted = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date);
  return `${formatted} UTC`;
}

function formatLocalWithTz(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

function formatRemaining(targetMs: number, nowMs: number): string {
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return "Closing window elapsed";
  }

  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `${days}d ${hours}h remaining`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m remaining`;
  }
  return `${Math.max(minutes, 1)}m remaining`;
}

export function LocalTimeDisplay({
  utcIso,
  label,
  showCountdown = false,
  className = "",
}: LocalTimeDisplayProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const nowMs = useSyncExternalStore(
    subscribeClock,
    getClockNow,
    getServerClock
  );

  const parsedDate = new Date(utcIso);
  if (Number.isNaN(parsedDate.getTime())) {
    return (
      <span className={className}>
        {label ? `${label}: ` : ""}Invalid date
      </span>
    );
  }

  const displayText = isClient
    ? formatLocalWithTz(parsedDate)
    : formatUtcFallback(parsedDate);

  const countdownText =
    showCountdown && nowMs !== null
      ? formatRemaining(parsedDate.getTime(), nowMs)
      : null;

  return (
    <span className={className}>
      {label ? <span>{label}: </span> : null}
      <time dateTime={parsedDate.toISOString()}>{displayText}</time>
      {countdownText ? (
        <span className="ml-2 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">
          {countdownText}
        </span>
      ) : null}
    </span>
  );
}