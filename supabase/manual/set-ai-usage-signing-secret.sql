-- =====================================================================================
-- HotelSync: store the AI usage signing secret in Supabase Vault (encrypted at rest).
-- Run ONLY by the project owner, in the Supabase SQL Editor. Never commit the real value, never paste it in chat.
--
-- 1) Generate a random secret of at least 32 characters on your own computer, for example:
--      openssl rand -hex 32
-- 2) Set the SAME value as the Netlify environment variable AI_USAGE_SIGNING_SECRET (Project configuration >
--    Environment variables; mark it secret), and paste it into v_secret below (the only line you edit).
-- 3) Run the whole script. Expected: NOTICE "ai_usage_signing_secret stored". Then clear the value from the
--    editor tab, and do NOT save this query as a snippet; delete it from saved snippets/query history if the
--    editor kept it (Vera F6). Alternative: create a secret named ai_usage_signing_secret in the dashboard's
--    Vault page instead of running this script. Re-running replaces the stored value (rotate the Netlify
--    variable at the same time).
-- Without this secret, usage recording fails closed and the Functions refuse to call Claude.
-- =====================================================================================
do $$
declare
  v_secret constant text := 'CHANGE-ME';   -- <== EDIT THIS LINE ONLY (same value as AI_USAGE_SIGNING_SECRET)
  v_id uuid;
begin
  if v_secret = 'CHANGE-ME' or char_length(v_secret) < 32 then
    raise exception 'set-ai-usage-signing-secret: paste a random secret of at least 32 characters first';
  end if;
  select id into v_id from vault.secrets where name = 'ai_usage_signing_secret';
  if v_id is null then
    perform vault.create_secret(v_secret, 'ai_usage_signing_secret', 'HMAC key for HotelSync AI usage records');
  else
    perform vault.update_secret(v_id, v_secret);
  end if;
  raise notice 'ai_usage_signing_secret stored';
end $$;
