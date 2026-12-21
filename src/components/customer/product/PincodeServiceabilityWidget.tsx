"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  MapPinIcon,
  TruckIcon,
  CheckIcon,
  AlertCircleIcon,
} from "@/components/customer/Icons";

const STORAGE_KEY = "dearr_delivery_pincode";
const UNAVAILABLE_FALLBACK_MESSAGE =
  "Unable to verify delivery right now. Please wait a moment and try again after 1 minute.";

interface ServiceabilityData {
  serviceable: boolean;
  deliveryPincode: string;
  estimatedDeliveryDays?: number | string;
  estimatedDeliveryDate?: string;
  estimatedDeliveryText?: string;
  recommendedCourier?: string;
  codAvailable?: boolean;
  message?: string;
}

interface PincodeServiceabilityWidgetProps {
  productWeightKg?: number;
  dispatchLeadDays?: number;
  dispatchTimelineText?: string;
  className?: string;
}

export function PincodeServiceabilityWidget({
  productWeightKg = 0.5,
  dispatchLeadDays,
  dispatchTimelineText,
  className = "",
}: PincodeServiceabilityWidgetProps) {
  const [pincode, setPincode] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ServiceabilityData | null>(null);
  const [unavailableError, setUnavailableError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Check deliverability against live Shiprocket API endpoint
  const checkPincode = useCallback(
    async (code: string) => {
      const clean = code.trim().replace(/\D/g, "");
      if (!/^[1-9][0-9]{5}$/.test(clean)) {
        setError("Please enter a valid 6-digit Indian PIN code (cannot start with 0).");
        setUnavailableError(null);
        setResult(null);
        return;
      }

      setLoading(true);
      setError(null);
      setUnavailableError(null);
      setResult(null);

      try {
        const res = await fetch(
          `/api/shipping/serviceability?pincode=${encodeURIComponent(
            clean
          )}&weight=${encodeURIComponent(productWeightKg)}`,
          { cache: "no-store" }
        );
        const data = await res.json().catch(() => null);

        if (res.status === 503 || data?.code === "SHIPROCKET_UNAVAILABLE") {
          setUnavailableError(data?.error || UNAVAILABLE_FALLBACK_MESSAGE);
          setResult(null);
          return;
        }

        if (res.status === 429) {
          setUnavailableError(
            data?.error || "Too many checks right now. Please wait a moment and try again after 1 minute."
          );
          setResult(null);
          return;
        }

        if (res.ok && data?.ok && typeof data.serviceable === "boolean") {
          setResult(data as ServiceabilityData);
          setError(null);
          setUnavailableError(null);
          try {
            if (data.serviceable) {
              localStorage.setItem(STORAGE_KEY, clean);
            } else if (localStorage.getItem(STORAGE_KEY) === clean) {
              localStorage.removeItem(STORAGE_KEY);
            }
          } catch {
            // Ignore localStorage errors
          }
          return;
        }

        setError(data?.error || "Unable to check serviceability for this PIN code.");
        setResult(null);
      } catch (err) {
        console.error("[Pincode Serviceability Check Error]", err);
        setUnavailableError(UNAVAILABLE_FALLBACK_MESSAGE);
        setResult(null);
      } finally {
        setLoading(false);
      }
    },
    [productWeightKg]
  );

  // Load saved verified PIN code once on mount
  useEffect(() => {
    let isCurrent = true;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch {
      return;
    }
    if (!saved || !/^[1-9][0-9]{5}$/.test(saved)) return;

    const clean = saved;
    fetch(
      `/api/shipping/serviceability?pincode=${encodeURIComponent(
        clean
      )}&weight=${encodeURIComponent(productWeightKg)}`,
      { cache: "no-store" }
    )
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        return { res, data };
      })
      .then(({ res, data }) => {
        if (!isCurrent) return;
        setPincode(clean);
        if (res.status === 503 || res.status === 429 || data?.code === "SHIPROCKET_UNAVAILABLE") {
          setUnavailableError(data?.error || UNAVAILABLE_FALLBACK_MESSAGE);
          setResult(null);
          return;
        }
        if (res.ok && data?.ok && typeof data.serviceable === "boolean") {
          setResult(data as ServiceabilityData);
          if (!data.serviceable) {
            try {
              if (localStorage.getItem(STORAGE_KEY) === clean) {
                localStorage.removeItem(STORAGE_KEY);
              }
            } catch {
              // Ignore
            }
          }
          return;
        }
        setError(data?.error || "Unable to check serviceability for this PIN code.");
      })
      .catch(() => {
        if (!isCurrent) return;
        setPincode(clean);
        setUnavailableError(UNAVAILABLE_FALLBACK_MESSAGE);
      });

    return () => {
      isCurrent = false;
    };
  }, [productWeightKg]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    checkPincode(pincode);
  };

  const handleReset = () => {
    setResult(null);
    setError(null);
    setUnavailableError(null);
    setPincode("");
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const getEstimatedDeliveryDisplay = () => {
    if (result?.estimatedDeliveryText) {
      return result.estimatedDeliveryText;
    }
    const days = Number(result?.estimatedDeliveryDays);
    if (Number.isFinite(days) && days > 0) {
      return `${days} ${days === 1 ? "day" : "days"}`;
    }
    if (result?.estimatedDeliveryDate) {
      return result.estimatedDeliveryDate;
    }
    return null;
  };

  const estimatedDisplay = getEstimatedDeliveryDisplay();

  return (
    <div
      className={`p-4 rounded-2xl border transition-all ${className}`}
      style={{
        background: "var(--color-surface, #ffffff)",
        borderColor: "var(--color-neutral-200, #e5e5e5)",
      }}
    >
      <div className="flex items-center justify-between pb-2 border-b border-neutral-100">
        <span className="text-xs font-bold uppercase tracking-wider text-neutral-800 flex items-center gap-1.5">
          <TruckIcon size={15} className="text-primary" />
          <span>Delivery & Serviceability</span>
        </span>
        {result && (
          <button
            type="button"
            onClick={handleReset}
            className="text-[11px] font-semibold text-neutral-500 hover:text-neutral-900 underline transition cursor-pointer"
          >
            Change
          </button>
        )}
      </div>

      {!result ? (
        <form onSubmit={handleSubmit} className="mt-3 space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <MapPinIcon
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
              />
              <input
                type="text"
                inputMode="numeric"
                value={pincode}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, "").slice(0, 6);
                  setPincode(val);
                  if (error) setError(null);
                  if (unavailableError) setUnavailableError(null);
                }}
                placeholder="Enter 6-digit delivery PIN"
                maxLength={6}
                aria-label="Delivery PIN code"
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-neutral-300 text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={loading || pincode.length !== 6}
              className="h-10 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 disabled:hover:bg-neutral-900 text-white text-xs font-bold transition flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {loading ? (
                <span className="inline-block w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                "Check"
              )}
            </button>
          </div>

          {error && (
            <p
              role="alert"
              className="text-[11px] text-red-600 font-medium flex items-center gap-1 pt-0.5"
            >
              <AlertCircleIcon size={12} className="shrink-0" />
              <span>{error}</span>
            </p>
          )}

          {unavailableError && (
            <div
              role="status"
              aria-live="polite"
              className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1.5"
            >
              <p className="text-[11px] font-semibold flex items-start gap-1.5">
                <AlertCircleIcon size={13} className="text-amber-600 shrink-0 mt-0.5" />
                <span>{unavailableError}</span>
              </p>
              <button
                type="button"
                onClick={() => checkPincode(pincode)}
                disabled={loading || pincode.length !== 6}
                className="text-[11px] font-bold text-amber-900 underline hover:text-amber-950 disabled:opacity-50 cursor-pointer"
              >
                Try Again
              </button>
            </div>
          )}

          <p className="text-[11px] text-neutral-400 flex items-center gap-1">
            <span>Enter your PIN code to check live delivery availability and estimated days.</span>
          </p>
        </form>
      ) : (
        <div className="mt-3 space-y-2">
          {result.serviceable ? (
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-emerald-800 font-bold">
                  <span className="w-4 h-4 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
                    <CheckIcon size={11} />
                  </span>
                  <span>Deliverable to {result.deliveryPincode}</span>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Deliverable
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-neutral-50/80 border border-neutral-100 text-neutral-700 space-y-1">
                {estimatedDisplay && (
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-neutral-500">Estimated Delivery:</span>
                    <span className="font-bold text-neutral-900 text-right">
                      {estimatedDisplay}
                    </span>
                  </div>
                )}
                {result.recommendedCourier && (
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-neutral-500">Courier Partner:</span>
                    <span className="font-semibold text-neutral-800 text-right">
                      {result.recommendedCourier}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-neutral-500">Dispatch Speed:</span>
                  <span className="font-semibold text-emerald-700 text-right">
                    {dispatchTimelineText ||
                      (dispatchLeadDays
                        ? `Ships in ${dispatchLeadDays} business days`
                        : "Dispatched in 2–3 business days")}
                  </span>
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-3 text-[11px] text-neutral-500 pt-1">
                {typeof result.codAvailable === "boolean" && (
                  <>
                    <span className="flex items-center gap-1">
                      <span
                        className={`font-bold ${
                          result.codAvailable ? "text-emerald-600" : "text-neutral-400"
                        }`}
                      >
                        {result.codAvailable ? "✓" : "•"}
                      </span>
                      {result.codAvailable ? "COD Available" : "Prepaid Only"}
                    </span>
                    <span className="text-neutral-300">•</span>
                  </>
                )}
                <span className="flex items-center gap-1">
                  <span className="text-emerald-600 font-bold">✓</span> Real-Time Tracking
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5 text-xs" role="alert">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 font-bold text-red-700">
                  <AlertCircleIcon size={14} className="text-red-600 shrink-0" />
                  <span>Not deliverable to {result.deliveryPincode}</span>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                  Not Deliverable
                </span>
              </div>
              <p className="text-[11px] text-neutral-600 leading-relaxed">
                {result.message ||
                  "Delivery is currently not available to this PIN code. Please enter a different PIN code."}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
