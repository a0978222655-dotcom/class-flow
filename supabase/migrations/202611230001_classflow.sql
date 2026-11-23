-- ClassFlow V1. All monetary fields are integer TWD cents (bigint).
begin;
revoke create on schema public from public,anon,authenticated;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create domain public.money_cents as bigint check (value between 0 and 100000000000);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  phone text not null default '' check (length(phone)<=100), default_rate money_cents not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.payers (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check(length(trim(name)) between 1 and 100), kind text not null check(kind in ('person','organization')),
  contact text not null default '' check(length(contact)<=500), notes text not null default '' check(length(notes)<=4000), archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id)
);
create table public.organizations (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check(length(trim(name)) between 1 and 100), contact text not null default '' check(length(contact)<=500), notes text not null default '' check(length(notes)<=4000),
  payer_id uuid, archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id),
  foreign key(payer_id,user_id) references public.payers(id,user_id)
);
create table public.venues (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check(length(trim(name)) between 1 and 100), kind text not null check(kind in ('community','center','studio','other')),
  city text not null default '' check(length(city)<=100), address text not null default '' check(length(address)<=500), contact text not null default '' check(length(contact)<=100),
  phone text not null default '' check(length(phone)<=100), notes text not null default '' check(length(notes)<=4000), color text not null default '#3478f6' check(color ~ '^#[0-9a-fA-F]{6}$'), archived boolean not null default false,
  default_rate money_cents not null default 0, default_session_rate money_cents not null default 0, default_minutes integer not null default 60 check(default_minutes between 1 and 1440),
  billing text not null default 'hourly' check(billing in ('hourly','session','person','organization')), payer_id uuid, organization_id uuid,
  rent money_cents not null default 0, commission_bps integer not null default 0 check(commission_bps between 0 and 10000), collection text not null default 'self' check(collection in ('self','agency')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id),
  foreign key(payer_id,user_id) references public.payers(id,user_id), foreign key(organization_id,user_id) references public.organizations(id,user_id)
);
create table public.students (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check(length(trim(name)) between 1 and 100), phone text not null default '' check(length(phone)<=100), line text not null default '' check(length(line)<=100),
  category text not null default '' check(length(category)<=100), default_rate money_cents not null default 0, venue_id uuid, notes text not null default '' check(length(notes)<=4000), archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id), foreign key(venue_id,user_id) references public.venues(id,user_id)
);
create table public.student_payers (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id), student_id uuid not null, payer_id uuid not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id), unique(student_id,payer_id),
  foreign key(student_id,user_id) references public.students(id,user_id), foreign key(payer_id,user_id) references public.payers(id,user_id)
);
create table public.recurrence_rules (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users(id), weekdays integer[] not null, until_date date not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id),
  check(cardinality(weekdays) between 1 and 7 and weekdays <@ array[0,1,2,3,4,5,6])
);
create table public.lessons (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check(length(trim(name)) between 1 and 100), category text not null default '' check(length(category)<=100), kind text not null default 'individual' check(kind in ('individual','group','organization')),
  venue_id uuid, payer_id uuid, organization_id uuid, temporary_client text not null default '' check(length(temporary_client)<=100),
  starts_at timestamptz not null, ends_at timestamptz not null, status text not null default 'scheduled' check(status in ('scheduled','completed','cancelled','rescheduled')),
  completed_at timestamptz, cancelled_at timestamptz, billing text not null default 'session' check(billing in ('hourly','session','person','organization')),
  unit_price money_cents not null default 0, headcount integer not null default 1 check(headcount between 0 and 10000), use_attendance boolean not null default false,
  collection text not null default 'self' check(collection in ('self','agency')), rent money_cents not null default 0, commission_bps integer not null default 0 check(commission_bps between 0 and 10000), other_cost money_cents not null default 0,
  gross money_cents not null default 0, teacher_due money_cents not null default 0, commission money_cents not null default 0, cash_cost money_cents not null default 0,
  cancellation_fee money_cents not null default 0, waived boolean not null default false, notes text not null default '' check(length(notes)<=4000), recurrence_id uuid,
  version integer not null default 1, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id),
  unique(recurrence_id,starts_at), check(ends_at>starts_at and ends_at<=starts_at+interval '24 hours'),
  check(date_trunc('minute',starts_at)=starts_at and date_trunc('minute',ends_at)=ends_at),
  foreign key(venue_id,user_id) references public.venues(id,user_id), foreign key(payer_id,user_id) references public.payers(id,user_id),
  foreign key(organization_id,user_id) references public.organizations(id,user_id), foreign key(recurrence_id,user_id) references public.recurrence_rules(id,user_id)
);
create table public.lesson_attendees (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id), lesson_id uuid not null, student_id uuid not null,
  attendance text not null default 'pending' check(attendance in ('pending','present','absent')), billable boolean not null default true, archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id), unique(lesson_id,student_id),
  foreign key(lesson_id,user_id) references public.lessons(id,user_id), foreign key(student_id,user_id) references public.students(id,user_id)
);
create table public.receivables (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id), lesson_id uuid not null unique, payer_id uuid,
  amount money_cents not null, recognized_on date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id),
  foreign key(lesson_id,user_id) references public.lessons(id,user_id), foreign key(payer_id,user_id) references public.payers(id,user_id)
);
create table public.payment_methods (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id),
  bank_name text not null check(length(trim(bank_name)) between 1 and 100), bank_code text not null default '' check(length(bank_code)<=20), account_name text not null check(length(trim(account_name)) between 1 and 100),
  account_number text not null check(length(trim(account_number)) between 1 and 50), notes text not null default '' check(length(notes)<=4000), qr_path text, is_default boolean not null default false, archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id),
  check(qr_path is null or split_part(qr_path,'/',1)=user_id::text)
);
create unique index one_default_bank on public.payment_methods(user_id) where is_default and not archived;
create table public.invoices (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users(id), number text not null, payer_id uuid not null,
  title text not null check(length(trim(title)) between 1 and 100), due_on date not null, total money_cents not null,
  teacher_name text not null, payer_name text not null, bank_snapshot jsonb, notes text not null default '' check(length(notes)<=4000), voided_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id), unique(user_id,number), foreign key(payer_id,user_id) references public.payers(id,user_id)
);
create table public.invoice_items (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id), invoice_id uuid not null, receivable_id uuid not null, lesson_id uuid not null,
  description text not null, starts_at timestamptz not null, minutes integer not null, amount money_cents not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id), unique(invoice_id,receivable_id),
  foreign key(invoice_id,user_id) references public.invoices(id,user_id), foreign key(receivable_id,user_id) references public.receivables(id,user_id), foreign key(lesson_id,user_id) references public.lessons(id,user_id)
);
create table public.payments (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users(id), payer_id uuid not null, amount money_cents not null check(amount>0),
  paid_on date not null check(paid_on<='9999-12-31'), method text not null check(method in ('cash','transfer','other')), notes text not null default '' check(length(notes)<=4000), proof_path text, voided_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id), foreign key(payer_id,user_id) references public.payers(id,user_id),
  check(proof_path is null or split_part(proof_path,'/',1)=user_id::text)
);
create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id), payment_id uuid not null, receivable_id uuid not null,
  amount money_cents not null check(amount>0), allocated_on date not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id),
  foreign key(payment_id,user_id) references public.payments(id,user_id), foreign key(receivable_id,user_id) references public.receivables(id,user_id)
);
create table public.refunds (
  id uuid primary key, user_id uuid not null default auth.uid() references auth.users(id), payment_id uuid not null, allocation_id uuid,
  amount money_cents not null check(amount>0), refunded_on date not null, reason text not null check(length(trim(reason)) between 1 and 1000),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id),
  foreign key(payment_id,user_id) references public.payments(id,user_id), foreign key(allocation_id,user_id) references public.payment_allocations(id,user_id)
);
create table public.expenses (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id), name text not null check(length(trim(name)) between 1 and 100),
  amount money_cents not null check(amount>0), incurred_on date not null, category text not null check(category in ('交通費','場地租金','教材費','器材費','工作室抽成','其他','課程成本')),
  venue_id uuid, lesson_id uuid, notes text not null default '' check(length(notes)<=4000), auto_generated boolean not null default false, voided_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id),
  foreign key(venue_id,user_id) references public.venues(id,user_id), foreign key(lesson_id,user_id) references public.lessons(id,user_id)
);
create unique index lesson_auto_cost on public.expenses(lesson_id) where auto_generated;
create table public.lesson_change_logs (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id), lesson_id uuid, entity text not null, entity_id uuid not null, action text not null,
  before_data jsonb, after_data jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id), foreign key(lesson_id,user_id) references public.lessons(id,user_id)
);

