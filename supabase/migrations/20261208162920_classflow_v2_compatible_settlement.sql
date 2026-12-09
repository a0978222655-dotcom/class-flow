-- V2 additive upgrade. No account, lesson, receipt, allocation, invoice or price is deleted/backfilled.
begin;
-- A dashboard-created event trigger is infrastructure-only, never an API RPC.
do $$ begin
 if to_regprocedure('public.rls_auto_enable()') is not null then
  revoke execute on function public.rls_auto_enable() from public,anon,authenticated;
 end if;
end $$;
create table public.venue_categories (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id),
 name text not null check(length(trim(name)) between 1 and 100), sort_order integer not null default 0,
 is_active boolean not null default true, legacy_kind text not null default 'other' check(legacy_kind in ('community','center','studio','other')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id), unique(user_id,name)
);
create table public.class_types (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id),
 name text not null check(length(trim(name)) between 1 and 100), sort_order integer not null default 0,
 is_active boolean not null default true, legacy_kind text not null default 'group' check(legacy_kind in ('individual','group','organization')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id), unique(user_id,name)
);
create table public.expense_categories (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id),
 name text not null check(length(trim(name)) between 1 and 100), sort_order integer not null default 0, is_active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(id,user_id), unique(user_id,name)
);
create table public.operation_requests (
 id uuid not null, user_id uuid not null default auth.uid() references auth.users(id), operation text not null,
 payload_hash text not null, result jsonb not null, created_at timestamptz not null default now(), primary key(id,user_id)
);
do $$ declare t text; begin
 foreach t in array array['venue_categories','class_types','expense_categories','operation_requests'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id)',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  if t<>'operation_requests' then
   execute format('grant insert,update on public.%I to authenticated',t);
   execute format('create trigger touch before update on public.%I for each row execute function private.touch()',t);
  end if;
 end loop;
 foreach t in array array['venues','payers'] loop
  execute format('alter table public.%I add column default_settlement text not null default ''prepaid'' check(default_settlement in (''prepaid'',''daily'',''monthly'')), add column due_days integer not null default 0 check(due_days between 0 and 365), add column monthly_day integer not null default 5 check(monthly_day between 1 and 31), add column monthly_months integer not null default 1 check(monthly_months between 0 and 12), add column reminder_days integer not null default 3 check(reminder_days between 0 and 365)',t);
 end loop;
end $$;
alter table public.venues add column category_id uuid, add foreign key(category_id,user_id) references public.venue_categories(id,user_id);
alter table public.lessons
 add column course_kind text check(course_kind in ('mat','equipment')),
 add column class_type_id uuid, add foreign key(class_type_id,user_id) references public.class_types(id,user_id),
 add column color text check(color ~ '^#[0-9a-fA-F]{6}$'),
 add column settlement_type text check(settlement_type in ('prepaid','daily','monthly')),
 add column due_date date, add column reminder_date date;
create index lessons_due_idx on public.lessons(user_id,due_date) where due_date is not null;
create index lessons_class_type_idx on public.lessons(class_type_id,user_id) where class_type_id is not null;
create index venues_category_idx on public.venues(category_id,user_id) where category_id is not null;
create index lessons_payer_month_idx on public.lessons(user_id,payer_id,starts_at);

create function private.seed_catalogs(u uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$ begin
 insert into venue_categories(user_id,name,legacy_kind,sort_order) select u,n,k,s from (values('社區','community',1),('體育中心','center',2),('私人工作室','studio',3),('其他','other',4)) x(n,k,s) on conflict(user_id,name) do nothing;
 insert into class_types(user_id,name,legacy_kind,sort_order) select u,n,k,s from (values('團體課程','group',1),('一對一','individual',2),('一對二','group',3),('社區課程','group',4),('體驗課程','group',5),('私人課程','individual',6)) x(n,k,s) on conflict(user_id,name) do nothing;
 insert into expense_categories(user_id,name,sort_order) select u,n,s from (values('交通費',1),('場地租借',2),('教學器材',3),('消耗用品',4),('停車費',5),('其他',6)) x(n,s) on conflict(user_id,name) do nothing;
end $$;
create function private.seed_profile_catalogs() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$ begin perform private.seed_catalogs(new.id); return new; end $$;
create trigger seed_catalogs after insert on public.profiles for each row execute function private.seed_profile_catalogs();
do $$ declare u uuid; begin for u in select id from public.profiles loop perform private.seed_catalogs(u); end loop; end $$;

create function private.ensure_venue_payer(vid uuid) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); v venues; pid uuid; begin
 select * into strict v from venues where id=vid and user_id=u for update;
 if v.payer_id is not null then return v.payer_id; end if;
 select id into pid from payers where user_id=u and not archived and lower(trim(name))=lower(trim(v.name)) order by created_at,id limit 1;
 if pid is null then insert into payers(user_id,name,kind,default_settlement,due_days,monthly_day,monthly_months,reminder_days)
 values(u,v.name,'organization',v.default_settlement,v.due_days,v.monthly_day,v.monthly_months,v.reminder_days) returning id into pid; end if;
 update venues set payer_id=pid where id=vid and user_id=u; return pid;
