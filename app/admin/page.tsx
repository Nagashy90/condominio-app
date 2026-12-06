'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'
import { obtenerPerfil } from '../../lib/auth'
import { formatearTasa, redondearTasa } from '../../lib/tasa'
import { formatearMonto } from '../../lib/formato'

// Texto sin acentos y en minúsculas para comparar búsquedas
function normalizarTexto(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

const MESES_NUMERO: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
}

// Calcula el día 16 del mes indicado en "mes_anio".
// Ej: "Diciembre 2026" -> 2026-12-16; "Saldo al 16/12/2026" -> 2026-12-16.
function fechaVencimientoDesdeMes(mesAnio: string): string | null {
  const texto = normalizarTexto(mesAnio)

  const fechaExplicita = texto.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (fechaExplicita) {
    const [, dia, mes, anio] = fechaExplicita
    return `${anio}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`
  }

  const partes = texto.split(/\s+/)
  const anio = partes[partes.length - 1]
  const numeroMes = MESES_NUMERO[partes[0]]
  if (numeroMes && /^\d{4}$/.test(anio)) {
    return `${anio}-${String(numeroMes).padStart(2, '0')}-16`
  }

  return null
}

// Selector de apartamento que se puede escribir y agrupa por edificio
function SelectorApartamento({
  inmuebles,
  value,
  onChange,
  error = false,
}: {
  inmuebles: any[]
  value: string
  onChange: (id: string) => void
  error?: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  const [consulta, setConsulta] = useState('')
  const [activo, setActivo] = useState(0)
  const contenedorRef = useRef<HTMLDivElement>(null)

  const seleccionado = inmuebles.find((i) => i.id === value)
  const etiqueta = (i: any) => `${i.identificador} — ${i.propietario_nombre}`

  const q = normalizarTexto(consulta)
  const qCompacto = q.replace(/[^a-z0-9]/g, '')

  const opciones = inmuebles
    .filter((i) => {
      if (!q) return true
      const identificador = normalizarTexto(String(i.identificador))
      const compacto = identificador.replace(/[^a-z0-9]/g, '')
      const nombre = normalizarTexto(String(i.propietario_nombre || ''))
      return (
        identificador.includes(q) ||
        (qCompacto.length > 0 && compacto.includes(qCompacto)) ||
        nombre.includes(q)
      )
    })
    .slice()
    .sort((a, b) =>
      String(a.identificador).localeCompare(String(b.identificador), 'es', {
        numeric: true,
      })
    )

  // Agrupar por edificio conservando el orden numérico
  const grupos: { edificio: string; items: any[] }[] = []
  for (const item of opciones) {
    const edificio = String(item.identificador).split('-')[0]
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.edificio === edificio) {
      ultimo.items.push(item)
    } else {
      grupos.push({ edificio, items: [item] })
    }
  }

  function abrir() {
    if (abierto) return
    setAbierto(true)
    setConsulta('')
    const indice = opciones.findIndex((o) => o.id === value)
    setActivo(indice >= 0 ? indice : 0)
  }

  function cerrar() {
    setAbierto(false)
    setConsulta('')
  }

  function elegir(item: any) {
    onChange(item.id)
    cerrar()
  }

  // Cerrar al hacer clic fuera
  useEffect(() => {
    function alClicarFuera(e: MouseEvent) {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target as Node)) {
        cerrar()
      }
    }
    document.addEventListener('mousedown', alClicarFuera)
    return () => document.removeEventListener('mousedown', alClicarFuera)
  }, [])

  function alPresionarTecla(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!abierto) {
        abrir()
        return
      }
      setActivo((a) => Math.min(a + 1, opciones.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActivo((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      if (abierto && opciones[activo]) {
        e.preventDefault()
        elegir(opciones[activo])
      }
    } else if (e.key === 'Escape') {
      cerrar()
    }
  }

  return (
    <div ref={contenedorRef} className="relative">
      <input
        type="text"
        role="combobox"
        aria-expanded={abierto}
        aria-controls="lista-apartamentos"
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="Escribe el edificio o el apartamento (Ej: 4 o 4-A-PB)"
        className={`w-full p-2.5 border rounded-lg text-sm bg-white ${
          error ? 'border-red-400' : 'border-slate-300'
        }`}
        value={abierto ? consulta : seleccionado ? etiqueta(seleccionado) : ''}
        onFocus={abrir}
        onClick={() => {
          if (!abierto) abrir()
        }}
        onChange={(e) => {
          const texto = e.target.value
          setConsulta(texto)
          setAbierto(true)
          setActivo(0)

          // Si escribe el identificador exacto, se selecciona solo.
          const normalizado = normalizarTexto(texto)
          const compacto = normalizado.replace(/[^a-z0-9]/g, '')
          const exacto = inmuebles.find((i) => {
            const identificador = normalizarTexto(String(i.identificador))
            return (
              identificador === normalizado ||
              (compacto.length > 0 &&
                identificador.replace(/[^a-z0-9]/g, '') === compacto)
            )
          })
          if (exacto) onChange(exacto.id)
        }}
        onKeyDown={alPresionarTecla}
      />

      {abierto && (
        <div
          id="lista-apartamentos"
          role="listbox"
          className="absolute z-50 mt-1 w-full max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl"
        >
          {opciones.length === 0 ? (
            <p className="px-3 py-3 text-xs text-slate-500">
              No se encontró ese apartamento.
            </p>
          ) : (
            grupos.map((grupo) => (
              <div key={grupo.edificio}>
                <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400 bg-slate-50">
                  Edificio {grupo.edificio}
                </p>
                {grupo.items.map((item) => {
                  const indice = opciones.indexOf(item)
                  const esActivo = indice === activo
                  const esElegido = item.id === value
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={esElegido}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActivo(indice)}
                      onClick={() => elegir(item)}
                      className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 ${
                        esActivo ? 'bg-blue-50 text-blue-900' : 'text-slate-700'
                      }`}
                    >
                      <span>
                        <strong className="font-semibold">{item.identificador}</strong>
                        <span className="text-slate-500"> — {item.propietario_nombre}</span>
                      </span>
                      {esElegido && <span className="text-emerald-600 font-bold">✓</span>}
                    </button>
                  )
                })}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default function AdminPanel() {
  const [condominios, setCondominios] = useState<any[]>([])
  const [condoId, setCondoId] = useState('')
  const [tasaBcv, setTasaBcv] = useState('')
  const [inmuebles, setInmuebles] = useState<any[]>([])
  const [subiendoDetalle, setSubiendoDetalle] = useState(false)
  const [archivoNuevoRecibo, setArchivoNuevoRecibo] = useState<File | null>(null)
  const [vistaPreviaArchivo, setVistaPreviaArchivo] = useState<string | null>(null)
  const archivoNuevoReciboRef = useRef<HTMLInputElement>(null)

  // Eliminar recibos
  const [mostrarEliminarRecibos, setMostrarEliminarRecibos] = useState(false)
  const [recibosAdmin, setRecibosAdmin] = useState<any[]>([])
  const [filtroEliminar, setFiltroEliminar] = useState('')
  const [reciboAEliminar, setReciboAEliminar] = useState<any>(null)
  const [eliminandoRecibo, setEliminandoRecibo] = useState(false)

  // Revertir un pago aprobado
  const [mostrarRevertirPago, setMostrarRevertirPago] = useState(false)
  const [pagosAprobados, setPagosAprobados] = useState<any[]>([])
  const [filtroPagoAprobado, setFiltroPagoAprobado] = useState('')
  const [pagoARevertir, setPagoARevertir] = useState<any>(null)
  const [revirtiendoPago, setRevirtiendoPago] = useState(false)
  const [pagosPendientes, setPagosPendientes] = useState<any[]>([])
  const [mensaje, setMensaje] = useState('')
  const [toast, setToast] = useState<{ id: number; tipo: 'exito' | 'error'; texto: string } | null>(null)
  const [sincronizandoBcv, setSincronizandoBcv] = useState(false)
  const [pagoARechazar, setPagoARechazar] = useState<{ pagoId: string; reciboId: string; info: string } | null>(null)
  const [motivoRechazoInput, setMotivoRechazoInput] = useState('')

  // Estados para crear nuevo recibo
  const [inmuebleRecibo, setInmuebleRecibo] = useState('')
  const [mesAnio, setMesAnio] = useState('Diciembre 2026')
  const [concepto, setConcepto] = useState('Cuota ordinaria de condominio')
  const [montoUsd, setMontoUsd] = useState('')
  const [errorRecibo, setErrorRecibo] = useState<{ campo: '' | 'inmueble' | 'mes' | 'monto' | 'concepto' | 'archivo'; texto: string }>({ campo: '', texto: '' })

  // Control de acceso
  const [estadoAcceso, setEstadoAcceso] = useState<'cargando' | 'sin_sesion' | 'sin_permiso' | 'autorizado'>('cargando')
  const [emailAcceso, setEmailAcceso] = useState('')
  const [passwordAcceso, setPasswordAcceso] = useState('')
  const [errorAcceso, setErrorAcceso] = useState('')
  const [nombreAdmin, setNombreAdmin] = useState<string | null>(null)
  // Los campos de acceso empiezan bloqueados para que el navegador no los
  // rellene con la contraseña guardada. Se habilitan al tocarlos.
  const [camposAccesoListos, setCamposAccesoListos] = useState(false)

  // Fecha oficial que publica el BCV para la tasa del condominio elegido.
  const condoTasa = condominios.find((c) => c.id === condoId)
  const fechaOficialTasa = condoTasa?.tasa_fecha_bcv
    ? new Date(condoTasa.tasa_fecha_bcv)
    : null
  const fechaOficialTasaTexto =
    fechaOficialTasa && !Number.isNaN(fechaOficialTasa.getTime())
      ? fechaOficialTasa.toLocaleDateString('es-VE', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })
      : null

  const recibosAdminFiltrados = recibosAdmin.filter((r) => {
    const q = filtroEliminar.trim().toLowerCase()
    if (!q) return true
    return `${r.mes_anio || ''} ${r.concepto || ''} ${r.inmuebles?.identificador || ''} ${r.inmuebles?.propietario_nombre || ''}`
      .toLowerCase()
      .includes(q)
  })

  const pagosAprobadosFiltrados = pagosAprobados.filter((p) => {
    const q = filtroPagoAprobado.trim().toLowerCase()
    if (!q) return true
    return `${p.referencia || ''} ${p.recibos?.mes_anio || ''} ${p.recibos?.inmuebles?.identificador || ''} ${p.recibos?.inmuebles?.propietario_nombre || ''}`
      .toLowerCase()
      .includes(q)
  })

  async function verificarAcceso() {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      setEstadoAcceso('sin_sesion')
      return
    }

    const perfil = await obtenerPerfil()
    if (perfil?.rol === 'admin') {
      resetearPanel()
      setNombreAdmin(perfil.nombre)
      setEstadoAcceso('autorizado')
      cargarCondominios()
    } else {
      setEstadoAcceso('sin_permiso')
    }
  }

  // Deja el panel limpio: ninguna selección ni mensaje de una sesión anterior
  function resetearPanel() {
    setCondominios([])
    setCondoId('')
    setTasaBcv('')
    setInmuebles([])
    setPagosPendientes([])
    setMensaje('')
    setSincronizandoBcv(false)
    setPagoARechazar(null)
    setMotivoRechazoInput('')
    setInmuebleRecibo('')
    setMontoUsd('')
    setArchivoNuevoRecibo(null)
    setErrorRecibo({ campo: '', texto: '' })
    if (archivoNuevoReciboRef.current) archivoNuevoReciboRef.current.value = ''
    setMostrarEliminarRecibos(false)
    setMostrarRevertirPago(false)
    setPagoARevertir(null)
    setToast(null)
  }

  useEffect(() => {
    // Sincroniza el estado de acceso con Supabase (sistema externo).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    verificarAcceso()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function iniciarSesionAdmin(e: React.FormEvent) {
    e.preventDefault()
    setErrorAcceso('')
    const { error } = await supabase.auth.signInWithPassword({
      email: emailAcceso,
      password: passwordAcceso,
    })

    if (error) {
      setErrorAcceso('Correo o contraseña incorrectos.')
      return
    }

    setPasswordAcceso('')
    setEstadoAcceso('cargando')
    await verificarAcceso()
  }

  async function cerrarSesionAdmin() {
    await supabase.auth.signOut()
    resetearPanel()
    setEstadoAcceso('sin_sesion')
    setEmailAcceso('')
    setPasswordAcceso('')
    setErrorAcceso('')
    setCamposAccesoListos(false)
  }

  async function cargarCondominios() {
    const { data } = await supabase.from('condominios').select('*')
    if (data) setCondominios(data)
  }

  async function seleccionarCondominio(id: string) {
    setCondoId(id)
    setMensaje('')
    const condo = condominios.find(c => c.id === id)
    if (condo) setTasaBcv(formatearTasa(Number(condo.tasa_bcv)))

    if (id) {
      // Cargar inmuebles del condominio
      const { data: inmData } = await supabase
        .from('inmuebles')
        .select('*')
        .eq('condominio_id', id)
      if (inmData) {
        const ordenados = inmData
          .slice()
          .sort((a, b) =>
            String(a.identificador).localeCompare(String(b.identificador), 'es', {
              numeric: true,
            })
          )
        setInmuebles(ordenados)
      }

      // Actualizar los intereses de mora antes de mostrar los pagos
      await supabase.rpc('calcular_intereses')

      cargarPagosPendientes(id)
      sincronizarTasaBcv(id)
    }
  }

  // Sube el recibo detallado y guarda su ruta en el recibo
  async function subirDetalle(reciboId: string, archivo: File) {
    const extension = archivo.name.split('.').pop()?.toLowerCase() || ''
    const extensionesPermitidas = ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png']

    if (!extensionesPermitidas.includes(extension)) {
      setToast({
        id: Date.now(),
        tipo: 'error',
        texto: 'El recibo detallado debe ser PDF, Word (DOC/DOCX), JPG o PNG.',
      })
      return false
    }

    const tipo = archivo.type || 'application/octet-stream'

    if (archivo.size > 10 * 1024 * 1024) {
      setToast({
        id: Date.now(),
        tipo: 'error',
        texto: 'El archivo no puede superar los 10 MB.',
      })
      return false
    }

    setSubiendoDetalle(true)

    const nombreLimpio = archivo.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9._-]/g, '-')
    const path = `${reciboId}/${Date.now()}-${nombreLimpio}`

    const { error: errorSubida } = await supabase.storage
      .from('recibos-detalle')
      .upload(path, archivo, { upsert: false, contentType: tipo })

    if (errorSubida) {
      setSubiendoDetalle(false)
      setToast({
        id: Date.now(),
        tipo: 'error',
        texto: `No se pudo subir el archivo: ${errorSubida.message}`,
      })
      return false
    }

    const { error: errorGuardado } = await supabase
      .from('recibos')
      .update({
        detalle_path: path,
        detalle_nombre: archivo.name,
        detalle_tipo: tipo,
        detalle_tamano: archivo.size,
      })
      .eq('id', reciboId)

    if (errorGuardado) {
      // Si no se pudo guardar la ruta, no dejar el archivo huérfano
      await supabase.storage.from('recibos-detalle').remove([path])
      setSubiendoDetalle(false)
      setToast({
        id: Date.now(),
        tipo: 'error',
        texto: `No se pudo guardar el adjunto: ${errorGuardado.message}`,
      })
      return false
    }

    setSubiendoDetalle(false)
    return true
  }

  // Abre la lista de recibos para eliminar
  async function abrirEliminarRecibos() {
    setMostrarEliminarRecibos(true)
    setFiltroEliminar('')
    setReciboAEliminar(null)

    const ids = inmuebles.map((i) => i.id)
    if (ids.length === 0) {
      setRecibosAdmin([])
      return
    }

    const { data, error } = await supabase
      .from('recibos')
      .select('*, inmuebles(identificador, propietario_nombre), pagos!recibo_id(count)')
      .in('inmueble_id', ids)
      .order('created_at', { ascending: false })

    if (error) {
      setToast({
        id: Date.now(),
        tipo: 'error',
        texto: `No se pudieron cargar los recibos: ${error.message}`,
      })
      return
    }

    setRecibosAdmin(data || [])
  }

  function cerrarEliminarRecibos() {
    setMostrarEliminarRecibos(false)
    setFiltroEliminar('')
    setReciboAEliminar(null)
  }

  // Borra el recibo y su archivo adjunto (el archivo primero: la política
  // de Storage necesita que el recibo todavía exista).
  async function eliminarReciboConfirmado() {
    if (!reciboAEliminar) return

    setEliminandoRecibo(true)

    if (reciboAEliminar.detalle_path) {
      const { error: errorArchivo } = await supabase.storage
        .from('recibos-detalle')
        .remove([reciboAEliminar.detalle_path])

      if (errorArchivo) {
        setEliminandoRecibo(false)
        setToast({
          id: Date.now(),
          tipo: 'error',
          texto: `No se pudo borrar el archivo adjunto: ${errorArchivo.message}`,
        })
        return
      }
    }

    const { error } = await supabase
      .from('recibos')
      .delete()
      .eq('id', reciboAEliminar.id)

    setEliminandoRecibo(false)

    if (error) {
      setToast({
        id: Date.now(),
        tipo: 'error',
        texto: `No se pudo eliminar el recibo: ${error.message}`,
      })
      return
    }

    setRecibosAdmin((prev) => prev.filter((r) => r.id !== reciboAEliminar.id))
    setReciboAEliminar(null)
    setToast({
      id: Date.now(),
      tipo: 'exito',
      texto: 'Recibo eliminado correctamente.',
    })
  }

  // Abre la lista de pagos aprobados para revertir uno
  async function abrirRevertirPago() {
    setMostrarRevertirPago(true)
    setFiltroPagoAprobado('')
    setPagoARevertir(null)

    const { data, error } = await supabase
      .from('pagos')
      .select(`
        *,
        recibos!recibo_id (
          mes_anio, monto_usd, monto_abonado, interes_moratorio,
          inmuebles ( id, identificador, propietario_nombre, condominio_id )
        )
      `)
      .eq('estado', 'aprobado')
      .order('created_at', { ascending: false })

    if (error) {
      setToast({
        id: Date.now(),
        tipo: 'error',
        texto: `No se pudieron cargar los pagos: ${error.message}`,
      })
      return
    }

    setPagosAprobados(
      (data || []).filter(
        (p: any) => p.recibos?.inmuebles?.condominio_id === condoId
      )
    )
  }

  function cerrarRevertirPago() {
    setMostrarRevertirPago(false)
    setFiltroPagoAprobado('')
    setPagoARevertir(null)
  }

  async function revertirPagoConfirmado() {
    if (!pagoARevertir) return
    setRevirtiendoPago(true)

    const { data, error } = await supabase.rpc('revertir_pago', {
      p_pago_id: pagoARevertir.id,
    })

    setRevirtiendoPago(false)

    if (error) {
      setToast({
        id: Date.now(),
        tipo: 'error',
        texto: `No se pudo revertir el pago: ${error.message}`,
      })
      return
    }

    const saldoFavor = Number((data as { saldo_favor?: number } | null)?.saldo_favor || 0)
    setPagosAprobados((prev) => prev.filter((p) => p.id !== pagoARevertir.id))
    setPagoARevertir(null)
    setToast({
      id: Date.now(),
      tipo: 'exito',
      texto: `Pago revertido. Las deudas volvieron a su estado anterior${saldoFavor > 0 ? ` y el saldo a favor quedó en $${formatearMonto(saldoFavor)}` : ''}.`,
    })
    cargarPagosPendientes(condoId)
  }

  async function cargarPagosPendientes(idCondo: string) {
    // Traer pagos pendientes junto con la info del recibo y del inmueble
    const { data } = await supabase
      .from('pagos')
      .select(`
        *,
        recibos!recibo_id (
          *,
          inmuebles ( id, identificador, propietario_nombre, condominio_id )
        )
      `)
      .eq('estado', 'pendiente')
      .order('created_at', { ascending: false })

    if (data) {
      // Filtrar solo los que pertenecen a este condominio
      const filtrados = data.filter(p => p.recibos?.inmuebles?.condominio_id === idCondo)
      setPagosPendientes(filtrados)
    }
  }

  async function actualizarTasa(e: React.FormEvent) {
    e.preventDefault()
    if (!condoId || !tasaBcv) return
    let { error } = await supabase
      .from('condominios')
      .update({
        tasa_bcv: redondearTasa(Number(tasaBcv)),
        tasa_actualizada_en: new Date().toISOString(),
        // Al cargarla a mano, el administrador asume que es la del día.
        tasa_fecha_bcv: new Date().toISOString(),
      })
      .eq('id', condoId)

    // Si la migración 06 todavía no se ejecutó, actualizar al menos la tasa.
    if (error && /column .* does not exist/i.test(error.message)) {
      const reintento = await supabase
        .from('condominios')
        .update({ tasa_bcv: redondearTasa(Number(tasaBcv)) })
        .eq('id', condoId)
      error = reintento.error
    }

    if (!error) {
      setTasaBcv(formatearTasa(Number(tasaBcv)))
      setMensaje(`Tasa BCV actualizada a Bs. ${formatearMonto(Number(tasaBcv))}`)
      cargarCondominios()
    }
  }

  async function sincronizarTasaBcv(idCondo?: string) {
    const targetId = idCondo || condoId
    if (!targetId) return

    setSincronizandoBcv(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/tasa-bcv', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ condominioId: targetId }),
      })
      const data = await res.json()
      if (res.ok && data?.tasa) {
        const tasaFormateada = formatearMonto(Number(data.tasa))
        const tasaIngresable = formatearTasa(Number(data.tasa))
        const fechaOficial = data?.fechaActualizacion
          ? new Date(data.fechaActualizacion)
          : null
        const fechaTexto =
          fechaOficial && !Number.isNaN(fechaOficial.getTime())
            ? ` — tasa oficial del ${fechaOficial.toLocaleDateString('es-VE', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              })}`
            : ''
        setTasaBcv(tasaIngresable)
        setMensaje(`Tasa BCV sincronizada automáticamente: Bs. ${tasaFormateada}${fechaTexto}`)
        cargarCondominios()
      } else {
        setMensaje(data?.error || 'No se pudo sincronizar la tasa con el BCV.')
      }
    } catch {
      setMensaje('Error de conexión al consultar la tasa BCV.')
    } finally {
      setSincronizandoBcv(false)
    }
  }

  async function gestionarPago(pagoId: string, reciboId: string, accion: 'aprobado' | 'rechazado', motivo?: string) {
    if (accion === 'rechazado') {
      const motivoRechazo = motivo?.trim() || 'Pago rechazado por la administración.'
      await supabase.from('pagos').update({ estado: 'rechazado' }).eq('id', pagoId)

      // Devolver a pendiente las deudas que el pago había marcado en revisión.
      const { error: errorRevertir } = await supabase.rpc('revertir_pago_en_revision', {
        p_pago_id: pagoId,
      })

      if (errorRevertir) {
        await supabase
          .from('recibos')
          .update({ estado: 'pendiente' })
          .eq('id', reciboId)
      }

      await supabase
        .from('recibos')
        .update({ motivo_rechazo: motivoRechazo })
        .eq('id', reciboId)

      setMensaje('Pago rechazado correctamente.')
      cargarPagosPendientes(condoId)
      return
    }

    // Al aprobar, la base reparte el monto entre todas las deudas del
    // apartamento (de la más antigua a la más nueva). Lo que sobre queda
    // como saldo a favor del inmueble.
    const { data, error } = await supabase.rpc('aprobar_pago', { p_pago_id: pagoId })

    if (error && /function .* does not exist|could not find/i.test(error.message)) {
      // Compatibilidad si la migración 10 todavía no se ejecutó.
      const pago = pagosPendientes.find(p => p.id === pagoId)
      const montoTotalUsd =
        Number(pago?.recibos?.monto_usd || 0) +
        Number(pago?.recibos?.interes_moratorio || 0)
      const abonadoPrevio = Number(pago?.recibos?.monto_abonado || 0)
      const tasa = Number(tasaBcv) || 1
      const montoUsdGuardado = Number(pago?.monto_usd)
      const tasaPago = Number(pago?.tasa_bcv) || tasa
      const abonoUsd =
        Number.isFinite(montoUsdGuardado) && montoUsdGuardado > 0
          ? montoUsdGuardado
          : pago?.moneda === 'USD'
            ? Number(pago?.monto_pagado || 0)
            : Number(pago?.monto_pagado || 0) / tasaPago

      const nuevoAbonado = Number(
        Math.min(montoTotalUsd, abonadoPrevio + abonoUsd).toFixed(2)
      )
      await supabase.from('pagos').update({ estado: 'aprobado' }).eq('id', pagoId)
      await supabase
        .from('recibos')
        .update({
          estado: nuevoAbonado >= montoTotalUsd - 0.01 ? 'pagado' : 'pendiente',
          motivo_rechazo: null,
          monto_abonado: nuevoAbonado,
        })
        .eq('id', reciboId)
      setMensaje('Pago aprobado correctamente.')
      cargarPagosPendientes(condoId)
      return
    }

    if (error) {
      setToast({
        id: Date.now(),
        tipo: 'error',
        texto: `No se pudo aprobar el pago: ${error.message}`,
      })
      return
    }

    const saldoFavor = Number((data as { saldo_favor?: number } | null)?.saldo_favor || 0)
    setMensaje(
      saldoFavor > 0
        ? `Pago aprobado. El apartamento quedó con un saldo a favor de $${formatearMonto(saldoFavor)}.`
        : 'Pago aprobado correctamente.'
    )
    cargarPagosPendientes(condoId)
  }

  async function confirmarRechazo(e: React.FormEvent) {
    e.preventDefault()
    if (!pagoARechazar) return
    await gestionarPago(pagoARechazar.pagoId, pagoARechazar.reciboId, 'rechazado', motivoRechazoInput)
    setPagoARechazar(null)
    setMotivoRechazoInput('')
  }

  async function crearRecibo(e: React.FormEvent) {
    e.preventDefault()
    setErrorRecibo({ campo: '', texto: '' })

    if (!inmuebleRecibo) {
      setErrorRecibo({ campo: 'inmueble', texto: 'Selecciona un apartamento.' })
      return
    }

    if (!mesAnio.trim()) {
      setErrorRecibo({ campo: 'mes', texto: 'Indica el mes del recibo.' })
      return
    }

    if (!concepto.trim()) {
      setErrorRecibo({ campo: 'concepto', texto: 'Indica el concepto del cobro.' })
      return
    }

    const monto = Number(montoUsd)
    if (!montoUsd.trim() || !Number.isFinite(monto) || monto <= 0) {
      setErrorRecibo({ campo: 'monto', texto: 'Ingresa un monto mayor a 0.' })
      return
    }

    // El recibo detallado es parte del recibo: no se puede emitir sin él.
    if (!archivoNuevoRecibo) {
      setErrorRecibo({
        campo: 'archivo',
        texto: 'Adjunta el recibo de condominio detallado.',
      })
      return
    }

    const datosRecibo = {
      inmueble_id: inmuebleRecibo,
      mes_anio: mesAnio.trim(),
      concepto: concepto.trim(),
      monto_usd: monto,
      estado: 'pendiente',
    }

    let { data: nuevoRecibo, error } = await supabase
      .from('recibos')
      .insert({
        ...datosRecibo,
        fecha_vencimiento: fechaVencimientoDesdeMes(mesAnio.trim()),
      })
      .select('id')
      .single()

    // Si la migración 09 todavía no se ejecutó, emitir sin la fecha.
    if (error && /column .* does not exist/i.test(error.message)) {
      const reintento = await supabase
        .from('recibos')
        .insert(datosRecibo)
        .select('id')
        .single()
      nuevoRecibo = reintento.data
      error = reintento.error
    }

    if (error || !nuevoRecibo) {
      setToast({
        id: Date.now(),
        tipo: 'error',
        texto: `No se pudo emitir el recibo: ${error?.message || 'error desconocido'}`,
      })
      return
    }

    // Se adjunta el recibo detallado al recibo recién creado.
    const adjuntado = await subirDetalle(nuevoRecibo.id, archivoNuevoRecibo)

    if (!adjuntado) {
      // Si el archivo no se pudo adjuntar, no dejar un recibo incompleto.
      await supabase.from('recibos').delete().eq('id', nuevoRecibo.id)
      setToast({
        id: Date.now(),
        tipo: 'error',
        texto: 'No se emitió el recibo porque no se pudo adjuntar el detalle.',
      })
      return
    }

    // Si el apartamento tiene saldo a favor, se aplica al recibo nuevo.
    await supabase.rpc('aplicar_saldo_favor', { p_inmueble: inmuebleRecibo })

    setToast({
      id: Date.now(),
      tipo: 'exito',
      texto: `Recibo de ${mesAnio} emitido con su recibo detallado.`,
    })
    setMontoUsd('')
    setArchivoNuevoRecibo(null)
    if (archivoNuevoReciboRef.current) archivoNuevoReciboRef.current.value = ''
  }

  // Crea una URL temporal para mostrar el archivo antes de emitir el recibo.
  // Se libera al cambiar de archivo o salir del panel.
  useEffect(() => {
    if (!archivoNuevoRecibo) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setVistaPreviaArchivo(null)
      return
    }
    const url = URL.createObjectURL(archivoNuevoRecibo)
    setVistaPreviaArchivo(url)
    return () => URL.revokeObjectURL(url)
  }, [archivoNuevoRecibo])

  // El aviso se cierra solo a los 3 segundos
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(timer)
  }, [toast])

  // Pantallas de acceso: se muestran antes del panel
  if (estadoAcceso === 'cargando') {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center text-slate-500 text-sm">
        Verificando acceso…
      </main>
    )
  }

  if (estadoAcceso === 'sin_sesion') {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6 text-slate-800">
        <form
          onSubmit={iniciarSesionAdmin}
          autoComplete="off"
          className="w-full max-w-sm bg-white p-6 rounded-2xl shadow-sm border border-slate-200 space-y-4"
        >
          <div>
            <h1 className="text-xl font-bold text-slate-900">Acceso de administración</h1>
            <p className="text-sm text-slate-500 mt-1">Solo personal autorizado</p>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Correo</label>
            <input
              type="email"
              required
              name="correo-admin"
              autoComplete="off"
              readOnly={!camposAccesoListos}
              onFocus={() => setCamposAccesoListos(true)}
              className="w-full p-2.5 border rounded-lg text-sm bg-white text-slate-900"
              value={emailAcceso}
              onChange={(e) => setEmailAcceso(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Contraseña</label>
            <input
              type="password"
              required
              name="clave-admin"
              autoComplete="new-password"
              readOnly={!camposAccesoListos}
              onFocus={() => setCamposAccesoListos(true)}
              className="w-full p-2.5 border rounded-lg text-sm bg-white text-slate-900"
              value={passwordAcceso}
              onChange={(e) => setPasswordAcceso(e.target.value)}
            />
          </div>

          {errorAcceso && (
            <p className="text-xs font-medium text-red-600">{errorAcceso}</p>
          )}

          <button
            type="submit"
            className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2.5 rounded-lg text-sm font-semibold"
          >
            Entrar
          </button>

          <Link href="/" className="block text-center text-xs text-slate-500 hover:underline">
            ← Volver al portal de vecinos
          </Link>
        </form>
      </main>
    )
  }

  if (estadoAcceso === 'sin_permiso') {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6 text-slate-800">
        <div className="w-full max-w-sm bg-white p-6 rounded-2xl shadow-sm border border-slate-200 space-y-4 text-center">
          <h1 className="text-lg font-bold text-slate-900">Sin permiso</h1>
          <p className="text-sm text-slate-600">
            Tu cuenta no tiene rol de administrador. Pide acceso a la junta de condominio.
          </p>
          <button
            onClick={cerrarSesionAdmin}
            className="w-full border rounded-lg py-2.5 text-sm text-slate-600 hover:bg-slate-100"
          >
            Cerrar sesión
          </button>
          <Link href="/" className="block text-xs text-slate-500 hover:underline">
            ← Volver al portal de vecinos
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 md:p-10 text-slate-800">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Panel de Administración</h1>
            <p className="text-sm text-slate-500">Gestiona recibos, tasa BCV y aprueba pagos</p>
            {nombreAdmin && (
              <p className="text-xs text-slate-400 mt-1">Sesión: {nombreAdmin}</p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <Link href="/" className="text-sm font-semibold text-blue-600 hover:underline">
              ← Ir a vista de Vecinos
            </Link>
            <button
              onClick={cerrarSesionAdmin}
              className="text-sm font-semibold text-slate-600 border rounded-lg px-3 py-1.5 hover:bg-slate-100"
            >
              Cerrar sesión
            </button>
          </div>
        </div>

        {/* Selector de Condominio */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <label className="block text-sm font-semibold mb-2">Selecciona el Condominio a administrar</label>
          <select 
            className="w-full p-3 border border-slate-300 rounded-xl bg-white"
            value={condoId}
            onChange={(e) => seleccionarCondominio(e.target.value)}
          >
            <option value="" disabled>-- Elige un condominio --</option>
            {condominios.map(c => (
              <option key={c.id} value={c.id}>{c.nombre} ({c.ciudad})</option>
            ))}
          </select>
        </div>

        {mensaje && (
          <div className="p-4 bg-blue-50 border border-blue-200 text-blue-800 rounded-xl text-sm font-medium">
            {mensaje}
          </div>
        )}

        {condoId && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Actualizar Tasa BCV */}
            <form onSubmit={actualizarTasa} className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 space-y-4">
              <h2 className="text-lg font-bold">Tasa BCV del Condominio</h2>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Tasa actual (Bs. por $1)</label>
                <input 
                  type="number" 
                  step="0.01"
                  className="w-full p-2.5 border rounded-lg"
                  value={tasaBcv}
                  onChange={(e) => setTasaBcv(e.target.value)}
                />
                {fechaOficialTasaTexto && (
                  <p className="mt-1 text-xs text-slate-500">
                    Tasa oficial del BCV del {fechaOficialTasaTexto}
                  </p>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button type="submit" className="flex-1 bg-slate-900 hover:bg-slate-800 text-white py-2.5 rounded-lg text-sm font-semibold">
                  Actualizar Manual
                </button>
                <button
                  type="button"
                  disabled={sincronizandoBcv}
                  onClick={() => sincronizarTasaBcv()}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-2.5 rounded-lg text-sm font-semibold"
                >
                  {sincronizandoBcv ? 'Sincronizando...' : 'Sincronizar con BCV'}
                </button>
              </div>
            </form>

            {/* Emitir Nuevo Recibo */}
            <form onSubmit={crearRecibo} noValidate className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-bold">Emitir Nuevo Recibo</h2>
                <button
                  type="button"
                  onClick={abrirEliminarRecibos}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-800 hover:underline"
                >
                  Eliminar un recibo
                </button>
              </div>
              <SelectorApartamento
                inmuebles={inmuebles}
                value={inmuebleRecibo}
                error={errorRecibo.campo === 'inmueble'}
                onChange={(id) => {
                  setInmuebleRecibo(id)
                  setErrorRecibo({ campo: '', texto: '' })
                }}
              />
              {errorRecibo.campo === 'inmueble' && (
                <p className="text-xs font-medium text-red-600">{errorRecibo.texto}</p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <input 
                  type="text" placeholder="Mes (Ej: Dic 2026)"
                  className={`p-2.5 border rounded-lg text-sm ${errorRecibo.campo === 'mes' ? 'border-red-400' : ''}`}
                  value={mesAnio}
                  onChange={(e) => {
                    setMesAnio(e.target.value)
                    setErrorRecibo({ campo: '', texto: '' })
                  }}
                />
                <input 
                  type="number" step="0.01" placeholder="Monto USD ($)"
                  className={`p-2.5 border rounded-lg text-sm ${errorRecibo.campo === 'monto' ? 'border-red-400' : ''}`}
                  value={montoUsd}
                  onChange={(e) => {
                    setMontoUsd(e.target.value)
                    setErrorRecibo({ campo: '', texto: '' })
                  }}
                />
              </div>
              {(errorRecibo.campo === 'mes' || errorRecibo.campo === 'monto') && (
                <p className="text-xs font-medium text-red-600">{errorRecibo.texto}</p>
              )}
              <input 
                type="text" placeholder="Concepto"
                className={`w-full p-2.5 border rounded-lg text-sm ${errorRecibo.campo === 'concepto' ? 'border-red-400' : ''}`}
                value={concepto}
                onChange={(e) => {
                  setConcepto(e.target.value)
                  setErrorRecibo({ campo: '', texto: '' })
                }}
              />
              {errorRecibo.campo === 'concepto' && (
                <p className="text-xs font-medium text-red-600">{errorRecibo.texto}</p>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Recibo de condominio detallado <span className="text-rose-600">*</span>
                </label>
                <input
                  ref={archivoNuevoReciboRef}
                  type="file"
                  accept=".pdf,.doc,.docx,image/jpeg,image/png"
                  onChange={(e) => {
                    setArchivoNuevoRecibo(e.target.files?.[0] || null)
                    if (errorRecibo.campo === 'archivo') {
                      setErrorRecibo({ campo: '', texto: '' })
                    }
                  }}
                  className={`w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-100 file:text-slate-700 file:text-xs file:font-semibold hover:file:bg-slate-200 ${
                    errorRecibo.campo === 'archivo' ? 'border border-red-400 rounded-lg p-1' : ''
                  }`}
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  PDF, Word (DOC/DOCX), JPG o PNG de hasta 10 MB. El propietario
                  podrá abrirlo o descargarlo desde su portal.
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Recomendado: PDF. Se ve en cualquier teléfono o computadora sin
                  necesidad de Word.
                </p>
                {errorRecibo.campo === 'archivo' && (
                  <p className="mt-1 text-xs font-medium text-red-600">{errorRecibo.texto}</p>
                )}
              </div>

              {/* Vista previa del recibo antes de emitirlo */}
              {archivoNuevoRecibo && (() => {
                const esWord = /\.docx?$/i.test(archivoNuevoRecibo.name)
                const esImagen =
                  archivoNuevoRecibo.type.startsWith('image/') ||
                  /\.(jpe?g|png)$/i.test(archivoNuevoRecibo.name)
                const inmuebleDelRecibo = inmuebles.find((i) => i.id === inmuebleRecibo)

                return (
                  <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-700">
                          Vista previa antes de emitir
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {archivoNuevoRecibo.name} ·{' '}
                          {formatearMonto(archivoNuevoRecibo.size / 1024 / 1024)} MB
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setArchivoNuevoRecibo(null)
                          if (archivoNuevoReciboRef.current) {
                            archivoNuevoReciboRef.current.value = ''
                          }
                        }}
                        className="shrink-0 text-[11px] font-semibold text-rose-600 hover:underline"
                      >
                        Quitar
                      </button>
                    </div>

                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-[11px]">
                      <div className="min-w-0">
                        <dt className="text-slate-500">Apartamento</dt>
                        <dd className="font-semibold text-slate-800 break-words">
                          {inmuebleDelRecibo
                            ? `${inmuebleDelRecibo.identificador} — ${inmuebleDelRecibo.propietario_nombre}`
                            : 'Sin seleccionar'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Mes</dt>
                        <dd className="font-semibold text-slate-800">
                          {mesAnio.trim() || 'Sin definir'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Monto</dt>
                        <dd className="font-semibold text-slate-800">
                          ${formatearMonto(Number(montoUsd) || 0)}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-slate-500">Concepto</dt>
                        <dd className="font-semibold text-slate-800 break-words">
                          {concepto.trim() || 'Sin definir'}
                        </dd>
                      </div>
                    </dl>

                    {esWord ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-800">
                        Los archivos de Word no se pueden previsualizar dentro del
                        navegador. Para revisar el recibo sin descargarlo, adjúntalo
                        en PDF.
                      </div>
                    ) : vistaPreviaArchivo ? (
                      <div className="space-y-2">
                        {esImagen ? (
                          // La imagen viene de un archivo local (blob), no de un servidor.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={vistaPreviaArchivo}
                            alt={`Vista previa de ${archivoNuevoRecibo.name}`}
                            className="max-h-80 w-auto max-w-full mx-auto rounded-lg border border-slate-200 bg-white"
                          />
                        ) : (
                          <iframe
                            src={vistaPreviaArchivo}
                            title="Vista previa del recibo detallado"
                            className="w-full h-80 sm:h-96 rounded-lg border border-slate-200 bg-white"
                          />
                        )}
                        <a
                          href={vistaPreviaArchivo}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-[11px] font-semibold text-blue-600 hover:underline"
                        >
                          Abrir en otra pestaña
                        </a>
                      </div>
                    ) : null}
                  </div>
                )
              })()}

              <button
                type="submit"
                disabled={subiendoDetalle}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 rounded-lg text-sm font-semibold"
              >
                {subiendoDetalle ? 'Adjuntando recibo…' : 'Emitir Recibo'}
              </button>
            </form>
          </div>
        )}

        {/* Pagos por Aprobar */}
        {condoId && (
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-lg font-bold">Pagos por Revisar ({pagosPendientes.length})</h2>
              <button
                type="button"
                onClick={abrirRevertirPago}
                className="text-xs font-semibold text-rose-600 hover:text-rose-800 hover:underline"
              >
                Revertir un pago aprobado
              </button>
            </div>
            {pagosPendientes.length === 0 ? (
              <p className="text-sm text-slate-500">No hay pagos pendientes por revisar en este momento.</p>
            ) : (
              <div className="space-y-3">
                {pagosPendientes.map(p => (
                  <div key={p.id} className="p-4 border rounded-xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-50">
                    <div>
                      <p className="font-bold text-slate-800">
                        {p.recibos?.inmuebles?.identificador} ({p.recibos?.inmuebles?.propietario_nombre})
                      </p>
                      <p className="text-xs text-slate-500">
                        Recibo: {p.recibos?.mes_anio} | Método: <strong>{p.metodo}</strong> | Ref: <strong>{p.referencia}</strong>
                      </p>
                      {p.created_at && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          Fecha y hora: <strong>{new Date(p.created_at).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' })}</strong>
                        </p>
                      )}
                      <p className="text-sm font-semibold text-blue-600 mt-1">
                        Reportado: {p.moneda} {formatearMonto(Number(p.monto_pagado))}
                      </p>
                      {Number(p.monto_usd) > 0 && (
                        <p className="text-xs text-slate-500">
                          Equivale a <strong>${formatearMonto(Number(p.monto_usd))}</strong>
                          {Number(p.tasa_bcv) > 0 && (
                            <> a Bs. {formatearMonto(Number(p.tasa_bcv))}</>
                          )}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button 
                        onClick={() => gestionarPago(p.id, p.recibos.id, 'aprobado')}
                        className="bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold"
                      >
                        Aprobar
                      </button>
                      <button 
                        onClick={() => {
                          setPagoARechazar({
                            pagoId: p.id,
                            reciboId: p.recibos.id,
                            info: `${p.recibos?.inmuebles?.identificador} (${p.recibos?.mes_anio})`,
                          })
                          setMotivoRechazoInput('')
                        }}
                        className="bg-red-100 hover:bg-red-200 text-red-700 px-3 py-1.5 rounded-lg text-xs font-semibold"
                      >
                        Rechazar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </div>

      {/* Modal para revertir un pago aprobado */}
      {mostrarRevertirPago && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg max-h-[90vh] rounded-2xl shadow-xl border border-slate-200 p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Revertir un pago</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {pagoARevertir
                    ? 'Las deudas volverán al estado que tenían antes de aprobar este pago.'
                    : 'Busca el pago que quieres deshacer.'}
                </p>
              </div>
              <button
                type="button"
                onClick={cerrarRevertirPago}
                disabled={revirtiendoPago}
                aria-label="Cerrar"
                className="shrink-0 text-slate-400 hover:text-slate-700 text-xl leading-none px-1 disabled:opacity-50"
              >
                ×
              </button>
            </div>

            {pagoARevertir ? (
              <div className="space-y-4">
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl space-y-1">
                  <p className="font-semibold text-rose-800">
                    {pagoARevertir.recibos?.inmuebles?.identificador} —{' '}
                    {pagoARevertir.recibos?.mes_anio}
                  </p>
                  <p className="text-xs text-rose-700">
                    Referencia: {pagoARevertir.referencia} · Monto:{' '}
                    {pagoARevertir.moneda}{' '}
                    {formatearMonto(Number(pagoARevertir.monto_pagado))}
                  </p>
                  <p className="text-xs text-rose-700">
                    Se deshace el reparto de este pago y se restaura el saldo anterior.
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={revertirPagoConfirmado}
                    disabled={revirtiendoPago}
                    className="flex-1 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white py-2.5 rounded-lg text-sm font-semibold"
                  >
                    {revirtiendoPago ? 'Revirtiendo…' : 'Sí, revertir pago'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPagoARevertir(null)}
                    disabled={revirtiendoPago}
                    className="px-4 py-2.5 border rounded-lg text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <>
                <input
                  type="search"
                  value={filtroPagoAprobado}
                  onChange={(e) => setFiltroPagoAprobado(e.target.value)}
                  placeholder="Buscar por referencia, mes o apartamento…"
                  className="w-full p-2.5 border rounded-lg text-sm"
                />

                <div className="overflow-y-auto space-y-2 pr-1">
                  {pagosAprobadosFiltrados.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">
                      No hay pagos aprobados que coincidan con la búsqueda.
                    </p>
                  ) : (
                    pagosAprobadosFiltrados.map((p) => (
                      <div
                        key={p.id}
                        className="p-3 border rounded-xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-slate-50"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 text-sm">
                            {p.recibos?.inmuebles?.identificador} — {p.recibos?.mes_anio}
                          </p>
                          <p className="text-xs text-slate-500">
                            Ref: {p.referencia} · {p.moneda}{' '}
                            {formatearMonto(Number(p.monto_pagado))}
                            {Number(p.monto_usd) > 0 && ` (≈ $${formatearMonto(Number(p.monto_usd))})`}
                          </p>
                          {p.created_at && (
                            <p className="text-xs text-slate-400 mt-0.5">
                              {new Date(p.created_at).toLocaleString('es-VE', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setPagoARevertir(p)}
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                        >
                          Revertir
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  onClick={cerrarRevertirPago}
                  className="self-end px-4 py-2 border rounded-lg text-sm text-slate-600 hover:bg-slate-100"
                >
                  Cerrar
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal para eliminar recibos */}
      {mostrarEliminarRecibos && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg max-h-[90vh] rounded-2xl shadow-xl border border-slate-200 p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Eliminar recibo</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {reciboAEliminar
                    ? 'Esta acción no se puede deshacer.'
                    : 'Busca el recibo que quieres borrar.'}
                </p>
              </div>
              <button
                type="button"
                onClick={cerrarEliminarRecibos}
                disabled={eliminandoRecibo}
                aria-label="Cerrar"
                className="shrink-0 text-slate-400 hover:text-slate-700 text-xl leading-none px-1 disabled:opacity-50"
              >
                ×
              </button>
            </div>

            {reciboAEliminar ? (
              <div className="space-y-4">
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl space-y-1">
                  <p className="font-semibold text-rose-800">
                    {reciboAEliminar.inmuebles?.identificador} — {reciboAEliminar.mes_anio}
                  </p>
                  <p className="text-xs text-rose-700">
                    {reciboAEliminar.concepto} · ${formatearMonto(Number(reciboAEliminar.monto_usd))}
                  </p>
                  {reciboAEliminar.detalle_path && (
                    <p className="text-xs text-rose-700">
                      También se borrará el archivo detallado adjunto.
                    </p>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={eliminarReciboConfirmado}
                    disabled={eliminandoRecibo}
                    className="flex-1 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white py-2.5 rounded-lg text-sm font-semibold"
                  >
                    {eliminandoRecibo ? 'Eliminando…' : 'Sí, eliminar recibo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReciboAEliminar(null)}
                    disabled={eliminandoRecibo}
                    className="px-4 py-2.5 border rounded-lg text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <>
                <input
                  type="search"
                  value={filtroEliminar}
                  onChange={(e) => setFiltroEliminar(e.target.value)}
                  placeholder="Buscar por mes, apartamento o propietario…"
                  className="w-full p-2.5 border rounded-lg text-sm"
                />

                <div className="overflow-y-auto space-y-2 pr-1">
                  {recibosAdminFiltrados.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">
                      No hay recibos que coincidan con la búsqueda.
                    </p>
                  ) : (
                    recibosAdminFiltrados.map((r) => {
                      const pagosCount = Number(r.pagos?.[0]?.count || 0)
                      return (
                        <div
                          key={r.id}
                          className="p-3 border rounded-xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-slate-50"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 text-sm">
                              {r.inmuebles?.identificador} — {r.mes_anio}
                            </p>
                            <p className="text-xs text-slate-500">
                              {r.concepto} · ${formatearMonto(Number(r.monto_usd))}
                            </p>
                            <p className="text-xs text-slate-400 mt-0.5">
                              {r.estado}
                              {r.detalle_path ? ' · con detalle adjunto' : ' · sin detalle'}
                              {pagosCount > 0 && ` · ${pagosCount} pago(s)`}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={pagosCount > 0}
                            onClick={() => setReciboAEliminar(r)}
                            title={
                              pagosCount > 0
                                ? 'No se puede eliminar: tiene pagos registrados.'
                                : 'Eliminar este recibo'
                            }
                            className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {pagosCount > 0 ? 'Con pagos' : 'Eliminar'}
                          </button>
                        </div>
                      )
                    })
                  )}
                </div>

                <button
                  type="button"
                  onClick={cerrarEliminarRecibos}
                  className="self-end px-4 py-2 border rounded-lg text-sm text-slate-600 hover:bg-slate-100"
                >
                  Cerrar
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal para motivo de rechazo */}
      {pagoARechazar && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={confirmarRechazo}
            className="bg-white w-full max-w-md rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold text-slate-900">Rechazar pago</h3>
              <p className="text-xs text-slate-500 mt-0.5">{pagoARechazar.info}</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Motivo del rechazo (visible para el propietario)
              </label>
              <textarea
                rows={3}
                autoFocus
                placeholder="Ej: Número de referencia incorrecto o monto incompleto"
                className="w-full p-3 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                value={motivoRechazoInput}
                onChange={(e) => setMotivoRechazoInput(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPagoARechazar(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold"
              >
                Confirmar rechazo
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Aviso flotante (se cierra solo) */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50" role="status" aria-live="polite">
          <div
            className={`toast-in flex items-start gap-3 bg-white rounded-xl border px-4 py-3 shadow-lg ${
              toast.tipo === 'exito' ? 'border-green-200' : 'border-red-200'
            }`}
          >
            <span
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                toast.tipo === 'exito' ? 'bg-green-500' : 'bg-red-500'
              }`}
            >
              {toast.tipo === 'exito' ? '✓' : '!'}
            </span>
            <p className="text-sm text-slate-700">{toast.texto}</p>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Cerrar aviso"
              className="ml-2 text-slate-400 hover:text-slate-600 leading-none text-lg"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </main>
  )
}