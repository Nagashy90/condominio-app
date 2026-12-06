import { NextResponse } from 'next/server'
import { crearClienteConToken } from '@/lib/supabase'
import { redondearTasa } from '@/lib/tasa'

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
    // Redondeo normal: el tercer decimal en 5 o más sube el segundo.
    tasa: redondearTasa(tasa),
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
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
    if (!token) {
      return NextResponse.json(
        { error: 'Debes iniciar sesión como administrador para actualizar la tasa.' },
        { status: 401 }
      )
    }

    const body = await request.json().catch(() => ({}))
    const condominioId = typeof body?.condominioId === 'string' ? body.condominioId : null

    if (!condominioId) {
      return NextResponse.json(
        { error: 'Falta el condominio a actualizar.' },
        { status: 400 }
      )
    }

    const info = await obtenerTasaOficialBcv()

    // Se usa el token del administrador: RLS decide si puede
    // actualizar ese condominio o no.
    const cambios: Record<string, unknown> = {
      tasa_bcv: info.tasa,
      tasa_actualizada_en: new Date().toISOString(),
    }

    // Fecha oficial que publica el BCV (día de vigencia de la tasa).
    if (info.fechaActualizacion) {
      const fechaOficial = new Date(info.fechaActualizacion)
      if (!Number.isNaN(fechaOficial.getTime())) {
        cambios.tasa_fecha_bcv = fechaOficial.toISOString()
      }
    }

    const cliente = crearClienteConToken(token)
    let { error } = await cliente
      .from('condominios')
      .update(cambios)
      .eq('id', condominioId)

    // Si la migración 06 todavía no se ejecutó, actualizar al menos la tasa.
    if (error && /column .* does not exist/i.test(error.message)) {
      const reintento = await cliente
        .from('condominios')
        .update({ tasa_bcv: info.tasa })
        .eq('id', condominioId)
      error = reintento.error
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ ...info, actualizado: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
