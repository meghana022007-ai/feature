"use client";

import React, { Suspense, useEffect } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Header } from "@/components/Header";
import { PageTransition } from "@/components/PageTransition";
import { ScrollProgress } from "@/components/ScrollProgress";
import { CompareFloatingBar } from "@/components/CompareFloatingBar";
import { CartDrawer } from "@/components/CartDrawer";
import { CatalogPreviewBanner } from "@/components/CatalogPreviewBanner";
import { useMotionContext } from "@/providers/MotionProvider";

const GrainOverlay = dynamic(
  () => import("@/components/GrainOverlay").then((m) => m.GrainOverlay),
  { ssr: false }
);
const ClickSpark = dynamic(
  () =>
    import("@/components/reactbits/ClickSpark").then((m) => m.ClickSpark),
  { ssr: false }
);

function ChromeInner() {
  const pathname = usePathname();
  const isAdminRoute = pathname?.startsWith("/admin") ?? false;
  const isCheckoutRoute = pathname?.startsWith("/checkout") ?? false;
  const hideChrome = isAdminRoute || isCheckoutRoute;
  const { setPreloaderDone } = useMotionContext();

  useEffect(() => {
    document.documentElement.classList.remove("has-custom-cursor");
    if (hideChrome) {
      setPreloaderDone(true);
    }
  }, [hideChrome, setPreloaderDone]);

  if (hideChrome) {
    return null;
  }

  return (
    <>
      <PageTransition />
      <ScrollProgress />
      <GrainOverlay />
      <ClickSpark />
      <Header />
      <CompareFloatingBar />
      <CartDrawer />
      <CatalogPreviewBanner />
    </>
  );
}

export function StorefrontChrome() {
  return (
    <Suspense fallback={null}>
      <ChromeInner />
    </Suspense>
  );
}
