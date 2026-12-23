create type user_role      as enum ('customer','driver');
create type truck_type     as enum ('flatbed','hook');
create type request_status as enum ('searching','awaiting_deposit','accepted','on_the_way','arrived','towing','delivered','completed','cancelled');
create type offer_status   as enum ('pending','accepted','rejected','expired');
create type payment_kind   as enum ('deposit','balance');
create type payment_status as enum ('pending','success','failed');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  role user_role not null,
  full_name text not null,
  phone text not null unique check (phone ~ '^\+254[17][0-9]{8}$'),
  created_at timestamptz not null default now()
);

create table rates (
  truck_type truck_type primary key,
  base_fee int not null check (base_fee > 0),
  included_km numeric(4,1) not null,
  per_km int not null check (per_km > 0)
);
insert into rates values ('flatbed',4000,5,150), ('hook',2500,5,120);

create table trucks (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null unique references profiles,
  plate text not null unique,
  type truck_type not null references rates,
  is_approved boolean not null default false,
  is_available boolean not null default false,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  location_at timestamptz
);

create table requests (
  id uuid primary key default gen_random_uuid(),
  receipt_no bigint generated always as identity unique,
  customer_id uuid not null references profiles,
  truck_id uuid references trucks,
  truck_type truck_type not null references rates,
  vehicle_reg text not null,
  vehicle_model text not null,
  problem text not null,
  pickup_label text not null,
  pickup_lat double precision not null,
  pickup_lng double precision not null,
  dropoff_label text not null,
  dropoff_lat double precision not null,
  dropoff_lng double precision not null,
  customer_lat double precision,
  customer_lng double precision,
  distance_km numeric(6,2) not null check (distance_km >= 0),
  total_amount int not null check (total_amount > 0),
  deposit_amount int not null check (deposit_amount > 0 and deposit_amount < total_amount),
  status request_status not null default 'searching',
  deposit_due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on requests (customer_id, created_at desc);
create index on requests (truck_id, created_at desc);
create unique index one_active_job_per_truck on requests (truck_id)
  where status in ('awaiting_deposit','accepted','on_the_way','arrived','towing');

create table job_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references requests on delete cascade,
  truck_id uuid not null references trucks,
  status offer_status not null default 'pending',
  reason text,
  expires_at timestamptz not null default now() + interval '2 minutes',
  created_at timestamptz not null default now(),
  unique (request_id, truck_id),
  check (status <> 'rejected' or reason is not null)
);
create unique index one_pending_offer on job_offers (request_id) where status = 'pending';
create index on job_offers (truck_id, status);

create table payments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references requests,
  kind payment_kind not null,
  amount int not null check (amount > 0),
  phone text not null,
  reference text not null unique,
  status payment_status not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index on payments (request_id);
create unique index one_live_payment on payments (request_id, kind) where status <> 'failed';

create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, role, full_name, phone)
  values (new.id, (new.raw_user_meta_data->>'role')::user_role,
          new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'phone');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

create function enforce_truck_cap() returns trigger
language plpgsql set search_path = public as $$
begin
  lock table trucks in share row exclusive mode;
  if (select count(*) from trucks) >= 5 then raise exception 'Maximum of 5 trucks reached'; end if;
  return new;
end $$;
create trigger truck_cap before insert on trucks
  for each row execute function enforce_truck_cap();

create function touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;
create trigger requests_touch before update on requests
  for each row execute function touch_updated_at();

create function my_truck_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from trucks where driver_id = auth.uid() $$;

create function can_see_request(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from requests r where r.id = rid and (
    r.customer_id = auth.uid()
    or r.truck_id = my_truck_id()
    or exists (select 1 from job_offers o where o.request_id = r.id
               and o.truck_id = my_truck_id() and o.status = 'pending'))) $$;

alter table profiles   enable row level security;
alter table rates      enable row level security;
alter table trucks     enable row level security;
alter table requests   enable row level security;
alter table job_offers enable row level security;
alter table payments   enable row level security;

revoke all on profiles, rates, trucks, requests, job_offers, payments from anon, authenticated;
grant select on profiles, rates, trucks, requests, job_offers, payments to authenticated;
grant all on profiles, rates, trucks, requests, job_offers, payments to service_role;

create policy read_rates on rates for select to authenticated using (true);
create policy read_requests on requests for select to authenticated using (can_see_request(id));
create policy read_offers on job_offers for select to authenticated
  using (truck_id = my_truck_id()
         or exists (select 1 from requests r where r.id = request_id and r.customer_id = (select auth.uid())));
create policy read_payments on payments for select to authenticated
  using (exists (select 1 from requests r where r.id = request_id
                 and (r.customer_id = (select auth.uid()) or r.truck_id = my_truck_id())));
create policy read_trucks on trucks for select to authenticated
  using (driver_id = (select auth.uid()) or exists (
    select 1 from requests r where r.truck_id = trucks.id and r.customer_id = (select auth.uid())
    and r.status in ('awaiting_deposit','accepted','on_the_way','arrived','towing')));
create policy read_profiles on profiles for select to authenticated
  using (id = (select auth.uid())
    or exists (select 1 from trucks t where t.driver_id = profiles.id)
    or exists (select 1 from requests r where r.customer_id = profiles.id));

create function nearby_trucks(p_lat double precision, p_lng double precision, p_type truck_type)
returns table (truck_id uuid, plate text, driver_name text, distance_km numeric)
language sql stable security definer set search_path = public as $$
  select t.id, t.plate, p.full_name,
    round((6371 * 2 * asin(sqrt(
      power(sin(radians(t.lat - p_lat)/2),2) +
      cos(radians(p_lat)) * cos(radians(t.lat)) * power(sin(radians(t.lng - p_lng)/2),2))))::numeric, 1) as km
  from trucks t join profiles p on p.id = t.driver_id
  where t.type = p_type and t.is_approved and t.is_available and t.lat is not null and t.lng is not null
    and t.location_at > now() - interval '10 minutes'
    and not exists (select 1 from requests r where r.truck_id = t.id
      and r.status in ('awaiting_deposit','accepted','on_the_way','arrived','towing'))
  order by km $$;

create function update_my_location(p_lat double precision, p_lng double precision)
returns void language sql security definer set search_path = public as $$
  update trucks set lat = p_lat, lng = p_lng, location_at = now() where driver_id = auth.uid();
  update requests set customer_lat = p_lat, customer_lng = p_lng
   where customer_id = auth.uid() and status in ('accepted','on_the_way'); $$;

revoke execute on function handle_new_user(), enforce_truck_cap(), touch_updated_at() from public, anon, authenticated;
revoke execute on function nearby_trucks(double precision, double precision, truck_type),
  update_my_location(double precision, double precision), my_truck_id(), can_see_request(uuid) from public, anon;
grant execute on function nearby_trucks(double precision, double precision, truck_type),
  update_my_location(double precision, double precision), my_truck_id(), can_see_request(uuid) to authenticated;

alter publication supabase_realtime add table requests, job_offers, trucks, payments;

create extension if not exists pg_cron;
select cron.schedule('expire-stale', '30 seconds', $$
  update public.job_offers set status = 'expired' where status = 'pending' and expires_at < now();
  update public.requests r set status = 'searching', truck_id = null, deposit_due_at = null
   where r.status = 'awaiting_deposit' and r.deposit_due_at < now()
     and not exists (select 1 from public.payments p where p.request_id = r.id and p.status <> 'failed');
$$);;
