create table public.request_locations (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.requests on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  status public.request_status not null,
  recorded_at timestamptz not null default now()
);
create index on public.request_locations (request_id, recorded_at);

alter table public.request_locations enable row level security;
revoke all on public.request_locations from anon, authenticated;
grant select on public.request_locations to authenticated;
grant all on public.request_locations to service_role;

create policy read_request_locations on public.request_locations for select to authenticated
  using (exists (select 1 from public.requests r where r.id = request_id
    and (r.customer_id = (select auth.uid()) or r.truck_id = public.my_truck_id())));

create or replace function public.update_my_location(p_lat double precision, p_lng double precision)
returns void language sql security definer set search_path = public as $$
  update trucks set lat = p_lat, lng = p_lng, location_at = now() where driver_id = auth.uid();
  update requests set customer_lat = p_lat, customer_lng = p_lng
   where customer_id = auth.uid() and status in ('accepted','on_the_way');
  insert into request_locations (request_id, lat, lng, status)
  select r.id, p_lat, p_lng, r.status from requests r join trucks t on t.id = r.truck_id
   where t.driver_id = auth.uid() and r.status in ('on_the_way','arrived','towing'); $$;

alter publication supabase_realtime add table public.request_locations;;
