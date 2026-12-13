alter table public.payments drop constraint payments_method_check, add constraint payments_method_check check (method in ('cash','transfer','other','line_pay'));
