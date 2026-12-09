-- Validate payment status on the courses actually changed, including future series.
begin;
create or replace function public.save_course(p_request_id uuid,p_lesson_id uuid,p_data jsonb,p_attendees jsonb,p_version integer,p_allow_conflicts boolean,
 p_payment_id uuid default null,p_paid_on date default null,p_method text default 'transfer',p_weekdays integer[] default null,p_until date default null,p_scope text default 'single') returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid=private.lock_owner(); fingerprint text=md5(jsonb_build_array(p_lesson_id,p_data,p_attendees,p_version,p_allow_conflicts,p_payment_id,p_paid_on,p_method,p_weekdays,p_until,p_scope)::text); req operation_requests; ids uuid[]='{}'; item jsonb; lid uuid; d date; startday date; l lessons; anchor lessons; delta interval; duration interval; r receivables; amount bigint; total bigint=0; payer uuid; allocations jsonb='[]'; begin
 select * into req from operation_requests where id=p_request_id and user_id=u;
 if found then if req.operation<>'save_course' or req.payload_hash<>fingerprint then raise exception '此操作已儲存，請重新載入後再修改'; end if; return (req.result->>'lesson_id')::uuid; end if;
 if coalesce(p_data->>'payment_status','') not in ('paid','unpaid','waived') then raise exception '請選擇收款狀態'; end if;
 select * into anchor from lessons where id=p_lesson_id and user_id=u;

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
 if p_data->>'payment_status'='unpaid' and exists(select 1 from receivables due_r where due_r.user_id=u and due_r.lesson_id=any(ids) and due_r.amount>0 and private.paid(due_r.id)>=due_r.amount) then raise exception '此課程已有收款，請先退款或作廢錯誤收款，不能直接改為未收款'; end if;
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

notify pgrst, 'reload schema';
commit;
