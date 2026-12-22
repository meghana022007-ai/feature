"use client";

import React, { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CatalogPreviewToggle() {
  const [available, setAvailable] = useState(false);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    let cancelled = false;
    fetch("/api/admin/preview", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { available?: boolean; active?: boolean } | null) => {
        if (!cancelled && data?.available) {
          setAvailable(true);
          setActive(Boolean(data.active));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (process.env.NODE_ENV === "production" || !available) return null;

  async function toggle() {
    setBusy(true);
    try {
      const next = !active;
      const r = await fetch("/api/admin/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      if (r.ok) {
        const d = (await r.json()) as { active?: boolean };
        setActive(Boolean(d.active));
        if (d.active) {
          window.open("/collections/racquets", "_blank", "noopener,noreferrer");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      variant={active ? "accent" : "outline"}
      size="sm"
      disabled={busy}
      onClick={toggle}
      title="Dev-only authenticated draft preview on customer storefront"
    >
      {active ? (
        <>
          <EyeOff className="w-4 h-4" strokeWidth={1.75} />
          Exit Preview
        </>
      ) : (
        <>
          <Eye className="w-4 h-4" strokeWidth={1.75} />
          Preview Drafts
        </>
      )}
    </Button>
  );
}