create function private.touch() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin new.updated_at=now(); return new; end $$;
create function private.audit() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  insert into public.lesson_change_logs(user_id,lesson_id,entity,entity_id,action,before_data,after_data)
  values(new.user_id,case when tg_table_name='lessons' then new.id when tg_table_name='lesson_attendees' then (to_jsonb(new)->>'lesson_id')::uuid else null end,tg_table_name,new.id,tg_op,
    case when tg_op='UPDATE' then to_jsonb(old) else null end,to_jsonb(new)); return new;
end $$;
-- Transactional payment APIs. All financial writes serialize per account.
create function public.record_payment(p_id uuid,p_payer_id uuid,p_amount bigint,p_paid_on date,p_method text,p_notes text,p_proof_path text,p_allocations jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); a jsonb; r receivables; total bigint=0; amt bigint; begin
  if exists(select 1 from payments where id=p_id and user_id=u) then return p_id; end if;
  if p_paid_on>(now() at time zone 'Asia/Taipei')::date or jsonb_typeof(p_allocations)<>'array' or jsonb_array_length(p_allocations)>500 then raise exception '收款日期或分配資料不正確'; end if;
  insert into payments(id,user_id,payer_id,amount,paid_on,method,notes,proof_path) values(p_id,u,p_payer_id,p_amount,p_paid_on,p_method,p_notes,p_proof_path);
  for a in select * from jsonb_array_elements(p_allocations) loop
    select * into strict r from receivables where id=(a->>'receivable_id')::uuid and user_id=u for update;
    amt=(a->>'amount')::bigint;
    if r.payer_id is distinct from p_payer_id or amt<=0 or amt>r.amount-private.paid(r.id) then raise exception '付款對象不符，或分配金額超過尚未收款'; end if;
    total=total+amt;
    insert into payment_allocations(user_id,payment_id,receivable_id,amount,allocated_on) values(u,p_id,r.id,amt,p_paid_on);
  end loop;
  if total>p_amount then raise exception '分配總額超過收款金額'; end if; return p_id;
