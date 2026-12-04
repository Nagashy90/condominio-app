-- ============================================================
-- 10. PAGO REPARTIDO Y SALDO A FAVOR
-- ------------------------------------------------------------
-- Ejecutar UNA vez en Supabase -> SQL Editor.
--
-- Qué hace:
--   1. Agrega "saldo_favor" a cada inmueble.
--   2. Función aprobar_pago: al aprobar un pago, reparte el monto
--      entre TODAS las deudas del apartamento, de la más antigua a
--      la más nueva (incluye intereses de mora). Lo que sobre queda
--      como saldo a favor del apartamento.
--   3. Función aplicar_saldo_favor: usa el saldo a favor para cubrir
--      deudas pendientes (se llama al emitir un recibo nuevo).
--
-- No borra datos. Es idempotente.
-- ============================================================

begin;

alter table public.inmuebles
  add column if not exists saldo_favor numeric(12,2) not null default 0;

comment on column public.inmuebles.saldo_favor is
  'Dinero pagado de más, disponible para cubrir deudas del inmueble.';

-- Aprueba un pago y lo reparte entre las deudas del inmueble.
create or replace function public.aprobar_pago(p_pago_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pago record;
  v_inmueble uuid;
  v_abono numeric;
  v_restante numeric;
  v_aplicado numeric := 0;
  v_total numeric;
  v_pend numeric;
  v_aplicar numeric;
  v_saldo_favor numeric;
  r record;
begin
  select p.*, rec.inmueble_id as inmueble_id
    into v_pago
    from public.pagos p
    join public.recibos rec on rec.id = p.recibo_id
   where p.id = p_pago_id;

  if v_pago.id is null then
    raise exception 'Pago no encontrado';
  end if;

  v_inmueble := v_pago.inmueble_id;

  if not public.inmueble_de_admin(v_inmueble) then
    raise exception 'No autorizado para aprobar este pago';
  end if;

  -- Importe en dólares declarado por el propietario
  if coalesce(v_pago.monto_usd, 0) > 0 then
    v_abono := v_pago.monto_usd;
  elsif v_pago.moneda = 'USD' then
    v_abono := coalesce(v_pago.monto_pagado, 0);
  elsif coalesce(v_pago.tasa_bcv, 0) > 0 then
    v_abono := coalesce(v_pago.monto_pagado, 0) / v_pago.tasa_bcv;
  else
    v_abono := 0;
  end if;

  v_restante := round(v_abono, 2);

  for r in
    select id, monto_usd, monto_abonado, interes_moratorio
      from public.recibos
     where inmueble_id = v_inmueble
       -- Pendientes y, además, el recibo que originó este pago.
       and (estado = 'pendiente' or id = v_pago.recibo_id)
     order by fecha_vencimiento nulls last, created_at
  loop
    v_total := coalesce(r.monto_usd, 0) + coalesce(r.interes_moratorio, 0);
    v_pend := v_total - coalesce(r.monto_abonado, 0);

    if v_pend <= 0 then
      continue;
    end if;

    v_aplicar := least(v_pend, v_restante);
    if v_aplicar <= 0 then
      exit;
    end if;

    update public.recibos
       set monto_abonado = round(coalesce(monto_abonado, 0) + v_aplicar, 2),
           estado = case
             when round(coalesce(monto_abonado, 0) + v_aplicar, 2) >= v_total - 0.01
               then 'pagado'
             else 'pendiente'
           end,
           motivo_rechazo = null
     where id = r.id;

    v_aplicado := v_aplicado + v_aplicar;
    v_restante := round(v_restante - v_aplicar, 2);

    exit when v_restante <= 0;
  end loop;

  if v_restante > 0 then
    update public.inmuebles
       set saldo_favor = round(coalesce(saldo_favor, 0) + v_restante, 2)
     where id = v_inmueble;
  end if;

  update public.pagos set estado = 'aprobado' where id = p_pago_id;

  select coalesce(saldo_favor, 0)
    into v_saldo_favor
    from public.inmuebles
   where id = v_inmueble;

  return jsonb_build_object(
    'aplicado', round(v_aplicado, 2),
    'saldo_favor', v_saldo_favor
  );
end;
$$;

grant execute on function public.aprobar_pago(uuid) to authenticated;

-- Usa el saldo a favor para cubrir deudas pendientes del inmueble.
create or replace function public.aplicar_saldo_favor(p_inmueble uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_credito numeric;
  v_total numeric;
  v_pend numeric;
  v_aplicar numeric;
  r record;
begin
  if not public.inmueble_de_admin(p_inmueble) then
    raise exception 'No autorizado';
  end if;

  select coalesce(saldo_favor, 0)
    into v_credito
    from public.inmuebles
   where id = p_inmueble;

  if v_credito <= 0 then
    return jsonb_build_object('saldo_favor', 0);
  end if;

  for r in
    select id, monto_usd, monto_abonado, interes_moratorio
      from public.recibos
     where inmueble_id = p_inmueble
       and estado = 'pendiente'
     order by fecha_vencimiento nulls last, created_at
  loop
    v_total := coalesce(r.monto_usd, 0) + coalesce(r.interes_moratorio, 0);
    v_pend := v_total - coalesce(r.monto_abonado, 0);

    if v_pend <= 0 then
      continue;
    end if;

    v_aplicar := least(v_pend, v_credito);
    if v_aplicar <= 0 then
      exit;
    end if;

    update public.recibos
       set monto_abonado = round(coalesce(monto_abonado, 0) + v_aplicar, 2),
           estado = case
             when round(coalesce(monto_abonado, 0) + v_aplicar, 2) >= v_total - 0.01
               then 'pagado'
             else 'pendiente'
           end,
           motivo_rechazo = null
     where id = r.id;

    v_credito := round(v_credito - v_aplicar, 2);
    exit when v_credito <= 0;
  end loop;

  update public.inmuebles
     set saldo_favor = v_credito
   where id = p_inmueble;

  return jsonb_build_object('saldo_favor', v_credito);
end;
$$;

grant execute on function public.aplicar_saldo_favor(uuid) to authenticated;

commit;

-- Verificación: deben aparecer las funciones y la columna.
select proname
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and proname in ('aprobar_pago', 'aplicar_saldo_favor')
 order by proname;

select column_name, data_type
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'inmuebles'
   and column_name = 'saldo_favor';
