import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { clearPwaCaches } from "../pwa/register";
import { fetchMemberships, fetchProfile, fetchProperties } from "./data";
import type { Membership, Profile, Property } from "./types";

export interface AuthState {
  /** true until the first auth event AND (when signed in) the profile/memberships load finished */
  loading: boolean;
  /** set when loading profile/memberships failed; guards must NOT treat this as "no membership" */
  loadError: string | null;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  memberships: Membership[];
  /** properties of every organization the user belongs to (RLS-filtered) */
  allProperties: Property[];
  selectedOrg: Membership | null;
  /** properties of the selected organization */
  properties: Property[];
  selectedProperty: Property | null;
  isSuperAdmin: boolean;
  selectOrg(orgId: string): void;
  selectProperty(propertyId: string): void;
  refresh(): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

interface Selection {
  orgId?: string;
  propertyId?: string;
}
const selKey = (uid: string) => `hs.selection.${uid}`;

function readSelection(uid: string): Selection {
  try {
    const v = JSON.parse(localStorage.getItem(selKey(uid)) ?? "{}") as unknown;
    return typeof v === "object" && v !== null ? (v as Selection) : {};
  } catch {
    return {};
  }
}

/** Validate a stored selection against what the user can really access (never trust localStorage). */
export function resolveSelection(sel: Selection, memberships: Membership[], properties: Property[]) {
  const org = memberships.find((m) => m.organization_id === sel.orgId) ?? memberships[0] ?? null;
  const orgProps = org ? properties.filter((p) => p.organization_id === org.organization_id) : [];
  const property = orgProps.find((p) => p.id === sel.propertyId) ?? orgProps[0] ?? null;
  return { org, orgProps, property };
}

interface Account {
  profile: Profile | null;
  memberships: Membership[];
  properties: Property[];
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sel, setSel] = useState<Selection>({});

  // Session state comes only from onAuthStateChange (INITIAL_SESSION fires on subscribe).
  // Do not call other supabase APIs inside this callback (deadlock risk): state only.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setInitialized(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId) {
      setAccount(null);
      setLoadError(null);
      return;
    }
    let cancelled = false;
    setLoadError(null);
    setSel(readSelection(userId));
    Promise.all([fetchProfile(userId), fetchMemberships(userId), fetchProperties()])
      .then(([profile, memberships, properties]) => {
        if (!cancelled) setAccount({ profile, memberships, properties });
      })
      .catch(() => {
        if (!cancelled) setLoadError("We could not load your account. Check your connection and try again.");
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const [profile, memberships, properties] = await Promise.all([fetchProfile(userId), fetchMemberships(userId), fetchProperties()]);
    setAccount({ profile, memberships, properties });
    setLoadError(null);
  }, [userId]);

  const value = useMemo<AuthState>(() => {
    const memberships = account?.memberships ?? [];
    const allProperties = account?.properties ?? [];
    const { org, orgProps, property } = resolveSelection(sel, memberships, allProperties);
    const persist = (next: Selection) => {
      setSel(next);
      if (userId) localStorage.setItem(selKey(userId), JSON.stringify(next));
    };
    return {
      loading: !initialized || (Boolean(userId) && !account && !loadError),
      loadError,
      session,
      user: session?.user ?? null,
      profile: account?.profile ?? null,
      memberships,
      allProperties,
      selectedOrg: org,
      properties: orgProps,
      selectedProperty: property,
      isSuperAdmin: account?.profile?.platform_role === "super_admin",
      selectOrg: (orgId) => {
        const r = resolveSelection({ orgId }, memberships, allProperties);
        persist({ orgId: r.org?.organization_id, propertyId: r.property?.id });
      },
      selectProperty: (propertyId) => persist({ orgId: org?.organization_id, propertyId }),
      refresh,
      signOut: async () => {
        await supabase.auth.signOut();
        await clearPwaCaches().catch(() => undefined); // never leave authenticated pages in the SW cache
      },
    };
  }, [initialized, session, account, loadError, sel, userId, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
