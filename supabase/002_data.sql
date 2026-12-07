-- ============================================================
-- 002 — Datos de mercados y estadísticas deportivas (ETAPA 3)
-- Ejecutar DESPUÉS de schema.sql, en Supabase > SQL Editor.
-- Todo es información pública: lectura abierta, escritura solo backend.
-- ============================================================

-- ---------- Kalshi: snapshot de mercados deportivos abiertos ----------
create table if not exists kalshi_markets (
  ticker              text primary key,
  event_ticker        text not null,
  series_ticker       text not null,
  sport               text not null,
  league              text not null,
  market_type         text not null,
  stat_key            text,             -- 'pts','reb','ast','3pm','pass_yds',...
  title               text not null,
  yes_sub_title       text,
  event_title         text,
  subject_name        text,             -- jugador o equipo extraído del contrato
  strike_type         text,
  floor_strike        numeric(10,2),
  cap_strike          numeric(10,2),
  occurrence_datetime timestamptz,
  close_time          timestamptz,
  status              text,
  result              text,             -- 'yes' | 'no' | '' (Kalshi)
  yes_bid             numeric(6,4),
  yes_ask             numeric(6,4),
  no_bid              numeric(6,4),
  no_ask              numeric(6,4),
  yes_ask_size        numeric(14,2),    -- contratos disponibles al ask de SÍ
  no_ask_size         numeric(14,2),    -- = tamaño del bid de SÍ
  last_price          numeric(6,4),
  volume              numeric(16,2),
  volume_24h          numeric(16,2),
  open_interest       numeric(16,2),
  fee_multiplier      numeric(6,3) not null default 1,
  rules_primary       text,
  custom_strike       jsonb,
  matched_event_id    text,             -- sport_events.id
  matched_team_id     text,
  matched_player_id   text,
  match_note          text,
  first_seen          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists km_event_idx on kalshi_markets (event_ticker);
create index if not exists km_occ_idx on kalshi_markets (occurrence_datetime);
create index if not exists km_league_idx on kalshi_markets (league, market_type);

-- Historial de precios (para detectar movimientos y validar sin mirar al futuro)
create table if not exists kalshi_price_history (
  ticker     text not null,
  ts         timestamptz not null default now(),
  yes_bid    numeric(6,4),
  yes_ask    numeric(6,4),
  yes_ask_size numeric(14,2),
  no_ask_size  numeric(14,2),
  primary key (ticker, ts)
);

-- Cobertura: series de Kalshi vistas y si están soportadas
create table if not exists kalshi_series_coverage (
  series_ticker text primary key,
  title         text,
  supported     boolean not null,
  open_markets  integer,
  updated_at    timestamptz not null default now()
);

-- ---------- Deportes ----------
create table if not exists teams (
  id            text primary key,         -- 'espn:nba:10' | 'mlb:147'
  league        text not null,
  abbr          text,
  location      text,
  name          text,
  display_name  text,
  logo_url      text,
  updated_at    timestamptz not null default now()
);

create table if not exists players (
  id            text primary key,         -- 'espn:nba:3155526'
  league        text not null,
  name          text not null,
  team_id       text,
  position      text,
  headshot_url  text,
  updated_at    timestamptz not null default now()
);
create index if not exists players_name_idx on players (league, lower(name));

create table if not exists sport_events (
  id            text primary key,         -- 'espn:nba:401937096'
  source        text not null,
  league        text not null,
  sport         text not null,
  season        integer,
  season_type   text,
  start_time    timestamptz not null,
  status        text,                     -- 'scheduled' | 'in_progress' | 'final' | 'postponed' | ...
  status_detail text,
  home_team_id  text,
  away_team_id  text,
  home_score    integer,
  away_score    integer,
  venue         text,
  neutral_site  boolean,
  extra         jsonb,                    -- p.ej. lanzadores probables (MLB)
  boxscore_loaded boolean not null default false,
  updated_at    timestamptz not null default now()
);
create index if not exists se_league_time_idx on sport_events (league, start_time);

create table if not exists team_game_stats (
  event_id      text not null references sport_events(id),
  team_id       text not null,
  league        text not null,
  game_time     timestamptz not null,
  is_home       boolean,
  opponent_id   text,
  points_for    integer,
  points_against integer,
  stats         jsonb,
  primary key (event_id, team_id)
);
create index if not exists tgs_team_idx on team_game_stats (team_id, game_time desc);

create table if not exists player_game_stats (
  event_id      text not null references sport_events(id),
  player_id     text not null,
  team_id       text,
  league        text not null,
  game_time     timestamptz not null,
  is_home       boolean,
  opponent_id   text,
  starter       boolean,
  did_not_play  boolean,
  minutes       numeric(6,2),
  stats         jsonb,                    -- {"pts":32,"reb":2,"ast":0,"3pm":3,...}
  primary key (event_id, player_id)
);
create index if not exists pgs_player_idx on player_game_stats (player_id, game_time desc);

-- Lesiones: foto actual por liga (se reemplaza en cada recolección)
create table if not exists injuries_current (
  league        text not null,
  player_name   text not null,
  player_id     text,
  team_id       text,
  status        text,                     -- 'Out','Questionable','Doubtful','Day-To-Day',...
  detail        text,
  reported_at   timestamptz,
  source        text not null,
  fetched_at    timestamptz not null default now(),
  primary key (league, player_name)
);

-- ---------- Seguridad ----------
do $$
declare t text;
begin
  foreach t in array array['kalshi_markets','kalshi_price_history','kalshi_series_coverage','teams','players',
                           'sport_events','team_game_stats','player_game_stats','injuries_current']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "public read" on %I', t);
    execute format('create policy "public read" on %I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- Limpieza para no agotar los 500 MB del plan gratuito
create or replace function prune_old_data() returns void language sql security definer set search_path = public as $$
  delete from kalshi_price_history where ts < now() - interval '7 days';
  delete from kalshi_markets where status in ('settled','finalized','closed') and updated_at < now() - interval '60 days'
    and ticker not in (select market_ticker from predictions);
  delete from candidates where run_at < now() - interval '30 days';
$$;
-- Supabase concede EXECUTE a anon y authenticated por defecto: solo el backend (service_role) puede limpiar
revoke all on function prune_old_data() from public, anon, authenticated;