end $$;
create function private.calculate_due(d date,typ text,days integer,monthday integer,months integer) returns date language plpgsql immutable set search_path=public,pg_temp as $$
declare firstday date; lastday date; begin
 if days not between 0 and 365 or monthday not between 1 and 31 or months not between 0 and 12 then raise exception '結算規則超出範圍'; end if;
 if typ='prepaid' then return d-days; elsif typ='daily' then return d+days; elsif typ='monthly' then
 firstday=(date_trunc('month',d)+make_interval(months=>months))::date;
 lastday=(firstday+interval '1 month'-interval '1 day')::date;
 return firstday+least(monthday,extract(day from lastday)::integer)-1;
 end if; raise exception '結算方式不正確';
end $$;
create function public.save_venue(p_id uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); begin
 if exists(select 1 from venues where id=p_id and user_id<>u) then raise exception '無存取權'; end if;
 insert into venues(id,user_id,name,kind,address,city,contact,phone,color,notes,archived,payer_id,organization_id,billing,default_rate,default_session_rate,default_minutes,collection,rent,commission_bps,default_settlement,due_days,monthly_day,monthly_months,reminder_days,category_id)
 values(p_id,u,trim(p_data->>'name'),coalesce(p_data->>'kind','other'),coalesce(p_data->>'address',''),coalesce(p_data->>'city',''),coalesce(p_data->>'contact',''),coalesce(p_data->>'phone',''),coalesce(p_data->>'color','#3478f6'),coalesce(p_data->>'notes',''),coalesce((p_data->>'archived')::boolean,false),nullif(p_data->>'payer_id','')::uuid,nullif(p_data->>'organization_id','')::uuid,coalesce(p_data->>'billing','session'),coalesce((p_data->>'default_rate')::bigint,0),coalesce((p_data->>'default_session_rate')::bigint,0),coalesce((p_data->>'default_minutes')::integer,60),coalesce(p_data->>'collection','self'),coalesce((p_data->>'rent')::bigint,0),coalesce((p_data->>'commission_bps')::integer,0),coalesce(p_data->>'default_settlement','prepaid'),coalesce((p_data->>'due_days')::integer,0),coalesce((p_data->>'monthly_day')::integer,5),coalesce((p_data->>'monthly_months')::integer,1),coalesce((p_data->>'reminder_days')::integer,3),nullif(p_data->>'category_id','')::uuid)
 on conflict(id) do update set name=excluded.name,kind=excluded.kind,address=excluded.address,city=excluded.city,contact=excluded.contact,phone=excluded.phone,color=excluded.color,notes=excluded.notes,archived=excluded.archived,payer_id=excluded.payer_id,organization_id=excluded.organization_id,billing=excluded.billing,default_rate=excluded.default_rate,default_session_rate=excluded.default_session_rate,default_minutes=excluded.default_minutes,collection=excluded.collection,rent=excluded.rent,commission_bps=excluded.commission_bps,default_settlement=excluded.default_settlement,due_days=excluded.due_days,monthly_day=excluded.monthly_day,monthly_months=excluded.monthly_months,reminder_days=excluded.reminder_days,category_id=excluded.category_id;
 perform private.ensure_venue_payer(p_id); return p_id;
end $$;

