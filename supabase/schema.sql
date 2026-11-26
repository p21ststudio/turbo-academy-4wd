-- =====================================================================
-- Turbo Academy 4WD — Supabase PostgreSQL Schema & Row-Level Security
-- วิธีใช้: คัดลอกโค้ดทั้งหมดนี้ไปวางใน Supabase Dashboard > SQL Editor > กด Run
-- =====================================================================

-- 1. ตารางข้อมูลโปรไฟล์ผู้เล่น (ผูก 1:1 กับ auth.users)
create table if not exists public.profiles (
  uid uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar_color text not null default '#2563EB' check (avatar_color ~ '^#[0-9a-fA-F]{6}$'),
  coins integer not null default 450 check (coins between 0 and 10000000),
  xp integer not null default 0 check (xp between 0 and 100000000),
  reputation integer not null default 0 check (reputation between 0 and 10000000),
  math_level smallint not null default 1 check (math_level between 1 and 6),
  science_level smallint not null default 1 check (science_level between 1 and 6),
  english_level smallint not null default 1 check (english_level between 1 and 6),
  art_level smallint not null default 1 check (art_level between 1 and 6),
  spatial_level smallint not null default 1 check (spatial_level between 1 and 6),
  general_level smallint not null default 1 check (general_level between 1 and 6),
  nutrition_level smallint not null default 1 check (nutrition_level between 1 and 6),
  health_level smallint not null default 1 check (health_level between 1 and 6),
  total_wins integer not null default 0 check (total_wins between 0 and 100000),
  total_races integer not null default 0 check (total_races between 0 and 100000),
  owned_part_ids text[] not null default array['body_aero_starter','motor_fa130','gear_4_1','tire_standard','roller_13mm_plastic','bat_alkaline']::text[] check (coalesce(array_length(owned_part_ids, 1), 0) between 1 and 120),
  part_levels jsonb not null default '{}'::jsonb,
  equipped_setup jsonb not null,
  boss_stage smallint not null default 1 check (boss_stage between 1 and 10),
  streak_count integer not null default 1 check (streak_count between 0 and 3650),
  last_play_date text not null check (char_length(last_play_date) <= 10),
  daily_missions_date text not null check (char_length(daily_missions_date) <= 10),
  daily_mission_progress jsonb not null default '{}'::jsonb,
  claimed_mission_ids text[] not null default '{}'::text[] check (coalesce(array_length(claimed_mission_ids, 1), 0) <= 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. ตารางประวัติการวิ่งส่วนตัว
create table if not exists public.race_history (
  id uuid primary key default gen_random_uuid(),
  uid uuid not null references auth.users(id) on delete cascade,
  track_id text not null check (char_length(track_id) between 1 and 40),
  mode text not null check (mode in ('practice', 'multiplayer', 'tournament', 'boss', 'custom')),
  lap_time_ms integer not null check (lap_time_ms between 3000 and 600000),
  rank smallint not null check (rank between 1 and 8),
  coins_earned integer not null check (coins_earned between 0 and 5000),
  course_out boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_race_history_uid_created
  on public.race_history (uid, created_at desc);

-- 3. ตารางกระดานผู้นำรายวัน (ทุกคนดูได้, แก้ได้เฉพาะสถิติตัวเอง)
create table if not exists public.daily_leaderboards (
  date_key text not null check (char_length(date_key) <= 10),
  uid uuid not null references auth.users(id) on delete cascade,
  racer_name text not null check (char_length(racer_name) between 1 and 40),
  car_name text not null check (char_length(car_name) between 1 and 50),
  body_color text not null check (body_color ~ '^#[0-9a-fA-F]{6}$'),
  daily_points integer not null default 0 check (daily_points between 0 and 100000),
  best_lap_ms integer not null check (best_lap_ms between 3000 and 600000),
  wins integer not null default 0 check (wins between 0 and 500),
  updated_at timestamptz not null default now(),
  primary key (date_key, uid)
);

create index if not exists idx_daily_leaderboards_points
  on public.daily_leaderboards (date_key, daily_points desc);

-- 4. ตารางทัวร์นาเมนต์ประจำสัปดาห์
create table if not exists public.weekly_tournaments (
  week_key text not null check (char_length(week_key) <= 12),
  uid uuid not null references auth.users(id) on delete cascade,
  racer_name text not null check (char_length(racer_name) between 1 and 40),
  car_name text not null check (char_length(car_name) between 1 and 50),
  motor_name text not null check (char_length(motor_name) between 1 and 50),
  gear_name text not null check (char_length(gear_name) between 1 and 40),
  best_lap_ms integer not null check (best_lap_ms between 3000 and 600000),
  score integer not null check (score between 0 and 100000),
  attempts integer not null default 1 check (attempts between 1 and 500),
  updated_at timestamptz not null default now(),
  primary key (week_key, uid)
);

create index if not exists idx_weekly_tournaments_lap
  on public.weekly_tournaments (week_key, best_lap_ms asc);

-- =====================================================================
-- เปิดใช้งาน Row Level Security (RLS) เพื่อความปลอดภัยของข้อมูล
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.race_history enable row level security;
alter table public.daily_leaderboards enable row level security;
alter table public.weekly_tournaments enable row level security;

-- Policies: profiles (อ่าน/สร้าง/แก้ไขได้เฉพาะเจ้าของบัญชี)
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = uid);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = uid);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = uid) with check (auth.uid() = uid);