end $$;

create function public.allocate_credit(p_payment_id uuid,p_allocations jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); p payments; a jsonb; r receivables; amt bigint; credit bigint; begin
  select * into strict p from payments where id=p_payment_id and user_id=u and voided_at is null for update;
  credit=p.amount-coalesce((select sum(amount) from refunds where payment_id=p.id),0)-coalesce((select sum(amount) from payment_allocations where payment_id=p.id),0)+coalesce((select sum(f.amount) from refunds f where f.payment_id=p.id and f.allocation_id is not null),0);
  if jsonb_typeof(p_allocations)<>'array' or jsonb_array_length(p_allocations)>500 then raise exception '分配資料格式錯誤'; end if;
  for a in select * from jsonb_array_elements(p_allocations) loop
    select * into strict r from receivables where id=(a->>'receivable_id')::uuid and user_id=u for update;
    amt=(a->>'amount')::bigint;
    if r.payer_id is distinct from p.payer_id or amt<=0 or amt>r.amount-private.paid(r.id) or amt>credit then raise exception '預收款不足或分配超過未收金額'; end if;
    insert into payment_allocations(user_id,payment_id,receivable_id,amount,allocated_on) values(u,p.id,r.id,amt,(now() at time zone 'Asia/Taipei')::date);
    credit=credit-amt;
  end loop;
end $$;

create function public.refund_payment(p_id uuid,p_payment_id uuid,p_allocation_id uuid,p_amount bigint,p_date date,p_reason text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); p payments; available bigint; begin
  if exists(select 1 from refunds where id=p_id and user_id=u) then return p_id; end if;
  select * into strict p from payments where id=p_payment_id and user_id=u and voided_at is null for update;
  if p_date<p.paid_on or p_date>(now() at time zone 'Asia/Taipei')::date then raise exception '退款日期不得早於收款或晚於今日'; end if;
  if p_allocation_id is not null then
    select amount-coalesce((select sum(f.amount) from refunds f where f.allocation_id=a.id),0) into strict available from payment_allocations a where a.id=p_allocation_id and a.payment_id=p.id and a.user_id=u;
  else
    available=p.amount-coalesce((select sum(amount) from payment_allocations where payment_id=p.id),0)-coalesce((select sum(amount) from refunds where payment_id=p.id and allocation_id is null),0);
  end if;
  if p_amount<=0 or p_amount>available then raise exception '退款金額超過可退餘額'; end if;
  insert into refunds(id,user_id,payment_id,allocation_id,amount,refunded_on,reason) values(p_id,u,p.id,p_allocation_id,p_amount,p_date,p_reason); return p_id;
end $$;

create function public.void_record(p_table text,p_id uuid,p_reason text) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); begin
  if length(trim(p_reason)) not between 1 and 1000 then raise exception '請填寫作廢原因'; end if;
  if p_table='payments' then
    if exists(select 1 from refunds where payment_id=p_id and user_id=u) then raise exception '已有退款的收款不能作廢，請使用退款保留金流'; end if;
    update payments set voided_at=now(),notes=notes||E'\n作廢原因：'||p_reason where id=p_id and user_id=u and voided_at is null;
  elsif p_table='invoices' then update invoices set voided_at=now(),notes=notes||E'\n作廢原因：'||p_reason where id=p_id and user_id=u and voided_at is null;
  elsif p_table='expenses' then update expenses set voided_at=now(),notes=notes||E'\n作廢原因：'||p_reason where id=p_id and user_id=u and not auto_generated and voided_at is null;
  else raise exception '不支援此操作'; end if;
  if not found then raise exception '紀錄不存在或無法作廢'; end if;
end $$;