create function private.write_course(lid uuid,info jsonb,attendees jsonb,ver integer,allow_conflicts boolean) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); v venues; p payers; old_l lessons; pid uuid; typ text; due date; remind date; payload jsonb=info; begin
 select * into old_l from lessons where id=lid and user_id=u;
 if nullif(info->>'venue_id','') is not null then select * into strict v from venues where id=(info->>'venue_id')::uuid and user_id=u; end if;
 pid=nullif(info->>'payer_id','')::uuid;
 if pid is null and v.id is not null then pid=private.ensure_venue_payer(v.id); end if;
 if pid is not null then select * into strict p from payers where id=pid and user_id=u; end if;
 if info->>'billing'='organization' and (old_l.id is null or old_l.billing<>'organization') then raise exception '新課程請使用按堂、人數或鐘點費'; end if;
 payload=payload||jsonb_build_object('payer_id',pid,'waived',coalesce(info->>'payment_status'='waived',(info->>'waived')::boolean,false));
 if jsonb_array_length(attendees)=0 and nullif(payload->>'organization_id','') is null and nullif(trim(payload->>'temporary_client'),'') is null then payload=payload||jsonb_build_object('temporary_client',coalesce(v.name,payload->>'name')); end if;
 perform public.save_lesson(lid,payload,attendees,ver,allow_conflicts);
 typ=coalesce(nullif(info->>'settlement_type',''),old_l.settlement_type,v.default_settlement,p.default_settlement,'prepaid');
 due=coalesce(nullif(info->>'due_date','')::date,private.calculate_due(((info->>'starts_at')::timestamptz at time zone 'Asia/Taipei')::date,typ,coalesce((info->>'due_days')::integer,v.due_days,p.due_days,0),coalesce((info->>'monthly_day')::integer,v.monthly_day,p.monthly_day,5),coalesce((info->>'monthly_months')::integer,v.monthly_months,p.monthly_months,1)));
 remind=coalesce(nullif(info->>'reminder_date','')::date,due-coalesce((info->>'reminder_days')::integer,v.reminder_days,p.reminder_days,3));
 update lessons set course_kind=case when info?'course_kind' then nullif(info->>'course_kind','') else old_l.course_kind end,
 class_type_id=case when info?'class_type_id' then nullif(info->>'class_type_id','')::uuid else old_l.class_type_id end,
 color=case when info?'color' then nullif(info->>'color','') else old_l.color end,settlement_type=typ,due_date=due,reminder_date=remind where id=lid and user_id=u;
 return lid;
end $$;

