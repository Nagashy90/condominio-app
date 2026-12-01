import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

const BCV_API_URL = 'https://ve.dolarapi.com/v1/dolares/oficial'

async function obtenerTasaOficialBcv() {
  const res = await fetch(BCV_API_URL, { cache: 'no-store' })
  if (!res.ok) {
    throw new Error(`Error al consultar API BCV (${res.status})`)
  }

  const data = await res.json()
  const tasa = Number(data?.promedio)

  if (!Number.isFinite(tasa) || tasa <= 0) {
    throw new Error('La respuesta de la API no contiene una tasa válida')
  }

  return {
    tasa: Number(tasa.toFixed(2)),
    fechaActualizacion: data?.fechaActualizacion ?? null,
  }
}

export async function GET() {
  try {
    const info = await obtenerTasaOficialBcv()
    return NextResponse.json(info)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const condominioId = typeof body?.condominioId === 'string' ? body.condominioId : null

    const info = await obtenerTasaOficialBcv()

    const query = supabase
      .from('condominios')
      .update({ tasa_bcv: info.tasa })

    const { error } = condominioId
      ? await query.eq('id', condominioId)
      : await query.neq('id', '00000000-0000-0000-0000-000000000000')

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ ...info, actualizado: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