create function public.save_expense(p_id uuid,p_data jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); l lessons; begin
  if exists(select 1 from expenses where id=p_id and (user_id<>u or auto_generated or voided_at is not null)) then raise exception '無法修改此支出'; end if;
  if nullif(p_data->>'lesson_id','') is not null and p_data->>'category' in ('場地租金','工作室抽成','課程成本') then
    select * into strict l from lessons where id=(p_data->>'lesson_id')::uuid and user_id=u;
    if (p_data->>'category'='場地租金' and l.rent>0) or (p_data->>'category'='工作室抽成' and l.commission_bps>0) or (p_data->>'category'='課程成本' and l.cash_cost>0) then raise exception '此成本已由課程自動計算，請從課程修改，避免重複扣除'; end if;
  end if;
  insert into expenses(id,user_id,name,amount,incurred_on,category,venue_id,lesson_id,notes)
  values(p_id,u,p_data->>'name',(p_data->>'amount')::bigint,(p_data->>'incurred_on')::date,p_data->>'category',nullif(p_data->>'venue_id','')::uuid,nullif(p_data->>'lesson_id','')::uuid,coalesce(p_data->>'notes',''))
  on conflict(id) do update set name=excluded.name,amount=excluded.amount,incurred_on=excluded.incurred_on,category=excluded.category,venue_id=excluded.venue_id,lesson_id=excluded.lesson_id,notes=excluded.notes; return p_id;
end $$;

create function public.save_payment_method(p_id uuid,p_data jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); begin
  if exists(select 1 from payment_methods where id=p_id and user_id<>u) then raise exception '無存取權'; end if;
  if (p_data->>'is_default')::boolean then update payment_methods set is_default=false where user_id=u and is_default; end if;
  insert into payment_methods(id,user_id,bank_name,bank_code,account_name,account_number,notes,qr_path,is_default,archived)
  values(p_id,u,p_data->>'bank_name',coalesce(p_data->>'bank_code',''),p_data->>'account_name',p_data->>'account_number',coalesce(p_data->>'notes',''),nullif(p_data->>'qr_path',''),(p_data->>'is_default')::boolean,coalesce((p_data->>'archived')::boolean,false))
  on conflict(id) do update set bank_name=excluded.bank_name,bank_code=excluded.bank_code,account_name=excluded.account_name,account_number=excluded.account_number,notes=excluded.notes,qr_path=excluded.qr_path,is_default=excluded.is_default,archived=excluded.archived; return p_id;
end $$;

create function public.create_invoice(p_id uuid,p_payer_id uuid,p_title text,p_due_on date,p_receivable_ids uuid[],p_bank_id uuid,p_notes text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); r receivables; total bigint=0; bank jsonb; teacher text; client text; begin
  if exists(select 1 from invoices where id=p_id and user_id=u) then return p_id; end if;
  if cardinality(p_receivable_ids) not between 1 and 500 or cardinality(p_receivable_ids)<>(select count(distinct x) from unnest(p_receivable_ids) x) then raise exception '請選擇 1 至 500 筆不同課程'; end if;
  select name into strict teacher from profiles where id=u;
  select name into strict client from payers where id=p_payer_id and user_id=u;
  if p_bank_id is not null then select to_jsonb(m) into strict bank from payment_methods m where id=p_bank_id and user_id=u and not archived; end if;
  for r in select * from receivables where id=any(p_receivable_ids) and user_id=u loop
    if r.payer_id is distinct from p_payer_id then raise exception '帳單只能包含同一付款人的課程'; end if;
    if exists(select 1 from invoice_items ii join invoices i on i.id=ii.invoice_id where ii.receivable_id=r.id and i.voided_at is null) then raise exception '課程已有有效帳單，請使用原帳單或先作廢'; end if;
    total=total+r.amount;
  end loop;
  if (select count(*) from receivables where id=any(p_receivable_ids) and user_id=u)<>cardinality(p_receivable_ids) then raise exception '課程不存在或無存取權'; end if;
  insert into invoices(id,user_id,number,payer_id,title,due_on,total,teacher_name,payer_name,bank_snapshot,notes)
  values(p_id,u,'CF-'||to_char(now() at time zone 'Asia/Taipei','YYYYMMDD')||'-'||upper(substr(replace(p_id::text,'-',''),1,8)),p_payer_id,p_title,p_due_on,total,teacher,client,bank,p_notes);
  insert into invoice_items(user_id,invoice_id,receivable_id,lesson_id,description,starts_at,minutes,amount)
  select u,p_id,rv.id,l.id,l.name,l.starts_at,extract(epoch from(l.ends_at-l.starts_at))::integer/60,rv.amount from receivables rv join lessons l on l.id=rv.lesson_id where rv.id=any(p_receivable_ids) and rv.user_id=u;
  return p_id;
end $$;

