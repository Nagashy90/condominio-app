-- ============================================================
-- 11. MARCAR TODAS LAS DEUDAS EN REVISIÓN AL PAGAR TODO
-- ------------------------------------------------------------
-- Ejecutar UNA vez en Supabase -> SQL Editor.
--
-- Al reportar un pago que cubre varias deudas, el propietario
-- espera ver TODAS en revisión. Aquí se reservan (se marcan en
-- revisión) los recibos que el monto alcanza a cubrir, quedando
-- ligados a ese pago con "pago_reserva_id".
--
-- El reparto real del dinero se hace al aprobar (aprobar_pago).
-- Si la administración rechaza el pago, los recibos reservados
-- vuelven a pendiente.
--
-- No borra datos. Es idempotente.
-- ============================================================

begin;

alter table public.recibos
  add column if not exists pago_reserva_id uuid
  references public.pagos(id) on delete set null;

comment on column public.recibos.pago_reserva_id is
  'Pago que reservó este recibo (en revisión) a la espera de aprobación.';

-- Marca en revisión los recibos que el monto del pago cubre.
create or replace function public.marcar_pago_en_revision(p_pago_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pago record;
  v_restante numeric;
  v_total numeric;
  v_pend numeric;
  r record;
begin
  select p.*, rec.inmueble_id as inmueble_id
    into v_pago
    from public.pagos p
    join public.recibos rec on rec.id = p.recibo_id
   where p.id = p_pago_id;

  if v_pago.id is null then
    return;
  end if;

  if not (public.inmueble_es_mio(v_pago.inmueble_id) or public.inmueble_de_admin(v_pago.inmueble_id)) then
    raise exception 'No autorizado';
  end if;

  v_restante := round(coalesce(v_pago.monto_usd, 0), 2);
  if v_restante <= 0 then
    return;
  end if;

  for r in
    select id, monto_usd, monto_abonado, interes_moratorio
      from public.recibos
     where inmueble_id = v_pago.inmueble_id
       and (estado = 'pendiente' or id = v_pago.recibo_id)
     order by fecha_vencimiento nulls last, created_at
  loop
    v_total := coalesce(r.monto_usd, 0) + coalesce(r.interes_moratorio, 0);
    v_pend := v_total - coalesce(r.monto_abonado, 0);

    if v_pend <= 0 then
      continue;
    end if;

    update public.recibos
       set estado = 'en_revision',
           motivo_rechazo = null,
           pago_reserva_id = p_pago_id
     where id = r.id;

    v_restante := round(v_restante - v_pend, 2);
    exit when v_restante <= 0;
  end loop;
end;
$$;

grant execute on function public.marcar_pago_en_revision(uuid) to authenticated;

-- Rehace aprobar_pago para que reparta también entre los recibos reservados.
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
       and (
         estado = 'pendiente'
         or id = v_pago.recibo_id
         or pago_reserva_id = p_pago_id
       )
     order by fecha_vencimiento nulls last, created_at
  loop
    v_total := coalesce(r.monto_usd, 0) + coalesce(r.interes_moratorio, 0);
    v_pend := v_total - coalesce(r.monto_abonado, 0);

    if v_pend <= 0 then
      update public.recibos
         set pago_reserva_id = null
       where id = r.id;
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
           motivo_rechazo = null,
           pago_reserva_id = null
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

-- Al rechazar, devuelve a pendiente los recibos reservados por el pago.
create or replace function public.revertir_pago_en_revision(p_pago_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inmueble uuid;
  v_recibo uuid;
begin
  select rec.inmueble_id, rec.id
    into v_inmueble, v_recibo
    from public.pagos p
    join public.recibos rec on rec.id = p.recibo_id
   where p.id = p_pago_id;

  if v_inmueble is null then
    return;
  end if;

  if not public.inmueble_de_admin(v_inmueble) then
    raise exception 'No autorizado';
  end if;

  update public.recibos r
     set estado = 'pendiente',
         pago_reserva_id = null
   where r.estado = 'en_revision'
     and (r.pago_reserva_id = p_pago_id or r.id = v_recibo)
     and not exists (
       select 1
         from public.pagos p
        where p.recibo_id = r.id
          and p.estado = 'pendiente'
     );
end;
$$;

grant execute on function public.revertir_pago_en_revision(uuid) to authenticated;

commit;

select proname
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and proname in ('aprobar_pago', 'marcar_pago_en_revision', 'revertir_pago_en_revision')
 order by proname;
