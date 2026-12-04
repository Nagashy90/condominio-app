-- ============================================================
-- 04. VARIOS PROPIETARIOS POR INMUEBLE (y varios inmuebles
--     por propietario)
-- ------------------------------------------------------------
-- Ejecutar UNA vez en Supabase -> SQL Editor, ANTES de
-- 03_cuentas_propietarios.sql.
--
-- Qué hace:
--   1. Crea la tabla de vínculos inmuebles <-> usuarios.
--   2. Copia los vínculos que ya existían en inmuebles.user_id.
--   3. Actualiza las políticas para que un propietario vea todos
--      los inmuebles donde esté vinculado, y solo esos.
--
-- No borra datos. Es idempotente.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. TABLA DE VÍNCULOS
-- ------------------------------------------------------------
create table if not exists public.inmuebles_propietarios (
  inmueble_id uuid not null references public.inmuebles(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (inmueble_id, user_id)
);

create index if not exists idx_inmuebles_propietarios_user
  on public.inmuebles_propietarios (user_id);

grant usage on schema public to authenticated;
grant select on public.inmuebles_propietarios to authenticated;

-- ------------------------------------------------------------
-- 2. CONSERVAR LOS VÍNCULOS ACTUALES
-- ------------------------------------------------------------
insert into public.inmuebles_propietarios (inmueble_id, user_id)
select i.id, i.user_id
  from public.inmuebles i
 where i.user_id is not null
on conflict do nothing;

-- ------------------------------------------------------------
-- 3. FUNCIONES AUXILIARES (SECURITY DEFINER, evitan recursión)
-- ------------------------------------------------------------
create or replace function public.inmueble_es_mio(p_inmueble_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.inmuebles i
    where i.id = p_inmueble_id and i.user_id = auth.uid()
  ) or exists (
    select 1 from public.inmuebles_propietarios ip
    where ip.inmueble_id = p_inmueble_id and ip.user_id = auth.uid()
  );
$$;

create or replace function public.condominio_es_mio(p_condominio_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
      from public.inmuebles i
      join public.inmuebles_propietarios ip on ip.inmueble_id = i.id
     where i.condominio_id = p_condominio_id
       and ip.user_id = auth.uid()
  );
$$;

create or replace function public.puede_ver_recibo(p_recibo_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
      from public.recibos r
      join public.inmuebles i on i.id = r.inmueble_id
      left join public.condominios c on c.id = i.condominio_id
     where r.id = p_recibo_id
       and (
         public.inmueble_es_mio(i.id)
         or c.admin_id = auth.uid()
       )
  );
$$;

create or replace function public.mi_recibo(p_recibo_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
      from public.recibos r
     where r.id = p_recibo_id
       and public.inmueble_es_mio(r.inmueble_id)
  );
$$;

-- ------------------------------------------------------------
-- 4. POLÍTICAS
-- ------------------------------------------------------------
alter table public.inmuebles_propietarios enable row level security;

drop policy if exists "inmuebles_propietarios_select" on public.inmuebles_propietarios;
create policy "inmuebles_propietarios_select"
  on public.inmuebles_propietarios for select to authenticated
  using (
    user_id = auth.uid()
    or public.inmueble_de_admin(inmueble_id)
  );

drop policy if exists "inmuebles_select" on public.inmuebles;
create policy "inmuebles_select"
  on public.inmuebles for select to authenticated
  using (
    public.inmueble_es_mio(id)
    or public.admin_del_condominio(condominio_id)
  );

drop policy if exists "condominios_select" on public.condominios;
create policy "condominios_select"
  on public.condominios for select to authenticated
  using (
    admin_id = auth.uid()
    or public.condominio_es_mio(id)
  );

commit;

-- ------------------------------------------------------------
-- 5. VERIFICACIÓN
-- ------------------------------------------------------------
select
  (select count(*) from public.inmuebles_propietarios) as vinculos,
  (select count(distinct user_id) from public.inmuebles_propietarios) as propietarios_vinculados,
  (select count(*) from public.inmuebles where user_id is not null) as vinculos_antiguos;
