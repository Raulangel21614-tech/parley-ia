-- Cesta del parlay de Stats IA: jugadas elegidas en cada teléfono, para vigilarlas con la app cerrada.
-- Solo añade una tabla y una función; no toca nada de lo que ya existe. Se puede ejecutar más de una vez.
-- La clave pública no puede leer ni escribir la tabla: solo guardar su propia cesta mediante la función.
create table if not exists stats_baskets (
  endpoint    text not null,
  day         date not null,
  p256dh      text not null,
  auth        text not null,
  picks       jsonb not null,
  seen        jsonb not null default '{}',   -- lo último avisado de cada jugada (solo lo escribe el servidor)
  updated_at  timestamptz not null default now(),
  primary key (endpoint, day)
);
alter table stats_baskets enable row level security;   -- sin políticas: nadie la lee con la clave pública

create or replace function stats_basket_save(p_endpoint text, p_p256dh text, p_auth text, p_day date, p_picks jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if length(p_endpoint) > 1000 or p_endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|googleapis\.com|mozilla\.com|windows\.com)/' then
    raise exception 'endpoint inválido';
  end if;
  if jsonb_typeof(p_picks) is distinct from 'array' or jsonb_array_length(p_picks) > 20 or length(p_picks::text) > 8000
     or length(p_p256dh) > 200 or length(p_auth) > 100 or abs(p_day - current_date) > 2 then
    raise exception 'cesta inválida';
  end if;
  if jsonb_array_length(p_picks) = 0 then
    delete from stats_baskets where endpoint = p_endpoint and day = p_day;
    return;
  end if;
  delete from stats_baskets where day < current_date - 3;
  if (select count(*) from stats_baskets) >= 200 then
    raise exception 'límite de cestas alcanzado';
  end if;
  insert into stats_baskets(endpoint, day, p256dh, auth, picks) values (p_endpoint, p_day, p_p256dh, p_auth, p_picks)
  on conflict (endpoint, day) do update set p256dh = excluded.p256dh, auth = excluded.auth, picks = excluded.picks, updated_at = now();
end $$;
revoke all on function stats_basket_save(text,text,text,date,jsonb) from public;
grant execute on function stats_basket_save(text,text,text,date,jsonb) to anon;
