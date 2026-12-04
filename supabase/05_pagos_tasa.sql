-- ============================================================
-- 05. TASA Y MONTO EN DÓLARES DE CADA PAGO
-- ------------------------------------------------------------
-- Ejecutar UNA vez en Supabase -> SQL Editor.
--
-- Problema que corrige:
--   El portal guardaba solo el monto en bolívares. Al aprobar el
--   pago, el panel lo convertía a dólares con la tasa del día de
--   la aprobación, no con la tasa del día del pago. Si el BCV se
--   movía entre ambos momentos, el recibo quedaba con un faltante
--   de unos centavos.
--
-- Solución:
--   Guardar con cada pago la tasa usada y el monto en dólares.
--   La aprobación usa esos valores y ya no depende de la tasa
--   del momento en que el administrador revise.
--
-- No borra datos. Es idempotente.
-- ============================================================

begin;

alter table public.pagos
  add column if not exists monto_usd numeric(12,2);

alter table public.pagos
  add column if not exists tasa_bcv numeric(14,4);

comment on column public.pagos.monto_usd is
  'Monto en dólares declarado por el propietario al reportar el pago.';
comment on column public.pagos.tasa_bcv is
  'Tasa BCV vigente cuando el propietario reportó el pago.';

commit;

-- Verificación: deben aparecer las dos columnas nuevas.
select column_name, data_type, numeric_precision, numeric_scale
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'pagos'
   and column_name in ('monto_usd', 'tasa_bcv')
 order by column_name;
