# Password auth and Google sign-in

**Official source(s):**
- https://supabase.com/docs/guides/auth/passwords.md
- https://supabase.com/docs/guides/auth/social-sign-in/auth-google.md
- https://supabase.com/docs/guides/auth/redirect-urls.md
- https://supabase.com/docs/guides/auth/sessions/pkce-flow.md

**Date retrieved:** 2026-12-14  
**Prepared for:** Sage (`supabase-auth-engineer`)

## Relevant technical information

- `signUp({email, password, options:{emailRedirectTo}})`, `signInWithPassword`, `resetPasswordForEmail(email,{redirectTo})`, `updateUser({password})`, `signInWithOAuth({provider:'google', options:{redirectTo}})`, `exchangeCodeForSession(code)`.
- PKCE code: valid 5 minutes, single use, same browser.
- Redirect URL allow-list supports `*`, `**`, `?`; docs example for Netlify previews: `https://**--my_org.netlify.app/**`.
- Google: OAuth client in Google Cloud; authorized redirect URI = Supabase callback shown in the dashboard (local: http://127.0.0.1:54321/auth/v1/callback).

## Implementation guidance for HotelSync

- Set Site URL to the Netlify production URL; add preview pattern.

## Known limitations

- Built-in email sender limited to 2 emails/hour on Free — configure SMTP for real use.
