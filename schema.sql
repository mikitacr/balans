begin;

create table if not exists public.balans_rules (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  category text not null check (category in ('Продукты', 'Кафе', 'Транспорт', 'Дом', 'Подписки', 'Здоровье', 'Покупки', 'Развлечения', 'Другое')),
  amount_cents bigint not null check (amount_cents between 1 and 99999999999),
  starts_on date not null check (starts_on between date '1900-01-01' and date '2200-12-31'),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.balans_entries (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  kind text not null check (kind in ('income', 'expense')),
  category text not null check (
    (kind = 'income' and category in ('Зарплата', 'Подработка', 'Подарок', 'Возврат', 'Другое')) or
    (kind = 'expense' and category in ('Продукты', 'Кафе', 'Транспорт', 'Дом', 'Подписки', 'Здоровье', 'Покупки', 'Развлечения', 'Другое'))
  ),
  amount_cents bigint not null check (amount_cents between 1 and 99999999999),
  happened_on date not null check (happened_on between date '1900-01-01' and date '2200-12-31'),
  note text not null default '' check (char_length(note) <= 240),
  rule_id uuid,
  planned_month date check (
    planned_month is null or (
      extract(day from planned_month) = 1 and
      planned_month between date '1900-01-01' and date '2200-12-01'
    )
  ),
  created_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, rule_id) references public.balans_rules(user_id, id) on delete set null (rule_id),
  check (rule_id is null or (kind = 'expense' and planned_month is not null))
);

create unique index if not exists balans_single_payment_per_month
  on public.balans_entries (user_id, rule_id, planned_month) where rule_id is not null;

alter table public.balans_rules enable row level security;
alter table public.balans_entries enable row level security;

revoke all privileges on table public.balans_rules, public.balans_entries from public, anon, authenticated;
grant select, insert, update, delete on table public.balans_rules, public.balans_entries to authenticated;

drop policy if exists balans_own_rules on public.balans_rules;
create policy balans_own_rules on public.balans_rules for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists balans_own_entries on public.balans_entries;
create policy balans_own_entries on public.balans_entries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

commit;