-- Only named RPCs may mutate ledger tables. Helpers remain in a private schema.
revoke all on function public.record_payment(uuid,uuid,bigint,date,text,text,text,jsonb) from public,anon;
revoke all on function public.allocate_credit(uuid,jsonb) from public,anon;
revoke all on function public.refund_payment(uuid,uuid,uuid,bigint,date,text) from public,anon;
revoke all on function public.void_record(text,uuid,text) from public,anon;
revoke all on function public.save_expense(uuid,jsonb) from public,anon;
revoke all on function public.save_payment_method(uuid,jsonb) from public,anon;
revoke all on function public.create_invoice(uuid,uuid,text,date,uuid[],uuid,text) from public,anon;
grant execute on function public.record_payment(uuid,uuid,bigint,date,text,text,text,jsonb),public.allocate_credit(uuid,jsonb),public.refund_payment(uuid,uuid,uuid,bigint,date,text),public.void_record(text,uuid,text),public.save_expense(uuid,jsonb),public.save_payment_method(uuid,jsonb),public.create_invoice(uuid,uuid,text,date,uuid[],uuid,text) to authenticated;
do $$ declare t text; begin
  foreach t in array array['payers','organizations','venues','students','student_payers','recurrence_rules','lessons','lesson_attendees','receivables','payment_methods','invoices','invoice_items','payments','payment_allocations','refunds','expenses','lesson_change_logs'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('create policy owner_read on public.%I for select to authenticated using ((select auth.uid())=user_id)',t);
    execute format('create index %I on public.%I(user_id,created_at)',t||'_owner_idx',t);
    execute format('create trigger touch before update on public.%I for each row execute function private.touch()',t);
    execute format('revoke all on public.%I from anon,authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
  end loop;
  foreach t in array array['payers','organizations','venues','students','student_payers'] loop
    execute format('create policy owner_insert on public.%I for insert to authenticated with check ((select auth.uid())=user_id)',t);
    execute format('create policy owner_update on public.%I for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id)',t);
    execute format('grant insert,update on public.%I to authenticated',t);
  end loop;
  foreach t in array array['lessons','lesson_attendees','payments','refunds','invoices','expenses','payment_methods'] loop
    execute format('create trigger audit after insert or update on public.%I for each row execute function private.audit()',t);
  end loop;
end $$;
alter table public.profiles enable row level security;
create policy own_profile on public.profiles for all to authenticated using((select auth.uid())=id) with check((select auth.uid())=id);
revoke all on public.profiles from anon,authenticated;
grant select,insert,update on public.profiles to authenticated;
create trigger touch before update on public.profiles for each row execute function private.touch();
create index lesson_dates_idx on public.lessons(user_id,starts_at);
create index receivable_dates_idx on public.receivables(user_id,recognized_on);
create index payment_dates_idx on public.payments(user_id,paid_on);
create index allocation_receivable_idx on public.payment_allocations(receivable_id);
create index refund_allocation_idx on public.refunds(allocation_id);
create index invoice_receivable_idx on public.invoice_items(receivable_id);

create function private.lock_owner() returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=auth.uid(); begin
  if u is null then raise exception '請先登入'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,0)); return u;
end $$;
create function private.paid(r uuid) returns bigint language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(sum(a.amount-coalesce((select sum(f.amount) from public.refunds f where f.allocation_id=a.id),0)),0)::bigint
  from public.payment_allocations a join public.payments p on p.id=a.payment_id where a.receivable_id=r and p.voided_at is null