create function public.save_course(p_request_id uuid,p_lesson_id uuid,p_data jsonb,p_attendees jsonb,p_version integer,p_allow_conflicts boolean,
 p_payment_id uuid default null,p_paid_on date default null,p_method text default 'transfer',p_weekdays integer[] default null,p_until date default null,p_scope text default 'single') returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); fingerprint text=md5(jsonb_build_array(p_lesson_id,p_data,p_attendees,p_version,p_allow_conflicts,p_payment_id,p_paid_on,p_method,p_weekdays,p_until,p_scope)::text); req operation_requests; ids uuid[]='{}'; item jsonb; lid uuid; d date; startday date; l lessons; anchor lessons; delta interval; duration interval; r receivables; amount bigint; total bigint=0; payer uuid; allocations jsonb='[]'; begin
 select * into req from operation_requests where id=p_request_id and user_id=u;
 if found then if req.operation<>'save_course' or req.payload_hash<>fingerprint then raise exception '此操作已儲存，請重新載入後再修改'; end if; return (req.result->>'lesson_id')::uuid; end if;
 if coalesce(p_data->>'payment_status','') not in ('paid','unpaid','waived') then raise exception '請選擇收款狀態'; end if;
 select * into anchor from lessons where id=p_lesson_id and user_id=u;
 if anchor.id is not null and p_data->>'payment_status'='unpaid' and anchor.teacher_due>0 and exists(select 1 from receivables x where x.lesson_id=anchor.id and private.paid(x.id)>=anchor.teacher_due) then raise exception '此課程已有收款，請先退款或作廢錯誤收款，不能直接改為未收款'; end if;
 if p_scope='repeat' then
  startday=((p_data->>'starts_at')::timestamptz at time zone 'Asia/Taipei')::date;
  if p_until is null or p_until<startday or p_until>startday+366 or coalesce(cardinality(p_weekdays),0)=0 or not p_weekdays<@array[0,1,2,3,4,5,6] then raise exception '請確認重複星期與一年內的結束日期'; end if;
  insert into recurrence_rules(id,user_id,weekdays,until_date) values(p_request_id,u,p_weekdays,p_until);
  for d in select generate_series(startday,p_until,interval '1 day')::date loop
   if extract(dow from d)::integer=any(p_weekdays) then
    lid=case when cardinality(ids)=0 then p_lesson_id else gen_random_uuid() end;
    item=p_data||jsonb_build_object('recurrence_id',p_request_id,'starts_at',(p_data->>'starts_at')::timestamptz+(d-startday)*interval '1 day','ends_at',(p_data->>'ends_at')::timestamptz+(d-startday)*interval '1 day');
    -- Dates are derived independently for each occurrence; keep explicit relative offsets.
    if nullif(p_data->>'due_date','') is not null and p_data->>'settlement_type'<>'monthly' then item=item||jsonb_build_object('due_date',(p_data->>'due_date')::date+(d-startday)); else item=item-'due_date'; end if;
    if nullif(p_data->>'reminder_date','') is not null and p_data->>'settlement_type'<>'monthly' then item=item||jsonb_build_object('reminder_date',(p_data->>'reminder_date')::date+(d-startday)); else item=item-'reminder_date'; end if;
    perform private.write_course(lid,item,p_attendees,null,p_allow_conflicts); ids=array_append(ids,lid);
   end if;
  end loop;
 elsif p_scope='future' then
  if anchor.id is null or anchor.recurrence_id is null or anchor.version<>p_version then raise exception '重複課程已更新，請重新載入'; end if;
  delta=(p_data->>'starts_at')::timestamptz-anchor.starts_at; duration=(p_data->>'ends_at')::timestamptz-(p_data->>'starts_at')::timestamptz;
  for l in select * from lessons where user_id=u and recurrence_id=anchor.recurrence_id and starts_at>=anchor.starts_at and status='scheduled' order by starts_at loop
   item=(p_data-'due_date'-'reminder_date')||jsonb_build_object('starts_at',l.starts_at+delta,'ends_at',l.starts_at+delta+duration,'recurrence_id',l.recurrence_id);
   perform private.write_course(l.id,item,p_attendees,l.version,true); ids=array_append(ids,l.id);
  end loop;
  if not p_allow_conflicts and exists(select 1 from lessons a join lessons b on a.id<>b.id and a.user_id=b.user_id and a.starts_at<b.ends_at and a.ends_at>b.starts_at where a.id=any(ids) and a.status='scheduled' and b.status in ('scheduled','completed')) then raise exception 'TIME_CONFLICT：修改後時段重疊'; end if;
 elsif p_scope='single' then
  perform private.write_course(p_lesson_id,p_data,p_attendees,p_version,p_allow_conflicts); ids=array[p_lesson_id];
 else raise exception '修改範圍不正確'; end if;
 if cardinality(ids)=0 then raise exception '沒有符合條件的課程'; end if;
 if p_data->>'payment_status'='paid' then
  for r in select * from receivables where lesson_id=any(ids) and user_id=u order by lesson_id loop
   amount=r.amount-private.paid(r.id);
   if amount>0 then
    if r.payer_id is null then raise exception '請先指定付款人或場地'; end if;
    if payer is not null and payer<>r.payer_id then raise exception '一次收款必須為同一付款人'; end if; payer=r.payer_id;
    total=total+amount; allocations=allocations||jsonb_build_array(jsonb_build_object('receivable_id',r.id,'amount',amount));
   end if;
  end loop;
  if total>0 then
   if p_payment_id is null or p_paid_on is null then raise exception '請確認收款日期與實際入帳'; end if;
   if exists(select 1 from payments where id=p_payment_id) then raise exception '收款識別碼已使用，請重新載入確認'; end if;
   perform public.record_payment(p_payment_id,payer,total,p_paid_on,p_method,'課程已收款',null,allocations);
  end if;
 end if;
 insert into operation_requests(id,user_id,operation,payload_hash,result) values(p_request_id,u,'save_course',fingerprint,jsonb_build_object('lesson_id',ids[1],'count',cardinality(ids)));
 return ids[1];
