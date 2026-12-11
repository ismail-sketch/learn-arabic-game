-- Схема контента. Выполнить один раз в Supabase SQL Editor.
-- Не хранит священные тексты: только проверяемые учебные слова.

create table if not exists public.learning_words (
  id uuid primary key default gen_random_uuid(),
  arabic text not null,
  meaning_ru text not null,
  category text not null default 'general',
  image_url text,
  audio_url text,
  scope text not null default 'published' check (scope in ('private', 'published')),
  status text not null default 'draft' check (status in ('draft', 'checked', 'published', 'archived')),
  owner_id uuid,
  checked_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.learning_words add column if not exists emoji text;

create index if not exists learning_words_public_idx
  on public.learning_words (scope, status, updated_at desc);

-- Сочетания букв для тренажёра чтения. Добавляет только админ через
-- /api/readings; видны всем семьям. Транскрипция хранится сразу с арабским
-- текстом, чтобы не пересчитывать её на клиенте.
create table if not exists public.learning_readings (
  id uuid primary key default gen_random_uuid(),
  arabic text not null,
  translit text not null,
  scope text not null default 'published' check (scope in ('private', 'published')),
  status text not null default 'published' check (status in ('draft', 'checked', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists learning_readings_public_idx
  on public.learning_readings (scope, status, updated_at desc);

-- Авторизация семей и роли. Создание пользователей выполняется только через
-- Supabase Auth/Vercel API, а не из frontend.
create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.family_members (
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'parent' check (role in ('parent', 'admin')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (family_id, user_id)
);

create table if not exists public.registration_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Текущее состояние приложения семьи. Доступ к нему идёт только через
-- Vercel API, где проверяются cookie-сессия и членство в семье.
create table if not exists public.family_app_state (
  family_id uuid primary key references public.families(id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

create unique index if not exists registration_requests_pending_email_idx
  on public.registration_requests (lower(email)) where status = 'pending';

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.registration_requests enable row level security;
alter table public.family_app_state enable row level security;

alter table public.family_members add column if not exists active boolean not null default true;

alter table public.learning_words enable row level security;

alter table public.learning_readings enable row level security;

-- Публичное приложение видит только опубликованные общие слова.
drop policy if exists "published words are readable" on public.learning_words;
create policy "published words are readable"
  on public.learning_words for select
  using (scope = 'published' and status = 'published');

-- Публичное приложение видит только опубликованные сочетания для чтения.
drop policy if exists "published readings are readable" on public.learning_readings;
create policy "published readings are readable"
  on public.learning_readings for select
  using (scope = 'published' and status = 'published');

-- Записи через Vercel API используют server-only service role key.
-- Никогда не помещайте service role key во frontend или GitHub.

insert into storage.buckets (id, name, public)
values ('learning-media', 'learning-media', true)
on conflict (id) do nothing;

-- Картинки встроенных слов, загруженные админом через /api/word-images.
-- Ключ — id буквы/слова из frontend (alif, ba, ...). Чтение идёт через
-- Vercel API под service role, поэтому публичная политика здесь не нужна,
-- но она не мешает и оставляет данные читаемыми для будущего редактора.
create table if not exists public.word_images (
  key text primary key,
  url text not null,
  path text not null,
  updated_at timestamptz not null default now()
);

alter table public.word_images enable row level security;

drop policy if exists "word images are readable" on public.word_images;
create policy "word images are readable"
  on public.word_images for select
  using (true);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists learning_words_updated_at on public.learning_words;
create trigger learning_words_updated_at
before update on public.learning_words
for each row execute function public.set_updated_at();

drop trigger if exists learning_readings_updated_at on public.learning_readings;
create trigger learning_readings_updated_at
before update on public.learning_readings
for each row execute function public.set_updated_at();
