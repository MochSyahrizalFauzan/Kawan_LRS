"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Language } from "@kawan-lrs/shared";
import { DEFAULT_LANGUAGE, LANGUAGE_STORAGE_KEY, parseLanguage } from "@/lib/i18n";

export interface PublicPortalContextValue {
  readonly lang: Language;
  readonly setLang: (next: Language) => void;
  readonly qrCode: string | null;
  readonly visitCode: string | null;
  readonly lockedCategoryParam: "A" | "B" | "C" | null;
  readonly buildPublicHref: (targetPath: string, extraParams?: Record<string, string | null | undefined>) => string;
}

const PublicPortalContext = createContext<PublicPortalContextValue | null>(null);

function parseCategoryParam(raw: string | null): "A" | "B" | "C" | null {
  if (raw === "A" || raw === "B" || raw === "C") return raw;
  return null;
}

export function PublicPortalProvider({ children }: { readonly children: ReactNode }) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const queryLang = searchParams.get("lang");
  const qrCode = searchParams.get("qr")?.trim() || null;
  const visitCode = searchParams.get("visit")?.trim() || null;
  const lockedCategoryParam = parseCategoryParam(searchParams.get("kategori"));

  const [storedLang, setStoredLang] = useState<Language>(DEFAULT_LANGUAGE);

  useEffect(() => {
    if (queryLang === "id" || queryLang === "en") {
      try {
        window.localStorage.setItem(LANGUAGE_STORAGE_KEY, queryLang);
      } catch {
        // Ignore storage restrictions
      }
      return;
    }

    try {
      const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved === "id" || saved === "en") {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setStoredLang(saved);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [queryLang]);

  const lang: Language =
    queryLang === "id" || queryLang === "en" ? queryLang : storedLang;

  const setLang = useCallback(
    (next: Language) => {
      const clean = parseLanguage(next);
      setStoredLang(clean);
      try {
        window.localStorage.setItem(LANGUAGE_STORAGE_KEY, clean);
      } catch {
        // Ignore storage restrictions
      }
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.set("lang", clean);
      const qs = nextParams.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const buildPublicHref = useCallback(
    (targetPath: string, extraParams?: Record<string, string | null | undefined>): string => {
      const params = new URLSearchParams();
      if (qrCode) params.set("qr", qrCode);
      if (visitCode) params.set("visit", visitCode);
      if (lockedCategoryParam) params.set("kategori", lockedCategoryParam);
      if (lang === "en") params.set("lang", "en");

      if (extraParams) {
        for (const [k, v] of Object.entries(extraParams)) {
          if (v === null || v === undefined || v === "") {
            params.delete(k);
          } else {
            params.set(k, v);
          }
        }
      }

      const qs = params.toString();
      return qs ? `${targetPath}?${qs}` : targetPath;
    },
    [qrCode, visitCode, lockedCategoryParam, lang],
  );

  const value = useMemo<PublicPortalContextValue>(
    () => ({
      lang,
      setLang,
      qrCode,
      visitCode,
      lockedCategoryParam,
      buildPublicHref,
    }),
    [lang, setLang, qrCode, visitCode, lockedCategoryParam, buildPublicHref],
  );

  return <PublicPortalContext.Provider value={value}>{children}</PublicPortalContext.Provider>;
}

export function usePublicPortal(): PublicPortalContextValue {
  const ctx = useContext(PublicPortalContext);
  if (!ctx) {
    throw new Error("usePublicPortal must be used inside PublicPortalProvider");
  }
  return ctx;
}