$$;
create function private.reprice(lid uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare l lessons; r receivables; g bigint; c bigint; due bigint; cost bigint; n integer; recdate date; begin
  select * into strict l from lessons where id=lid and user_id=auth.uid() for update;
  n=l.headcount;
  if l.use_attendance and l.billing='person' then select count(*) into n from lesson_attendees where lesson_id=lid and attendance='present' and billable and not archived; end if;
  g=case when l.waived or l.status='rescheduled' then 0 when l.status='cancelled' then l.cancellation_fee
    when l.billing='person' then l.unit_price::numeric*n when l.billing in ('hourly','organization') then round(l.unit_price::numeric*extract(epoch from (l.ends_at-l.starts_at))/3600) else l.unit_price end;
  c=round(g::numeric*l.commission_bps/10000); due=case when l.collection='agency' then g-c else g end;
  cost=case when l.status in ('cancelled','rescheduled') or l.waived then 0 else l.rent+l.other_cost+case when l.collection='self' then c else 0 end end;
  select * into r from receivables where lesson_id=lid;
  if found then
    if private.paid(r.id)>due then raise exception '調整後金額小於已收款，請先退款或作廢錯誤收款'; end if;
    if r.payer_id is distinct from l.payer_id and private.paid(r.id)>0 then raise exception '此課程已有付款分配，請先退款或作廢錯誤收款，再更換付款人'; end if;
    if (r.amount<>due or r.payer_id is distinct from l.payer_id) and exists(select 1 from invoice_items ii join invoices i on i.id=ii.invoice_id where ii.receivable_id=r.id and i.voided_at is null) then raise exception '課程已有有效帳單，請先作廢帳單再修改收費或付款人'; end if;
  end if;
  update lessons set gross=g,commission=c,teacher_due=due,cash_cost=cost where id=lid;
  recdate=case when l.status='completed' then (l.completed_at at time zone 'Asia/Taipei')::date when l.status='cancelled' and due>0 then (l.cancelled_at at time zone 'Asia/Taipei')::date else null end;
  insert into receivables(user_id,lesson_id,payer_id,amount,recognized_on) values(l.user_id,lid,l.payer_id,due,recdate)
  on conflict(lesson_id) do update set payer_id=excluded.payer_id,amount=excluded.amount,recognized_on=excluded.recognized_on;
  if cost>0 and l.status='completed' then
    if exists(select 1 from expenses where lesson_id=lid and not auto_generated and voided_at is null and ((category='場地租金' and l.rent>0) or (category='工作室抽成' and l.commission_bps>0) or category='課程成本')) then raise exception '此課程已有同類手動成本，請先作廢重複支出再設定自動成本'; end if;
    insert into expenses(user_id,name,amount,incurred_on,category,venue_id,lesson_id,auto_generated)
    values(l.user_id,l.name||'｜場租／抽成／其他成本',cost,recdate,'課程成本',l.venue_id,lid,true)
    on conflict(lesson_id) where auto_generated do update set amount=excluded.amount,incurred_on=excluded.incurred_on,venue_id=excluded.venue_id,voided_at=null;
  else update expenses set voided_at=now() where lesson_id=lid and auto_generated and voided_at is null; end if;
end $$;

create function public.save_lesson(p_id uuid,p_data jsonb,p_attendees jsonb,p_version integer default null,p_allow_conflicts boolean default false) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); old_l lessons; l lessons; a jsonb; s timestamptz=(p_data->>'starts_at')::timestamptz; e timestamptz=(p_data->>'ends_at')::timestamptz; begin
  if jsonb_typeof(p_attendees)<>'array' or jsonb_array_length(p_attendees)>1000 then raise exception '學員名單格式錯誤'; end if;
  select * into old_l from lessons where id=p_id;
  if found and (old_l.user_id<>u or p_version is null or old_l.version<>p_version) then raise exception '課程已更新或無存取權，請重新載入'; end if;
  if old_l.id is not null and exists(select 1 from invoice_items ii join invoices i on i.id=ii.invoice_id where ii.lesson_id=p_id and i.voided_at is null) and (old_l.starts_at<>s or old_l.ends_at<>e or old_l.name<>p_data->>'name') then raise exception '課程已有有效帳單，請先作廢帳單再修改日期與名稱'; end if;
  if not p_allow_conflicts and coalesce(p_data->>'status','scheduled')='scheduled' and exists(select 1 from lessons where user_id=u and id<>p_id and status in ('scheduled','completed') and starts_at<e and ends_at>s) then raise exception 'TIME_CONFLICT：此時段已有課程，請確認後再新增'; end if;
  insert into lessons(id,user_id,name,category,kind,venue_id,payer_id,organization_id,temporary_client,starts_at,ends_at,status,completed_at,billing,unit_price,headcount,use_attendance,collection,rent,commission_bps,other_cost,cancellation_fee,waived,notes,recurrence_id)
  values(p_id,u,trim(p_data->>'name'),coalesce(p_data->>'category',''),p_data->>'kind',nullif(p_data->>'venue_id','')::uuid,nullif(p_data->>'payer_id','')::uuid,nullif(p_data->>'organization_id','')::uuid,coalesce(p_data->>'temporary_client',''),s,e,p_data->>'status',
    case when p_data->>'status'='completed' then coalesce(old_l.completed_at,e) else null end,p_data->>'billing',(p_data->>'unit_price')::bigint,(p_data->>'headcount')::integer,(p_data->>'use_attendance')::boolean,p_data->>'collection',(p_data->>'rent')::bigint,(p_data->>'commission_bps')::integer,(p_data->>'other_cost')::bigint,(p_data->>'cancellation_fee')::bigint,(p_data->>'waived')::boolean,coalesce(p_data->>'notes',''),nullif(p_data->>'recurrence_id','')::uuid)
  on conflict(id) do update set name=excluded.name,category=excluded.category,kind=excluded.kind,venue_id=excluded.venue_id,payer_id=excluded.payer_id,organization_id=excluded.organization_id,temporary_client=excluded.temporary_client,starts_at=excluded.starts_at,ends_at=excluded.ends_at,status=excluded.status,completed_at=excluded.completed_at,billing=excluded.billing,unit_price=excluded.unit_price,headcount=excluded.headcount,use_attendance=excluded.use_attendance,collection=excluded.collection,rent=excluded.rent,commission_bps=excluded.commission_bps,other_cost=excluded.other_cost,cancellation_fee=excluded.cancellation_fee,waived=excluded.waived,notes=excluded.notes,version=lessons.version+1;
  if p_data->>'status'='completed' and e>now() then raise exception '尚未結束的未來課程不能標記完成'; end if;
  update lessons set cancelled_at=case when status='cancelled' then coalesce(old_l.cancelled_at,now()) else null end where id=p_id;
  -- Keep removed attendees as absent, preserving the audit trail.
  update lesson_attendees set archived=true where lesson_id=p_id and not exists(select 1 from jsonb_array_elements(p_attendees) x where (x->>'student_id')::uuid=student_id);
  for a in select * from jsonb_array_elements(p_attendees) loop
    insert into lesson_attendees(user_id,lesson_id,student_id,attendance,billable) values(u,p_id,(a->>'student_id')::uuid,a->>'attendance',(a->>'billable')::boolean)
    on conflict(lesson_id,student_id) do update set attendance=excluded.attendance,billable=excluded.billable,archived=false;
  end loop;
  if not exists(select 1 from lesson_attendees where lesson_id=p_id and not archived) and nullif(trim(p_data->>'temporary_client'),'') is null and nullif(p_data->>'organization_id','') is null then raise exception '請指定學生、合作單位或臨時授課對象'; end if;
  perform private.reprice(p_id); return p_id;