end $$;
create function public.allocate_credit_v2(p_request_id uuid,p_payment_id uuid,p_allocations jsonb) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); fingerprint text=md5(jsonb_build_array(p_payment_id,p_allocations)::text); req operation_requests; begin
 select * into req from operation_requests where id=p_request_id and user_id=u;
 if found then if req.operation<>'allocate_credit' or req.payload_hash<>fingerprint then raise exception '此操作已儲存，請重新載入'; end if; return true; end if;
 perform public.allocate_credit(p_payment_id,p_allocations);
 insert into operation_requests(id,user_id,operation,payload_hash,result) values(p_request_id,u,'allocate_credit',fingerprint,'true'); return true;
end $$;
revoke all on function public.save_venue(uuid,jsonb),public.save_course(uuid,uuid,jsonb,jsonb,integer,boolean,uuid,date,text,integer[],date,text),public.allocate_credit_v2(uuid,uuid,jsonb) from public,anon;
grant execute on function public.save_venue(uuid,jsonb),public.save_course(uuid,uuid,jsonb,jsonb,integer,boolean,uuid,date,text,integer[],date,text),public.allocate_credit_v2(uuid,uuid,jsonb) to authenticated;
revoke all on all functions in schema private from public,anon,authenticated;

-- Keep the same RPC and old response keys for already-installed clients.
create or replace function public.get_workspace() returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
 select jsonb_build_object('schema_version',2,'profile',(select to_jsonb(p) from profiles p where p.id=auth.uid()),'data',jsonb_build_object(
 'venues',coalesce((select jsonb_agg(to_jsonb(t)) from venues t where user_id=auth.uid()),'[]'),
 'students',coalesce((select jsonb_agg(to_jsonb(t)) from students t where user_id=auth.uid()),'[]'),
 'payers',coalesce((select jsonb_agg(to_jsonb(t)) from payers t where user_id=auth.uid()),'[]'),
 'organizations',coalesce((select jsonb_agg(to_jsonb(t)) from organizations t where user_id=auth.uid()),'[]'),
 'student_payers',coalesce((select jsonb_agg(to_jsonb(t)) from student_payers t where user_id=auth.uid()),'[]'),
 'lessons',coalesce((select jsonb_agg(to_jsonb(t)) from lessons t where user_id=auth.uid()),'[]'),
 'lesson_attendees',coalesce((select jsonb_agg(to_jsonb(t)) from lesson_attendees t where user_id=auth.uid()),'[]'),
 'recurrence_rules',coalesce((select jsonb_agg(to_jsonb(t)) from recurrence_rules t where user_id=auth.uid()),'[]'),
 'receivables',coalesce((select jsonb_agg(to_jsonb(t)) from receivables t where user_id=auth.uid()),'[]'),
 'payments',coalesce((select jsonb_agg(to_jsonb(t)) from payments t where user_id=auth.uid()),'[]'),
 'payment_allocations',coalesce((select jsonb_agg(to_jsonb(t)) from payment_allocations t where user_id=auth.uid()),'[]'),
 'refunds',coalesce((select jsonb_agg(to_jsonb(t)) from refunds t where user_id=auth.uid()),'[]'),
 'expenses',coalesce((select jsonb_agg(to_jsonb(t)) from expenses t where user_id=auth.uid()),'[]'),
 'payment_methods',coalesce((select jsonb_agg(to_jsonb(t)) from payment_methods t where user_id=auth.uid()),'[]'),
 'invoices',coalesce((select jsonb_agg(to_jsonb(t)) from invoices t where user_id=auth.uid()),'[]'),
 'invoice_items',coalesce((select jsonb_agg(to_jsonb(t)) from invoice_items t where user_id=auth.uid()),'[]'),
 'lesson_change_logs',coalesce((select jsonb_agg(to_jsonb(t)) from lesson_change_logs t where user_id=auth.uid()),'[]'),
 'venue_categories',coalesce((select jsonb_agg(to_jsonb(t) order by sort_order,id) from venue_categories t where user_id=auth.uid()),'[]'),
 'class_types',coalesce((select jsonb_agg(to_jsonb(t) order by sort_order,id) from class_types t where user_id=auth.uid()),'[]'),
 'expense_categories',coalesce((select jsonb_agg(to_jsonb(t) order by sort_order,id) from expense_categories t where user_id=auth.uid()),'[]')));
$$;
revoke all on function public.get_workspace() from public,anon;
grant execute on function public.get_workspace() to authenticated;
notify pgrst, 'reload schema';
commit;
