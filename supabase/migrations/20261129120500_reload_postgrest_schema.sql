-- Reload PostgREST schema cache so newly added columns/tables are immediately visible via Supabase API
NOTIFY pgrst, 'reload schema';
