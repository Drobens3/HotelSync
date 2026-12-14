# Google sign-in configuration checklist (owner performs these steps)

Source: https://supabase.com/docs/guides/auth/social-sign-in/auth-google (retrieved 2026-12-14). Never paste secrets into chat or commit them.

1. Supabase Dashboard → Authentication → Sign In / Providers → Google: note the **Callback URL** shown (`https://<project-ref>.supabase.co/auth/v1/callback`; the exact URL must be copied from the dashboard).
2. Google Cloud Console → APIs & Services → OAuth consent screen: app name "HotelSync", support email, scopes `openid`, `email`, `profile`.
3. Google Cloud → Credentials → Create OAuth client ID → *Web application*:
   - Authorized JavaScript origins: the Netlify production URL (and `http://localhost:5173` for local dev).
   - Authorized redirect URIs: the Supabase callback URL from step 1.
4. Copy the Google **Client ID** and **Client secret** into the Supabase Google provider settings (stored by Supabase, not in this repository or Netlify).
5. Supabase → Authentication → URL Configuration: Site URL = Netlify production URL; Redirect URLs = production URL + deploy-preview pattern (e.g. `https://**--<site-name>.netlify.app/**`).
6. App code: `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/auth/callback` } })`, then `exchangeCodeForSession(code)` on the callback route (PKCE).
7. Verify: sign in with a Google test account → a `profiles` row is created with `platform_role = 'user'`.

Status: **not executed** — requires the owner's Google Cloud and Supabase accounts (Phase 3).
