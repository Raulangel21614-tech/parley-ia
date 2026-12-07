-- ============================================================
-- Kalshi Sports Analyzer — esquema de base de datos (Supabase / Postgres)
-- Ejecutar completo en: Supabase > SQL Editor > New query > Run
--
-- Modelo de seguridad:
--   * El frontend (clave "anon", pública por diseño) SOLO puede leer.
--   * Solo el backend (GitHub Actions con la "service_role" key, guardada
--     en GitHub Secrets) puede escribir. service_role ignora RLS.
--   * Las suscripciones push se registran mediante funciones controladas.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- Estado de cada fuente de datos ----------
create table if not exists sources_status (
  source        text primary key,            -- 'kalshi', 'mlb_statsapi', 'nflverse', ...
  label         text not null,
  ok            boolean not null default false,
  last_attempt  timestamptz,
  last_success  timestamptz,
  last_error    text,
  message       text                          -- p.ej. "cuota diaria agotada"
);

-- ---------- Parley diario ----------
-- status:
--   'published'  -> dos selecciones válidas publicadas
--   'no_parlay'  -> se analizó y NO hay dos oportunidades válidas
--   'draft'      -> en preparación (no se muestra como oficial)
--   'invalidated'-> publicado y después invalidado (se conserva)
create table if not exists parlays (
  id                  uuid primary key default gen_random_uuid(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  analyzed_at         timestamptz not null default now(),
  target_date         date not null,
  status              text not null check (status in ('published','no_parlay','draft','invalidated')),
  combined_decimal    numeric(8,4),    -- 1 / (ask1 * ask2)   (ilustrativa)
  joint_prob          numeric(6,5),    -- prob. conjunta del modelo, ajustada por correlación
  joint_prob_low      numeric(6,5),
  joint_prob_high     numeric(6,5),
  joint_method        text,            -- 'independent_different_events' | 'joint_simulation' | ...
  correlation         numeric(6,4),    -- correlación estimada (null = no estimable)
  correlation_note    text,
  native_combo_ticker text,            -- combinada nativa de Kalshi, si existe para esas 2 patas
  native_combo_ask    numeric(6,4),
  candidates_count    integer,         -- mercados evaluados en esta ejecución
  reasoning           jsonb,           -- ver docs/DATA_CONTRACT.md
  message             text             -- texto explicativo cuando status = 'no_parlay'
);
create index if not exists parlays_date_idx on parlays (target_date desc, created_at desc);

-- ---------- Predicciones (inmutables en sus campos originales) ----------
-- kind: 'parlay_leg' | 'live' | 'tracking'
create table if not exists predictions (
  id                 uuid primary key default gen_random_uuid(),
  created_at         timestamptz not null default now(),
  kind               text not null check (kind in ('parlay_leg','live','tracking')),
  parlay_id          uuid references parlays(id),
  leg_index          smallint,
  -- evento
  sport              text not null,      -- 'soccer' | 'baseball' | 'football' | 'basketball' | ...
  competition        text not null,      -- 'MLB', 'NBA', 'NFL', 'EPL', ...
  event_name         text not null,
  event_start        timestamptz,
  -- sujeto
  subject_type       text not null check (subject_type in ('player','team','game')),
  subject_name       text not null,
  subject_team       text,
  opponent           text,
  image_url          text,               -- solo si procede de una fuente fiable
  image_source       text,
  -- contrato exacto de Kalshi
  market_ticker      text not null,
  event_ticker       text,
  series_ticker      text,
  market_title       text not null,
  market_type        text not null,      -- 'moneyline','spread','total','btts','player_points',...
  line               numeric(8,2),
  side               text not null check (side in ('yes','no')),
  rules_text         text,
  close_time         timestamptz,
  kalshi_url         text,
  -- precio observado al publicar
  price_ask          numeric(6,4) not null,  -- precio de compra disponible (lado elegido)
  price_bid          numeric(6,4),
  depth_at_ask       numeric(12,2),           -- contratos disponibles a ese precio
  fee_per_contract   numeric(6,4),
  implied_prob       numeric(6,5),
  -- modelo
  model_prob         numeric(6,5) not null,
  model_prob_low     numeric(6,5),
  model_prob_high    numeric(6,5),
  ev_per_contract    numeric(7,4),            -- p - ask - fee
  light              text not null check (light in ('green','yellow','red')),
  light_reasons      jsonb,                   -- lista de criterios cumplidos / fallados
  model_name         text not null,
  model_version      text not null,
  model_validated    boolean not null default false,
  summary            text not null,
  explanation        jsonb,                   -- ver docs/DATA_CONTRACT.md
  sources            jsonb,                   -- [{name,url,fetched_at}]
  analyzed_at        timestamptz not null default now(),
  -- estado posterior (lo único que se actualiza)
  current_status     text not null default 'active'
                       check (current_status in ('active','price_moved','invalidated','closed')),
  updated_at         timestamptz not null default now(),
  result             text check (result in ('won','lost','void')),
  result_value       numeric(10,2),           -- valor real de la estadística (si aplica)
  settled_at         timestamptz,
  profit_per_contract numeric(7,4)            -- 1 - ask - fee  /  -(ask + fee)
);
create index if not exists predictions_kind_idx on predictions (kind, created_at desc);
create index if not exists predictions_parlay_idx on predictions (parlay_id, leg_index);

-- Historial de cambios (la predicción original nunca se sobrescribe)
create table if not exists prediction_updates (
  id             bigint generated always as identity primary key,
  prediction_id  uuid not null references predictions(id),
  created_at     timestamptz not null default now(),
  field          text not null,
  old_value      text,
  new_value      text,
  reason         text
);

-- ---------- Mercados analizados (pestaña Análisis) ----------
create table if not exists candidates (
  id             bigint generated always as identity primary key,
  run_id         uuid not null,
  run_at         timestamptz not null default now(),
  sport          text not null,
  competition    text,
  event_name     text,
  event_start    timestamptz,
  subject_name   text,
  market_ticker  text not null,
  market_title   text,
  market_type    text,
  line           numeric(8,2),
  side           text,
  price_ask      numeric(6,4),
  depth_at_ask   numeric(12,2),
  model_prob     numeric(6,5),
  ev_per_contract numeric(7,4),
  light          text check (light in ('green','yellow','red')),
  reject_reason  text,
  model_validated boolean
);
create index if not exists candidates_run_idx on candidates (run_at desc);

-- ---------- Métricas de los modelos (validación) ----------
create table if not exists model_metrics (
  id              bigint generated always as identity primary key,
  evaluated_at    timestamptz not null default now(),
  model_name      text not null,
  model_version   text not null,
  sport           text not null,
  market_type     text not null,
  n               integer not null,
  brier           numeric(7,5),
  brier_market    numeric(7,5),   -- Brier del precio de Kalshi sobre los mismos casos
  log_loss        numeric(7,5),
  calibration     jsonb,          -- [{bin_low,bin_high,n,mean_pred,freq}]
  validated       boolean not null default false,
  method          text            -- 'walk_forward_backtest' | 'live_results'
);

-- ---------- Ajustes públicos (umbrales del semáforo, etc.) ----------
create table if not exists settings (
  key    text primary key,
  value  jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------- Suscripciones Web Push ----------
create table if not exists push_subscriptions (
  endpoint    text primary key,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now(),
  enabled     boolean not null default true,
  last_error  text
);

-- ============================================================
-- Row Level Security
-- ============================================================
alter table sources_status     enable row level security;
alter table parlays            enable row level security;
alter table predictions        enable row level security;
alter table prediction_updates enable row level security;
alter table candidates         enable row level security;
alter table model_metrics      enable row level security;
alter table settings           enable row level security;
alter table push_subscriptions enable row level security;   -- sin políticas: anon no puede leerla

do $$
declare t text;
begin
  foreach t in array array['sources_status','parlays','predictions','prediction_updates',
                           'candidates','model_metrics','settings']
  loop
    execute format('drop policy if exists "public read" on %I', t);
    execute format('create policy "public read" on %I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- Los borradores no son públicos
drop policy if exists "public read" on parlays;
create policy "public read" on parlays for select to anon, authenticated using (status <> 'draft');

-- Registro / baja de suscripciones push sin exponer la tabla
create or replace function push_subscribe(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then
    raise exception 'endpoint inválido';
  end if;
  if (select count(*) from push_subscriptions) >= 50 then
    raise exception 'límite de suscripciones alcanzado';
  end if;
  insert into push_subscriptions(endpoint, p256dh, auth, enabled)
  values (p_endpoint, p_p256dh, p_auth, true)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, enabled = true;
end $$;

create or replace function push_unsubscribe(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  update push_subscriptions set enabled = false where endpoint = p_endpoint;
$$;

revoke all on function push_subscribe(text,text,text) from public;
revoke all on function push_unsubscribe(text) from public;
grant execute on function push_subscribe(text,text,text) to anon;
grant execute on function push_unsubscribe(text) to anon;

-- Ajustes por defecto del semáforo (editables desde backend/config.yaml)
insert into settings(key, value) values
 ('light_thresholds', '{"green_min_ev":0.03,"yellow_min_ev":0.01,"min_depth_contracts":50,"max_spread":0.06,"max_unvalidated_gap":0.12,"require_validated_model_for_green":true}'),
 ('parlay_rules',     '{"target_decimal":2.0,"min_decimal":1.7,"max_decimal":2.6,"publish_hours_before":2}')
on conflict (key) do nothing;