end $$;

create function public.save_series(p_request_id uuid,p_data jsonb,p_attendees jsonb,p_weekdays integer[],p_until date,p_allow_conflicts boolean default false) returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); d date; startday date=((p_data->>'starts_at')::timestamptz at time zone 'Asia/Taipei')::date; n integer=0; item jsonb; s timestamptz; e timestamptz; begin
  if exists(select 1 from recurrence_rules where id=p_request_id and user_id=u) then return (select count(*)::integer from lessons where recurrence_id=p_request_id and user_id=u); end if;
  if p_until<startday or p_until>startday+366 or cardinality(p_weekdays)=0 then raise exception '重複排課範圍必須在一年內，且至少選擇一天'; end if;
  insert into recurrence_rules(id,user_id,weekdays,until_date) values(p_request_id,u,p_weekdays,p_until);
  for d in select generate_series(startday,p_until,interval '1 day')::date loop
    if extract(dow from d)::integer=any(p_weekdays) then
      s=(p_data->>'starts_at')::timestamptz+(d-startday)*interval '1 day'; e=(p_data->>'ends_at')::timestamptz+(d-startday)*interval '1 day';
      item=p_data||jsonb_build_object('starts_at',s,'ends_at',e,'recurrence_id',p_request_id,'status','scheduled');
      perform public.save_lesson(gen_random_uuid(),item,p_attendees,null,p_allow_conflicts); n=n+1;
    end if;
  end loop;
  if n=0 then raise exception '選擇的區間沒有符合星期的課程'; end if; return n;
end $$;

create function public.update_future_lessons(p_lesson_id uuid,p_data jsonb,p_attendees jsonb,p_version integer,p_allow_conflicts boolean default false) returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); anchor lessons; l lessons; item jsonb; n integer=0; delta interval; duration interval; begin
  select * into strict anchor from lessons where id=p_lesson_id and user_id=u;
  if anchor.recurrence_id is null or anchor.version<>p_version then raise exception '重複課程已更新，請重新載入'; end if;
  delta=(p_data->>'starts_at')::timestamptz-anchor.starts_at; duration=(p_data->>'ends_at')::timestamptz-(p_data->>'starts_at')::timestamptz;
  -- Remove conflicts inside the series by doing date updates together before validating.
  for l in select * from lessons where recurrence_id=anchor.recurrence_id and user_id=u and starts_at>=anchor.starts_at and status='scheduled' order by starts_at loop
    item=p_data||jsonb_build_object('starts_at',l.starts_at+delta,'ends_at',l.starts_at+delta+duration,'recurrence_id',anchor.recurrence_id);
    perform public.save_lesson(l.id,item,p_attendees,l.version,true); n=n+1;
  end loop;
  if not p_allow_conflicts and exists(select 1 from lessons a join lessons b on a.id<>b.id and a.user_id=b.user_id and a.starts_at<b.ends_at and a.ends_at>b.starts_at where a.user_id=u and a.recurrence_id=anchor.recurrence_id and a.starts_at>=anchor.starts_at+delta and a.status='scheduled' and b.status in ('scheduled','completed')) then raise exception 'TIME_CONFLICT：修改未來課程會造成時段衝突'; end if;
  return n;
end $$;

