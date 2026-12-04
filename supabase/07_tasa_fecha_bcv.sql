-- ============================================================
-- 07. FECHA OFICIAL DE LA TASA BCV
-- ------------------------------------------------------------
-- Ejecutar UNA vez en Supabase -> SQL Editor.
--
-- La columna tasa_actualizada_en guarda cuándo nuestro portal
-- sincronizó la tasa (por eso cambiaba cada vez que se entraba).
-- Esta nueva columna guarda la fecha que publica el BCV para la
-- tasa: la fecha oficial del día, no la de nuestra sincronización.
--
-- No borra datos. Es idempotente.
-- ============================================================

begin;

alter table public.condominios
  add column if not exists tasa_fecha_bcv timestamptz;

comment on column public.condominios.tasa_fecha_bcv is
  'Fecha oficial que publica el BCV para la tasa vigente (no la fecha de sincronización).';

-- Las tasas ya cargadas no traen la fecha oficial. Se aproxima al día
-- de hoy en hora de Venezuela; la próxima sincronización la corrige.
update public.condominios
   set tasa_fecha_bcv =
         date_trunc('day', now() at time zone 'America/Caracas')
         at time zone 'America/Caracas'
 where tasa_fecha_bcv is null;

commit;

-- Verificación: deben aparecer ambas fechas.
select nombre, tasa_bcv, tasa_fecha_bcv, tasa_actualizada_en
  from public.condominios
 order by nombre;
