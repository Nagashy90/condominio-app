-- ============================================================
-- SEGURIDAD DEL PORTAL DE CONDOMINIO
-- Ejecutar UNA sola vez en Supabase -> SQL Editor.
--
-- Qué hace:
--   1. Crea la tabla de perfiles con roles (admin / propietario).
--   2. Vincula cada condominio con su administrador.
--   3. Activa RLS en las cuatro tablas y define las políticas.
--   4. Crea gatillos para que un propietario no pueda marcarse
--      su propio recibo como pagado desde el navegador.
--
-- Antes de ejecutar: NO borra datos. Es idempotente en su mayoría.
-- Al final hay un bloque para asignar al administrador y un bloque
-- de reversión por si algo sale mal.
-- ============================================================


-- ------------------------------------------------------------
-- 1. TABLA DE PERFILES
-- ------------------------------------------------------------
create table if not exists public.perfiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  rol        text not null default 'propietario' check (rol in ('admin', 'propietario')),
  nombre     text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 2. ADMINISTRADOR DE CADA CONDOMINIO
-- ------------------------------------------------------------
alter table public.condominios
  add column if not exists admin_id uuid references auth.users(id);

-- ------------------------------------------------------------
-- 3. FUNCIONES AUXILIARES
-- SECURITY DEFINER: se ejecutan con permisos del dueño y evitan
-- la recursión infinita entre políticas de tablas relacionadas.
-- ------------------------------------------------------------
create or replace function public.es_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.perfiles p
    where p.id = auth.uid() and p.rol = 'admin'
  );
$$;

create or replace function public.admin_del_condominio(p_condominio_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.condominios c
    where c.id = p_condominio_id and c.admin_id = auth.uid()
  );
$$;

create or replace function public.inmueble_es_mio(p_inmueble_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.inmuebles i
    where i.id = p_inmueble_id and i.user_id = auth.uid()
  );
$$;

create or replace function public.inmueble_de_admin(p_inmueble_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.inmuebles i
    join public.condominios c on c.id = i.condominio_id
    where i.id = p_inmueble_id and c.admin_id = auth.uid()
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
      and (i.user_id = auth.uid() or c.admin_id = auth.uid())
  );
$$;

create or replace function public.mi_recibo(p_recibo_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.recibos r
    join public.inmuebles i on i.id = r.inmueble_id
    where r.id = p_recibo_id and i.user_id = auth.uid()
  );
$$;

-- ------------------------------------------------------------
-- 4. PERFILES: políticas
-- ------------------------------------------------------------
alter table public.perfiles enable row level security;

-- Permisos de tabla: Supabase NO los otorga automáticamente a las
-- tablas creadas desde el SQL Editor. Sin esto, el cliente recibe
-- "permission denied for table perfiles".
grant usage on schema public to authenticated;
grant select on public.perfiles to authenticated;

drop policy if exists "perfiles_select_propio" on public.perfiles;
create policy "perfiles_select_propio"
  on public.perfiles for select to authenticated
  using (id = auth.uid() or public.es_admin());

-- Nadie puede cambiar su propio rol desde el cliente:
-- no se crean políticas de INSERT/UPDATE/DELETE.
-- El rol se asigna solo desde el SQL Editor (postgres).

