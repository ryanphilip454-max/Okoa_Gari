create unique index one_open_request_per_customer on public.requests (customer_id)
where status not in ('completed', 'cancelled');;
