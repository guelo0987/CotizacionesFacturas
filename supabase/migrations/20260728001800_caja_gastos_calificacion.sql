-- =====================================================================
-- Mi Caja, Gastos y calificación de clientes
-- =====================================================================
--
-- 1. `movimientos_capital`: el dinero que el dueño mete al negocio o saca
--    de él. Los números de «Mi Caja» salen de aquí y de los préstamos:
--      capital propio = aportes + reinversiones − retiros de capital
--      en la calle    = capital que los clientes todavía deben
--      disponible     = capital propio − en la calle
--    La ganancia (intereses + mora + facturas cobradas − gastos) se calcula
--    en la aplicación con los datos que ya existen; aquí sólo se guarda lo
--    que el dueño retira o reinvierte de ella.
--
-- 2. `gastos`: lo que el negocio gasta (gasolina, materiales…). Resta de la
--    ganancia y sale como salida en el cuadre del día.
--
-- 3. `clientes.calificacion`: de 1 a 5 estrellas, con un decimal. Vacía
--    mientras no se califique.
--
-- Ninguna fila existente cambia: son dos tablas nuevas y una columna que
-- empieza vacía.

-- ---------------------------------------------------------------------
-- 1. Movimientos de capital
-- ---------------------------------------------------------------------
create table if not exists public.movimientos_capital (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null default public.org_actual()
                  references public.organizaciones(id) on delete cascade,
  tipo            text not null
                  check (tipo in ('aporte', 'reinversion', 'retiro_ganancia', 'retiro_capital')),
  monto           numeric(14, 2) not null check (monto > 0),
  fecha           date not null default public.hoy_negocio(),
  nota            text check (nota is null or char_length(nota) <= 300),
  creado_por      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);

create index if not exists idx_movimientos_capital_org
  on public.movimientos_capital (organizacion_id, fecha);

alter table public.movimientos_capital enable row level security;

drop policy if exists "aislamiento por organizacion" on public.movimientos_capital;
create policy "aislamiento por organizacion" on public.movimientos_capital
  for all to authenticated
  using (organizacion_id = (select public.org_actual()))
  with check (organizacion_id = (select public.org_actual()));

-- El historial no se edita: lo equivocado se borra y se vuelve a anotar
revoke all on public.movimientos_capital from public, anon, authenticated;
grant select, insert, delete on public.movimientos_capital to authenticated;

-- ---------------------------------------------------------------------
-- 2. Gastos
-- ---------------------------------------------------------------------
create table if not exists public.gastos (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null default public.org_actual()
                  references public.organizaciones(id) on delete cascade,
  categoria       text not null default 'otro'
                  check (categoria in ('transporte', 'materiales', 'comida', 'telefono',
                                       'sueldos', 'alquiler', 'servicios', 'otro')),
  descripcion     text not null default '' check (char_length(descripcion) <= 200),
  monto           numeric(14, 2) not null check (monto > 0),
  fecha           date not null default public.hoy_negocio(),
  metodo          text not null default 'efectivo'
                  check (metodo in ('efectivo', 'transferencia', 'tarjeta', 'otro')),
  creado_por      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);

create index if not exists idx_gastos_org on public.gastos (organizacion_id, fecha);

alter table public.gastos enable row level security;

drop policy if exists "aislamiento por organizacion" on public.gastos;
create policy "aislamiento por organizacion" on public.gastos
  for all to authenticated
  using (organizacion_id = (select public.org_actual()))
  with check (organizacion_id = (select public.org_actual()));

revoke all on public.gastos from public, anon, authenticated;
grant select, insert, update, delete on public.gastos to authenticated;

-- ---------------------------------------------------------------------
-- 3. Calificación de clientes
-- ---------------------------------------------------------------------
alter table public.clientes
  add column if not exists calificacion numeric(2, 1);

alter table public.clientes drop constraint if exists chk_clientes_calificacion;
alter table public.clientes add constraint chk_clientes_calificacion
  check (calificacion is null or calificacion between 1 and 5);

notify pgrst, 'reload schema';
