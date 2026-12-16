-- Users may only set their own name and colour. `widget` (which account the
-- Home Screen widget shows) and `firebase_uid` are set by the project owner.
revoke insert, update on public.profiles from authenticated, anon;
grant insert (id, display_name, email, color) on public.profiles to authenticated;
grant update (display_name, color) on public.profiles to authenticated;
