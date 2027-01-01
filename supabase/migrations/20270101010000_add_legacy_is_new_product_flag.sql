alter table public.products
  add column if not exists is_new boolean not null default false;

update public.products
set is_new = new_arrival
where is_new is distinct from new_arrival;

notify pgrst, 'reload schema';
