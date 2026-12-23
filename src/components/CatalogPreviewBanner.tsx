"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, X } from "lucide-react";

type PreviewMode = "env" | "admin" | null;

export function CatalogPreviewBanner() {
  const [mode, setMode] = useState<PreviewMode>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    let cancelled = false;
    fetch("/api/preview/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { active?: boolean; mode?: PreviewMode } | null) => {
        if (!cancelled && data?.active && (data.mode === "env" || data.mode === "admin")) {
          setMode(data.mode);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (process.env.NODE_ENV === "production" || !mode) return null;

  async function handleExit() {
    setBusy(true);
    try {
      await fetch("/api/admin/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: false }),
      });
      setMode(null);
      window.location.reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="status"
      aria-label="Draft catalogue preview active"
      className="fixed bottom-4 left-4 z-[90] flex items-center gap-3 rounded-full border border-[#D4ED91]/50 bg-[#111513]/95 px-4 py-2 text-xs text-white shadow-xl backdrop-blur-md"
    >
      <Eye className="h-3.5 w-3.5 text-[#D4ED91] shrink-0" strokeWidth={2} />
      <span className="font-medium tracking-tight">
        Dev Draft Preview{" "}
        <span className="text-white/60">
          · Physical stock shown · Reference images are dev-only (pending commercial rights) · Non-purchasable · Noindex
        </span>
      </span>
      <Link
        href="/admin/products"
        className="underline decoration-white/40 underline-offset-2 text-[#D4ED91] hover:text-white transition-colors"
      >
        Admin
      </Link>
      {mode === "admin" ? (
        <button
          type="button"
          onClick={handleExit}
          disabled={busy}
          className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-white/20 transition-colors disabled:opacity-50"
        >
          <X className="h-3 w-3" />
          Exit
        </button>
      ) : null}
    </div>
  );
}
