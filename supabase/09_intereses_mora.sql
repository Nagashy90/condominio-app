-- ============================================================
-- 09. INTERESES DE MORA AUTOMÁTICOS (1% MENSUAL COMPUESTO)
-- ------------------------------------------------------------
-- Ejecutar UNA vez en Supabase -> SQL Editor.
--
-- Regla:
--   - Cada recibo vence el día 16 del mes de su "mes_anio".
--   - Si no está pagado, por cada mes iniciado de atraso se suma
--     1% sobre el monto acumulado (capital + intereses de mora).
--   - El interés se guarda en el recibo y se suma al total a pagar.
--
-- Así el propietario ve, en su factura vencida, el renglón de
-- intereses y el total actualizado; y el pago se aplica a ese total.
--
-- No borra datos. Es idempotente.
-- ============================================================

begin;

alter table public.recibos
  add column if not exists fecha_vencimiento date,
  add column if not exists interes_moratorio numeric(12,2) not null default 0,
  add column if not exists interes_periodos integer not null default 0;

comment on column public.recibos.fecha_vencimiento is
  'Día 16 del mes del recibo. Desde ahí corre la mora.';
comment on column public.recibos.interes_moratorio is
  'Intereses de mora acumulados (1% mensual compuesto).';
comment on column public.recibos.interes_periodos is
  'Meses de mora ya aplicados, para no repetirlos.';

-- Rellenar la fecha de vencimiento de los recibos que ya existen.
update public.recibos r
   set fecha_vencimiento = case
     -- Conceptos tipo "Saldo al 16/12/2026"
     when r.mes_anio ~ '\d{2}/\d{2}/\d{4}'
       then to_date(substring(r.mes_anio from '(\d{2}/\d{2}/\d{4})'), 'DD/MM/YYYY')
     -- Conceptos tipo "Diciembre 2026"
     when split_part(r.mes_anio, ' ', 2) ~ '^\d{4}$'
       then make_date(
         split_part(r.mes_anio, ' ', 2)::int,
         case lower(split_part(r.mes_anio, ' ', 1))
           when 'enero'      then 1
           when 'febrero'    then 2
           when 'marzo'      then 3
           when 'abril'      then 4
           when 'mayo'       then 5
           when 'junio'      then 6
           when 'julio'      then 7
           when 'agosto'     then 8
           when 'septiembre' then 9
           when 'setiembre'  then 9
           when 'octubre'    then 10
           when 'noviembre'  then 11
           when 'diciembre'  then 12
           else null
         end,
         16
       )
     else null
   end
 where r.fecha_vencimiento is null;

-- Función que actualiza los intereses de mora.
-- Se puede llamar desde el portal y el panel cuando se abre un condominio.
create or replace function public.calcular_intereses()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  hoy date := (now() at time zone 'America/Caracas')::date;
  r record;
  periodos int;
  aplicar int;
  i int;
  base numeric;
begin
  for r in
    select id, monto_usd, monto_abonado, interes_moratorio,
           interes_periodos, fecha_vencimiento
      from public.recibos
     where fecha_vencimiento is not null
       and estado <> 'pagado'
  loop
    -- Aún no vence o no es el mes siguiente
    if hoy <= r.fecha_vencimiento then
      continue;
    end if;

    -- Meses iniciados desde el vencimiento (incluye el mes en curso)
    periodos :=
      (
        (extract(year from hoy) * 12 + extract(month from hoy))
        - (extract(year from r.fecha_vencimiento) * 12
           + extract(month from r.fecha_vencimiento))
        + 1
      )::int;

    if periodos <= r.interes_periodos then
      continue;
    end if;

    aplicar := periodos - r.interes_periodos;

    for i in 1..aplicar loop
      base := r.monto_usd + r.interes_moratorio - r.monto_abonado;
      exit when base <= 0;
      r.interes_moratorio :=
        r.interes_moratorio + round(base * 0.01, 2);
    end loop;

    update public.recibos
       set interes_moratorio = r.interes_moratorio,
           interes_periodos  = periodos
     where id = r.id;
  end loop;
end;
$$;

grant execute on function public.calcular_intereses() to authenticated;

commit;

-- Verificación: recibos con su vencimiento e intereses.
select i.identificador, r.mes_anio, r.fecha_vencimiento,
       r.monto_usd, r.monto_abonado, r.interes_moratorio,
       r.interes_periodos, r.estado
  from public.recibos r
  join public.inmuebles i on i.id = r.inmueble_id
 order by r.fecha_vencimiento desc nulls last
 limit 15;
