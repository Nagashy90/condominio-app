-- ============================================================
-- 08. RECIBO DE CONDOMINIO DETALLADO (ARCHIVO ADJUNTO)
-- ------------------------------------------------------------
-- Ejecutar UNA vez en Supabase -> SQL Editor.
--
-- Permite que el administrador adjunte a cada recibo el documento
-- detallado en PDF (o imagen) y que el propietario lo consulte desde
-- el portal.
--
-- Qué crea:
--   1. Cuatro columnas en public.recibos para guardar el archivo.
--   2. Un bucket privado "recibos-detalle" en Supabase Storage.
--   3. Políticas para que solo el administrador del condominio suba
--      o borre archivos, y solo el propietario del recibo los vea.
--
-- Los archivos se guardan con la ruta:
--   <id_del_recibo>/<nombre_del_archivo>
-- Así la política sabe a qué recibo pertenece cada archivo.
--
-- No borra datos. Es idempotente.
-- ============================================================

begin;

-- 1. Datos del archivo adjunto en cada recibo
alter table public.recibos
  add column if not exists detalle_path text,
  add column if not exists detalle_nombre text,
  add column if not exists detalle_tipo text,
  add column if not exists detalle_tamano bigint;

comment on column public.recibos.detalle_path is
  'Ruta del recibo detallado dentro del bucket recibos-detalle.';
comment on column public.recibos.detalle_nombre is
  'Nombre original del archivo adjunto.';

-- 2. Bucket privado (los archivos no son públicos)
insert into storage.buckets (id, name, public)
values ('recibos-detalle', 'recibos-detalle', false)
on conflict (id) do update set public = false;

-- 3. Políticas del bucket
drop policy if exists "recibos_detalle_select" on storage.objects;
create policy "recibos_detalle_select"
on storage.objects for select to authenticated
using (
  bucket_id = 'recibos-detalle'
  and exists (
    select 1
      from public.recibos r
     where r.id::text = split_part(name, '/', 1)
       and public.puede_ver_recibo(r.id)
  )
);

drop policy if exists "recibos_detalle_insert" on storage.objects;
create policy "recibos_detalle_insert"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'recibos-detalle'
  and exists (
    select 1
      from public.recibos r
     where r.id::text = split_part(name, '/', 1)
       and public.inmueble_de_admin(r.inmueble_id)
  )
);

drop policy if exists "recibos_detalle_update" on storage.objects;
create policy "recibos_detalle_update"
on storage.objects for update to authenticated
using (
  bucket_id = 'recibos-detalle'
  and exists (
    select 1
      from public.recibos r
     where r.id::text = split_part(name, '/', 1)
       and public.inmueble_de_admin(r.inmueble_id)
  )
)
with check (
  bucket_id = 'recibos-detalle'
  and exists (
    select 1
      from public.recibos r
     where r.id::text = split_part(name, '/', 1)
       and public.inmueble_de_admin(r.inmueble_id)
  )
);

drop policy if exists "recibos_detalle_delete" on storage.objects;
create policy "recibos_detalle_delete"
on storage.objects for delete to authenticated
using (
  bucket_id = 'recibos-detalle'
  and exists (
    select 1
      from public.recibos r
     where r.id::text = split_part(name, '/', 1)
       and public.inmueble_de_admin(r.inmueble_id)
  )
);

commit;

-- Verificación: debe devolver las cuatro columnas nuevas.
select column_name, data_type
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'recibos'
   and column_name like 'detalle_%'
 order by column_name;
