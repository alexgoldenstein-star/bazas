-- Correr esto en Supabase: Dashboard -> SQL Editor -> New query -> pegar y Run.
-- Crea el perfil publico (username) ligado a auth.users, y las tablas de
-- historial de partidas.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  played_at timestamptz not null default now(),
  total_rounds int not null
);

create table if not exists public.game_players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  username text not null,
  total_score int not null,
  position int not null, -- 1 = ganador
  is_winner boolean not null default false
);

create index if not exists idx_game_players_game on public.game_players(game_id);
create index if not exists idx_game_players_user on public.game_players(user_id);

-- RLS: cada usuario autenticado puede ver su propio perfil y las partidas
-- en las que participo (el backend escribe con la service role key, que
-- ignora RLS, asi que esto solo importa si en el futuro se consulta
-- directo desde el cliente).
alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.game_players enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "game_players_select_own_games" on public.game_players;
create policy "game_players_select_own_games" on public.game_players
  for select using (
    game_id in (
      select game_id from public.game_players where user_id = auth.uid()
    )
  );

drop policy if exists "games_select_if_participant" on public.games;
create policy "games_select_if_participant" on public.games
  for select using (
    id in (
      select game_id from public.game_players where user_id = auth.uid()
    )
  );
