"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Registers public/sw.js (production only — in development it would serve
 * stale pages while editing). On the login page it throws away the saved
 * pages, which hold the previous account's figures.
 */
export function ServiceWorker() {
  const pathname = usePathname();

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // No offline support then; the app works as before.
    });
  }, []);

  useEffect(() => {
    if (pathname === "/login" && "caches" in window) {
      void caches.delete("volt-pages-v1");
    }
  }, [pathname]);

  return null;
}