-- Perfil automático al crear un usuario en Authentication -> Users
create or replace function public.tg_nuevo_usuario()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.perfiles (id, rol, nombre)
  values (
    new.id,
    'propietario',
    coalesce(new.raw_user_meta_data->>'nombre', new.email)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_nuevo_usuario on auth.users;
create trigger trg_nuevo_usuario
  after insert on auth.users
  for each row execute function public.tg_nuevo_usuario();

-- ------------------------------------------------------------
-- 5. CONDOMINIOS: políticas
-- ------------------------------------------------------------
alter table public.condominios enable row level security;

drop policy if exists "condominios_select" on public.condominios;
create policy "condominios_select"
  on public.condominios for select to authenticated
  using (
    admin_id = auth.uid()
    or exists (
      select 1 from public.inmuebles i
      where i.condominio_id = condominios.id and i.user_id = auth.uid()
    )
  );

drop policy if exists "condominios_update" on public.condominios;
create policy "condominios_update"
  on public.condominios for update to authenticated
  using (admin_id = auth.uid())
  with check (admin_id = auth.uid());

-- ------------------------------------------------------------
-- 6. INMUEBLES: políticas
-- ------------------------------------------------------------
alter table public.inmuebles enable row level security;

drop policy if exists "inmuebles_select" on public.inmuebles;
create policy "inmuebles_select"
  on public.inmuebles for select to authenticated
  using (
    user_id = auth.uid()
    or public.admin_del_condominio(condominio_id)
  );

drop policy if exists "inmuebles_admin_insert" on public.inmuebles;
create policy "inmuebles_admin_insert"
  on public.inmuebles for insert to authenticated
  with check (public.admin_del_condominio(condominio_id));

drop policy if exists "inmuebles_admin_update" on public.inmuebles;
create policy "inmuebles_admin_update"
  on public.inmuebles for update to authenticated
  using (public.admin_del_condominio(condominio_id))
  with check (public.admin_del_condominio(condominio_id));

drop policy if exists "inmuebles_admin_delete" on public.inmuebles;
create policy "inmuebles_admin_delete"
  on public.inmuebles for delete to authenticated
  using (public.admin_del_condominio(condominio_id));

-- ------------------------------------------------------------
-- 7. RECIBOS: políticas
-- ------------------------------------------------------------
alter table public.recibos enable row level security;

drop policy if exists "recibos_select" on public.recibos;
create policy "recibos_select"
  on public.recibos for select to authenticated
  using (
    public.inmueble_es_mio(inmueble_id)
    or public.inmueble_de_admin(inmueble_id)
  );

drop policy if exists "recibos_admin_insert" on public.recibos;
create policy "recibos_admin_insert"
  on public.recibos for insert to authenticated
  with check (public.inmueble_de_admin(inmueble_id));

drop policy if exists "recibos_admin_update" on public.recibos;
create policy "recibos_admin_update"
  on public.recibos for update to authenticated
  using (public.inmueble_de_admin(inmueble_id))
  with check (public.inmueble_de_admin(inmueble_id));

drop policy if exists "recibos_admin_delete" on public.recibos;
create policy "recibos_admin_delete"
  on public.recibos for delete to authenticated
  using (public.inmueble_de_admin(inmueble_id));

-- ------------------------------------------------------------
-- 8. PAGOS: políticas
-- ------------------------------------------------------------
alter table public.pagos enable row level security;

drop policy if exists "pagos_select" on public.pagos;
create policy "pagos_select"
  on public.pagos for select to authenticated
  using (public.puede_ver_recibo(recibo_id));

-- El propietario solo puede reportar pagos sobre SUS recibos.
-- No puede leer ni modificar los de otros, ni cambiar su estado.
drop policy if exists "pagos_insert_propietario" on public.pagos;
create policy "pagos_insert_propietario"
  on public.pagos for insert to authenticated
  with check (
    public.mi_recibo(recibo_id)
    and estado = 'pendiente'
  );

-- Solo el administrador aprueba o rechaza.
drop policy if exists "pagos_admin_update" on public.pagos;
create policy "pagos_admin_update"
  on public.pagos for update to authenticated
  using (public.puede_ver_recibo(recibo_id) and public.es_admin())
  with check (public.puede_ver_recibo(recibo_id) and public.es_admin());

drop policy if exists "pagos_admin_delete" on public.pagos;
create policy "pagos_admin_delete"
  on public.pagos for delete to authenticated
  using (public.puede_ver_recibo(recibo_id) and public.es_admin());

-- ------------------------------------------------------------
-- 9. GATILLO: al reportar un pago, el recibo pasa a revisión
-- Se hace en la base de datos, no en el navegador, para que el
-- propietario no pueda marcarse un recibo como pagado.
-- ------------------------------------------------------------
create or replace function public.tg_pago_insertado()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  update public.recibos
     set estado = 'en_revision',
         motivo_rechazo = null
   where id = new.recibo_id;
  return new;
end;
$$;

drop trigger if exists trg_pago_insertado on public.pagos;
create trigger trg_pago_insertado
  after insert on public.pagos
  for each row execute function public.tg_pago_insertado();

-- ------------------------------------------------------------
-- 10. RELLENAR PERFILES DE LOS USUARIOS QUE YA EXISTEN
-- ------------------------------------------------------------
insert into public.perfiles (id, rol, nombre)
select u.id, 'propietario', coalesce(u.raw_user_meta_data->>'nombre', u.email)
from auth.users u
on conflict (id) do nothing;

-- ============================================================
-- 11. ASIGNAR ADMINISTRADORES  <<< EDITA ESTO
-- Reemplaza los correos por los de las cuentas que administran.
-- ============================================================
update public.perfiles
   set rol = 'admin'
 where id in (
   select id from auth.users
   where email in (
     'artahonajose@hotmail.com'
     -- , 'CORREO_DE_TU_PADRE@EJEMPLO.COM'
   )
 );

-- Asigna todos los condominios sin administrador al primer admin.
update public.condominios
   set admin_id = (
     select id from auth.users
     where email = 'artahonajose@hotmail.com'
     limit 1
   )
 where admin_id is null;

-- ============================================================
-- 12. VERIFICACIÓN
-- Debe devolver: perfiles con sus roles y condominios con admin.
-- ============================================================
-- select p.rol, count(*) from public.perfiles p group by p.rol;
-- select c.nombre, c.admin_id, u.email
--   from public.condominios c
--   left join auth.users u on u.id = c.admin_id;

-- ============================================================
-- 13. REVERSIÓN (solo si algo sale mal)
-- Descomenta y ejecuta para volver al estado anterior.
-- ============================================================
-- alter table public.pagos       disable row level security;
-- alter table public.recibos     disable row level security;
-- alter table public.inmuebles   disable row level security;
-- alter table public.condominios disable row level security;
-- alter table public.perfiles    disable row level security;
