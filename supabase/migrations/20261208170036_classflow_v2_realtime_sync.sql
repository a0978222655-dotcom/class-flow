-- Publish RLS-protected workspace tables for existing signed-in devices.
-- Clients retain focus/online/60-second refresh when Realtime is unavailable.
begin;
do $$ declare t text; begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  foreach t in array array['profiles','venues','students','payers','organizations','student_payers','lessons','lesson_attendees','recurrence_rules','receivables','payments','payment_allocations','refunds','expenses','payment_methods','invoices','invoice_items','lesson_change_logs','venue_categories','class_types','expense_categories'] loop
   if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
    execute format('alter publication supabase_realtime add table public.%I',t);
   end if;
  end loop;
 end if;
end $$;
commit;
