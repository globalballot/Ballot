"use client";

import { useEffect, useRef } from "react";
import { AlertCircle, ShieldCheck } from "lucide-react";

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileRenderOptions {
  sitekey: string;
  action?: string;
  theme?: "light" | "dark" | "auto";
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: (errorCode?: string) => void;
}

interface TurnstileGlobal {
  render: (
    container: HTMLElement,
    options: TurnstileRenderOptions
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileGlobal;
  }
}

let turnstileScriptPromise: Promise<TurnstileGlobal> | null = null;

function loadTurnstileScript(): Promise<TurnstileGlobal> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Turnstile can only load in browser."));
  }

  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }

  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise<TurnstileGlobal>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`
    );

    const handleReady = () => {
      if (window.turnstile) {
        resolve(window.turnstile);
      } else {
        turnstileScriptPromise = null;
        reject(new Error("Turnstile API did not initialize."));
      }
    };

    const handleFail = () => {
      turnstileScriptPromise = null;
      reject(new Error("Failed to load Cloudflare Turnstile script."));
    };

    if (existing) {
      if (window.turnstile) {
        resolve(window.turnstile);
        return;
      }
      existing.addEventListener("load", handleReady, { once: true });
      existing.addEventListener("error", handleFail, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", handleReady, { once: true });
    script.addEventListener("error", handleFail, { once: true });
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

type TurnstileWidgetProps = {
  action?: string;
  onToken?: (token: string) => void;
  onExpire?: () => void;
  onError?: (errorCode?: string) => void;
  resetSignal?: number;
};

export function TurnstileWidget({
  action = "auth",
  onToken,
  onExpire,
  onError,
  resetSignal = 0,
}: TurnstileWidgetProps) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";
  const isProd = process.env.NODE_ENV === "production";

  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const onExpireRef = useRef(onExpire);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onTokenRef.current = onToken;
    onExpireRef.current = onExpire;
    onErrorRef.current = onError;
  }, [onToken, onExpire, onError]);

  useEffect(() => {
    if (!siteKey) {
      if (!isProd) {
        onTokenRef.current?.("dev-bypass-token");
      } else {
        onErrorRef.current?.("missing_site_key");
      }
      return;
    }

    let cancelled = false;

    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return;

        containerRef.current.innerHTML = "";
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme: "light",
          callback: (token) => {
            onTokenRef.current?.(token);
          },
          "expired-callback": () => {
            onExpireRef.current?.();
          },
          "error-callback": (errorCode) => {
            onErrorRef.current?.(errorCode);
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          onErrorRef.current?.("script_load_failed");
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore cleanup errors if DOM already detached
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action, isProd]);

  useEffect(() => {
    if (resetSignal === 0) return;

    if (!siteKey) {
      if (!isProd) {
        onTokenRef.current?.("dev-bypass-token");
      }
      return;
    }

    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset failures
      }
    }
  }, [resetSignal, siteKey, isProd]);

  if (!siteKey) {
    if (isProd) {
      return (
        <div
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
          role="alert"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-medium">Bot verification unavailable</p>
            <p className="mt-0.5">
              Turnstile site key is not configured for production.
            </p>
          </div>
        </div>
      );
    }

    return (
      <div
        className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600"
        role="status"
      >
        <ShieldCheck
          className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"
          aria-hidden="true"
        />
        <div>
          <p className="font-medium text-slate-700">
            Bot protection (dev bypass mode)
          </p>
          <p className="mt-0.5 text-slate-600">
            Cloudflare Turnstile is bypassed in development because{" "}
            <code className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[11px]">
              NEXT_PUBLIC_TURNSTILE_SITE_KEY
            </code>{" "}
            is unset.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div
        ref={containerRef}
        className="min-h-[65px]"
        aria-label="Cloudflare Turnstile human verification"
      />
    </div>
  );
}