-- Policies: race_history (อ่าน/บันทึกได้เฉพาะเจ้าของบัญชี)
drop policy if exists "race_history_select_own" on public.race_history;
create policy "race_history_select_own" on public.race_history
  for select using (auth.uid() = uid);

drop policy if exists "race_history_insert_own" on public.race_history;
create policy "race_history_insert_own" on public.race_history
  for insert with check (auth.uid() = uid);

-- Policies: daily_leaderboards (ดูอันดับได้ทุกคน รวมทั้ง Guest, บันทึกเฉพาะของตัวเอง)
drop policy if exists "daily_lb_select_all" on public.daily_leaderboards;
create policy "daily_lb_select_all" on public.daily_leaderboards
  for select using (true);

drop policy if exists "daily_lb_insert_own" on public.daily_leaderboards;
create policy "daily_lb_insert_own" on public.daily_leaderboards
  for insert with check (auth.uid() = uid);

drop policy if exists "daily_lb_update_own" on public.daily_leaderboards;
create policy "daily_lb_update_own" on public.daily_leaderboards
  for update using (auth.uid() = uid) with check (auth.uid() = uid);

-- Policies: weekly_tournaments (ดูอันดับได้ทุกคน รวมทั้ง Guest, บันทึกเฉพาะของตัวเอง)
drop policy if exists "weekly_tourney_select_all" on public.weekly_tournaments;
create policy "weekly_tourney_select_all" on public.weekly_tournaments
  for select using (true);

drop policy if exists "weekly_tourney_insert_own" on public.weekly_tournaments;
create policy "weekly_tourney_insert_own" on public.weekly_tournaments
  for insert with check (auth.uid() = uid);

drop policy if exists "weekly_tourney_update_own" on public.weekly_tournaments;
create policy "weekly_tourney_update_own" on public.weekly_tournaments
  for update using (auth.uid() = uid) with check (auth.uid() = uid);

-- =====================================================================
-- เปิดใช้งาน Supabase Realtime สำหรับอัปเดตโปรไฟล์และ Leaderboard สด
-- =====================================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daily_leaderboards'
  ) then
    alter publication supabase_realtime add table public.daily_leaderboards;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'weekly_tournaments'
  ) then
    alter publication supabase_realtime add table public.weekly_tournaments;
  end if;
end $$;
