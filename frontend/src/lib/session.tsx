"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { api, ApiError, getStoredPropertyId, setStoredPropertyId } from "./api";
import type { Me, PropertySummary } from "./types";

interface SessionValue {
  me: Me;
  property: PropertySummary | null;
  propertyId: string | null;
  setPropertyId: (id: string) => void;
  hasOrgPermission: (perm: string) => boolean;
  refreshMe: () => Promise<unknown>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}

export function SessionProvider({
  children,
  fallback,
}: {
  children: React.ReactNode;
  fallback: React.ReactNode;
}) {
  const router = useRouter();
  const { data: me, error, mutate } = useSWR<Me>("/auth/me", (p: string) => api<Me>(p), {
    revalidateOnFocus: false,
  });
  const [selected, setSelected] = useState<string | null>(() => getStoredPropertyId());

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) {
      router.replace(`/sign-in?next=${encodeURIComponent(window.location.pathname)}`);
    }
  }, [error, router]);

  // The selected property must be one the user can access; otherwise fall back to the first.
  const propertyId = useMemo(() => {
    if (!me) return null;
    return me.properties.find((p) => p.id === selected)?.id ?? me.properties[0]?.id ?? null;
  }, [me, selected]);

  useEffect(() => {
    if (propertyId && propertyId !== getStoredPropertyId()) setStoredPropertyId(propertyId);
  }, [propertyId]);

  const setPropertyId = useCallback((id: string) => {
    setStoredPropertyId(id);
    setSelected(id);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      window.localStorage.removeItem("hs_property");
      router.replace("/sign-in");
    }
  }, [router]);

  const value = useMemo<SessionValue | null>(() => {
    if (!me) return null;
    return {
      me,
      propertyId,
      property: me.properties.find((p) => p.id === propertyId) ?? null,
      setPropertyId,
      hasOrgPermission: (perm) => me.org_permissions.includes(perm),
      refreshMe: () => mutate(),
      signOut,
    };
  }, [me, propertyId, setPropertyId, mutate, signOut]);

  if (!value || (me && me.properties.length > 0 && !propertyId)) return <>{fallback}</>;
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** SWR key for a property-scoped endpoint; null pauses fetching until a property is chosen. */
export function usePropertyKey(path: string | null): [string, string] | null {
  const { propertyId } = useSession();
  return path && propertyId ? [path, propertyId] : null;
}
