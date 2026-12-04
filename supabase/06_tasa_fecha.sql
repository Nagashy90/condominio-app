-- ============================================================
-- 06. FECHA Y HORA DE LA ÚLTIMA ACTUALIZACIÓN DE LA TASA
-- ------------------------------------------------------------
-- Ejecutar UNA vez en Supabase -> SQL Editor.
--
-- Guarda cuándo se actualizó la tasa BCV de cada condominio, para
-- mostrarla en el portal junto a "Tasa BCV". Así el propietario sabe
-- a qué tasa y de qué momento está calculado su saldo en bolívares.
--
-- No borra datos. Es idempotente.
-- ============================================================

begin;

alter table public.condominios
  add column if not exists tasa_actualizada_en timestamptz;

comment on column public.condominios.tasa_actualizada_en is
  'Fecha y hora en que se guardó por última vez la tasa BCV del condominio.';

-- Las tasas que ya existían no tienen fecha registrada. Se marcan con
-- la fecha de esta migración; desde la próxima sincronización el valor
-- será el momento exacto en que se actualizó.
update public.condominios
   set tasa_actualizada_en = now()
 where tasa_actualizada_en is null;

commit;

-- Verificación: deben aparecer las tasas con su fecha.
select nombre, tasa_bcv, tasa_actualizada_en
  from public.condominios
 order by nombre;
