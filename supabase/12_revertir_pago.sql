-- ============================================================
-- 12. REVERTIR UN PAGO APROBADO
-- ------------------------------------------------------------
-- Ejecutar UNA vez en Supabase -> SQL Editor.
--
-- Guarda exactamente a qué recibo se aplicó cada pago aprobado y
-- cuánto tenía antes, para poder deshacerlo con precisión.
--
-- Agrega la función revertir_pago(p_pago_id) que devuelve todo como
-- estaba: montos abonados, estados y saldo a favor.
--
-- No borra datos. Es idempotente.
-- ============================================================

begin;

alter table public.pagos
  add column if not exists saldo_favor_previo numeric(12,2),
  add column if not exists revertido boolean not null default false;

create table if not exists public.pago_aplicaciones (
  id                    bigint generated always as identity primary key,
  pago_id               uuid not null references public.pagos(id) on delete cascade,
  recibo_id             uuid not null references public.recibos(id) on delete cascade,
  monto                 numeric(12,2) not null,
  monto_abonado_previo  numeric(12,2) not null,
  estado_previo         text not null,
  created_at            timestamptz not null default now()
);

alter table public.pago_aplicaciones enable row level security;

-- Rehace aprobar_pago guardando el detalle de la aplicación.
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
  v_saldo_previo numeric;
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

  -- Guardar el saldo a favor previo para poder restaurarlo al revertir
  select coalesce(saldo_favor, 0)
    into v_saldo_previo
    from public.inmuebles
   where id = v_inmueble;

  update public.pagos
     set saldo_favor_previo = v_saldo_previo
   where id = p_pago_id;

  for r in
    select id, monto_usd, monto_abonado, interes_moratorio, estado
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
      update public.recibos set pago_reserva_id = null where id = r.id;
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

    insert into public.pago_aplicaciones (
      pago_id, recibo_id, monto, monto_abonado_previo, estado_previo
    ) values (
      p_pago_id, r.id, v_aplicar, coalesce(r.monto_abonado, 0), r.estado
    );

    v_aplicado := v_aplicado + v_aplicar;
    v_restante := round(v_restante - v_aplicar, 2);

    exit when v_restante <= 0;
  end loop;

  if v_restante > 0 then
    update public.inmuebles
       set saldo_favor = round(coalesce(saldo_favor, 0) + v_restante, 2)
     where id = v_inmueble;
  end if;

  update public.pagos set estado = 'aprobado', revertido = false where id = p_pago_id;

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

-- Revierte un pago aprobado dejando todo como estaba.
create or replace function public.revertir_pago(p_pago_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pago record;
  v_inmueble uuid;
  v_aplicaciones int;
  a record;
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
    raise exception 'No autorizado para revertir este pago';
  end if;

  if v_pago.estado <> 'aprobado' and not v_pago.revertido then
    raise exception 'Este pago no está aprobado';
  end if;

  select count(*) into v_aplicaciones
    from public.pago_aplicaciones
   where pago_id = p_pago_id;

  if v_aplicaciones = 0 and not v_pago.revertido then
    raise exception 'Este pago se aprobó antes de habilitar la reversión y no se puede deshacer automáticamente. Hazlo con SQL.';
  end if;

  -- Restaurar cada recibo a su monto y estado anteriores
  for a in
    select * from public.pago_aplicaciones where pago_id = p_pago_id
  loop
    update public.recibos
       set monto_abonado = a.monto_abonado_previo,
           estado = a.estado_previo,
           motivo_rechazo = null,
           pago_reserva_id = null
     where id = a.recibo_id;
  end loop;

  delete from public.pago_aplicaciones where pago_id = p_pago_id;

  -- Restaurar el saldo a favor previo
  if v_pago.saldo_favor_previo is not null then
    update public.inmuebles
       set saldo_favor = v_pago.saldo_favor_previo
     where id = v_inmueble;
  end if;

  update public.pagos
     set estado = 'rechazado',
         revertido = true
   where id = p_pago_id;

  return jsonb_build_object(
    'saldo_favor',
    (select coalesce(saldo_favor, 0) from public.inmuebles where id = v_inmueble)
  );
end;
$$;

grant execute on function public.revertir_pago(uuid) to authenticated;

commit;

select proname
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and proname in ('aprobar_pago', 'revertir_pago')
 order by proname;

select column_name, data_type
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'pagos'
   and column_name in ('saldo_favor_previo', 'revertido')
 order by column_name;