revoke all on function public.save_lesson(uuid,jsonb,jsonb,integer,boolean),public.save_series(uuid,jsonb,jsonb,integer[],date,boolean),public.update_future_lessons(uuid,jsonb,jsonb,integer,boolean) from public,anon;
grant execute on function public.save_lesson(uuid,jsonb,jsonb,integer,boolean),public.save_series(uuid,jsonb,jsonb,integer[],date,boolean),public.update_future_lessons(uuid,jsonb,jsonb,integer,boolean) to authenticated;
revoke all on all functions in schema private from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('classflow-private','classflow-private',false,5242880,array['image/png','image/jpeg','image/webp'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;
create policy classflow_storage_read on storage.objects for select to authenticated
using(bucket_id='classflow-private' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy classflow_storage_insert on storage.objects for insert to authenticated
with check(bucket_id='classflow-private' and (storage.foldername(name))[1]=(select auth.uid())::text);
-- Files are immutable: upload a new UUID path when replacing QR / proof.
-- One statement-level snapshot prevents mixed revisions across financial tables.
create function public.save_student(p_id uuid,p_data jsonb,p_payer_ids uuid[]) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); begin
  if exists(select 1 from students where id=p_id and user_id<>u) then raise exception '無存取權'; end if;
  insert into students(id,user_id,name,phone,line,category,default_rate,venue_id,notes,archived)
  values(p_id,u,trim(p_data->>'name'),coalesce(p_data->>'phone',''),coalesce(p_data->>'line',''),coalesce(p_data->>'category',''),(p_data->>'default_rate')::bigint,nullif(p_data->>'venue_id','')::uuid,coalesce(p_data->>'notes',''),coalesce((p_data->>'archived')::boolean,false))
  on conflict(id) do update set name=excluded.name,phone=excluded.phone,line=excluded.line,category=excluded.category,default_rate=excluded.default_rate,venue_id=excluded.venue_id,notes=excluded.notes,archived=excluded.archived;
  delete from student_payers where student_id=p_id and user_id=u and not(payer_id=any(p_payer_ids));
  insert into student_payers(user_id,student_id,payer_id) select u,p_id,v from unnest(p_payer_ids) v on conflict(student_id,payer_id) do nothing;
  return p_id;
end $$;
revoke all on function public.save_student(uuid,jsonb,uuid[]) from public,anon;
grant execute on function public.save_student(uuid,jsonb,uuid[]) to authenticated;
create function public.get_workspace() returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
select jsonb_build_object('profile',(select to_jsonb(p) from profiles p where p.id=auth.uid()),'data',jsonb_build_object(
  'venues',coalesce((select jsonb_agg(to_jsonb(t)) from venues t where t.user_id=auth.uid()),'[]'::jsonb),
  'students',coalesce((select jsonb_agg(to_jsonb(t)) from students t where t.user_id=auth.uid()),'[]'::jsonb),
  'payers',coalesce((select jsonb_agg(to_jsonb(t)) from payers t where t.user_id=auth.uid()),'[]'::jsonb),
  'organizations',coalesce((select jsonb_agg(to_jsonb(t)) from organizations t where t.user_id=auth.uid()),'[]'::jsonb),
  'student_payers',coalesce((select jsonb_agg(to_jsonb(t)) from student_payers t where t.user_id=auth.uid()),'[]'::jsonb),
  'lessons',coalesce((select jsonb_agg(to_jsonb(t)) from lessons t where t.user_id=auth.uid()),'[]'::jsonb),
  'lesson_attendees',coalesce((select jsonb_agg(to_jsonb(t)) from lesson_attendees t where t.user_id=auth.uid()),'[]'::jsonb),
  'recurrence_rules',coalesce((select jsonb_agg(to_jsonb(t)) from recurrence_rules t where t.user_id=auth.uid()),'[]'::jsonb),
  'receivables',coalesce((select jsonb_agg(to_jsonb(t)) from receivables t where t.user_id=auth.uid()),'[]'::jsonb),
  'payments',coalesce((select jsonb_agg(to_jsonb(t)) from payments t where t.user_id=auth.uid()),'[]'::jsonb),
  'payment_allocations',coalesce((select jsonb_agg(to_jsonb(t)) from payment_allocations t where t.user_id=auth.uid()),'[]'::jsonb),
  'refunds',coalesce((select jsonb_agg(to_jsonb(t)) from refunds t where t.user_id=auth.uid()),'[]'::jsonb),
  'expenses',coalesce((select jsonb_agg(to_jsonb(t)) from expenses t where t.user_id=auth.uid()),'[]'::jsonb),
  'payment_methods',coalesce((select jsonb_agg(to_jsonb(t)) from payment_methods t where t.user_id=auth.uid()),'[]'::jsonb),
  'invoices',coalesce((select jsonb_agg(to_jsonb(t)) from invoices t where t.user_id=auth.uid()),'[]'::jsonb),
  'invoice_items',coalesce((select jsonb_agg(to_jsonb(t)) from invoice_items t where t.user_id=auth.uid()),'[]'::jsonb),
  'lesson_change_logs',coalesce((select jsonb_agg(to_jsonb(t)) from lesson_change_logs t where t.user_id=auth.uid()),'[]'::jsonb)
));
$$;
revoke all on function public.get_workspace() from public,anon;
grant execute on function public.get_workspace() to authenticated;
commit;
