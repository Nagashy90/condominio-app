'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { supabase } from '../lib/supabase'

// Día límite para reportar el pago de cada mes
const DIA_LIMITE_PAGO = 16

// Fila de datos con botón para copiar al portapapeles
function DatoCopiable({
  etiqueta,
  valor,
  mono = false,
}: {
  etiqueta: string
  valor: string
  mono?: boolean
}) {
  const [copiado, setCopiado] = useState(false)

  async function copiar() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(valor)
      } else {
        const ta = document.createElement('textarea')
        ta.value = valor
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1800)
    } catch {
      // Si el navegador bloquea el portapapeles, el usuario puede
      // seleccionar el texto a mano.
    }
  }

  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-wide text-slate-400">{etiqueta}</p>
        <p className={`text-slate-800 ${mono ? 'font-mono tracking-tight break-all' : ''}`}>
          {valor}
        </p>
      </div>
      <button
        type="button"
        onClick={copiar}
        aria-label={`Copiar ${etiqueta}`}
        className={`shrink-0 text-[11px] font-semibold px-2.5 py-1.5 rounded-md border transition ${
          copiado
            ? 'bg-green-50 border-green-200 text-green-700'
            : 'bg-white border-slate-200 text-blue-700 hover:bg-blue-50'
        }`}
      >
        {copiado ? '✓ Copiado' : 'Copiar'}
      </button>
    </div>
  )
}

export default function Home() {
  const [user, setUser] = useState<any>(null)
  const [cargandoAuth, setCargandoAuth] = useState(true)
  const [cargandoInmueble, setCargandoInmueble] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorAuth, setErrorAuth] = useState('')
  // Los campos de acceso empiezan bloqueados para que el navegador no los
  // rellene con la contraseña guardada. Se habilitan al tocarlos.
  const [camposAccesoListos, setCamposAccesoListos] = useState(false)

  const [condoSeleccionado, setCondoSeleccionado] = useState<any>(null)
  const [inmuebleUsuario, setInmuebleUsuario] = useState<any>(null)
  const [inmuebleId, setInmuebleId] = useState('')
  const [recibos, setRecibos] = useState<any[]>([])
  
  // Estados para el formulario de pago
  const [reciboAPagar, setReciboAPagar] = useState<any>(null)
  const [avisoPagoPara, setAvisoPagoPara] = useState<{
    monto_usd: number
    monto_abonado?: number | null
  } | null>(null)
  const [metodo, setMetodo] = useState('')
  const [errorMetodo, setErrorMetodo] = useState('')
  const [referencia, setReferencia] = useState('')
  const [montoAbonoUsd, setMontoAbonoUsd] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorMonto, setErrorMonto] = useState('')
  const [errorReferencia, setErrorReferencia] = useState('')

  const formPagoRef = useRef<HTMLFormElement>(null)
  const mensajeRef = useRef<HTMLDivElement>(null)

  const formatoMonto = (valor: number) =>
    new Intl.NumberFormat('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(valor)

  // Al abrir el formulario de pago, llevar al usuario directo a él
  useEffect(() => {
    if (reciboAPagar) {
      formPagoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [reciboAPagar])

  // Al mostrar un mensaje (éxito o error), llevar al usuario a verlo
  useEffect(() => {
    if (mensaje) {
      mensajeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [mensaje])

  // 1. Verificar sesión y escuchar cambios de autenticación
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      setCargandoAuth(false)
      if (session?.user) cargarDatosPropietario(session.user.id)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (session?.user) {
        cargarDatosPropietario(session.user.id)
      } else {
        setInmuebleUsuario(null)
        setInmuebleId('')
        setCondoSeleccionado(null)
        setRecibos([])
        setCargandoInmueble(false)
        setEmail('')
        setPassword('')
        setErrorAuth('')
        setCamposAccesoListos(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  // 2. Cargar inmueble y condominio del propietario autenticado
  async function cargarDatosPropietario(userId: string) {
    setCargandoInmueble(true)
    try {
      const { data: inmueble } = await supabase
        .from('inmuebles')
        .select('*, condominios (*)')
        .eq('user_id', userId)
        .maybeSingle()

      if (inmueble) {
        setInmuebleUsuario(inmueble)
        setInmuebleId(inmueble.id)
        setCondoSeleccionado(inmueble.condominios)
        seleccionarInmueble(inmueble.id)
      } else {
        setInmuebleUsuario(null)
      }
    } finally {
      setCargandoInmueble(false)
    }
  }

  async function iniciarSesion(e: React.FormEvent) {
    e.preventDefault()
    setErrorAuth('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      setErrorAuth('Correo o contraseña incorrectos.')
    } else {
      setPassword('')
    }
  }

  async function cerrarSesion() {
    await supabase.auth.signOut()
    // Borrar las credenciales del formulario: no deben quedar a la vista
    // ni en memoria después de salir.
    setEmail('')
    setPassword('')
    setErrorAuth('')
    setCamposAccesoListos(false)
    setMensaje('')
    setReciboAPagar(null)
    setAvisoPagoPara(null)
    setReferencia('')
    setMontoAbonoUsd('')
    setMostrarConfirmacion(false)
    setErrorMonto('')
    setErrorReferencia('')
    setMetodo('')
    setErrorMetodo('')
  }

  // 3. Cargar recibos cuando se elige un apartamento
  async function seleccionarInmueble(id: string) {
    setInmuebleId(id)
    if (id) {
      const { data, error } = await supabase
        .from('recibos')
        .select('*')
        .eq('inmueble_id', id)
        .order('created_at', { ascending: false })
      console.log('Recibos encontrados:', data, 'Error:', error)
      if (data) setRecibos(data)
    }
  }

  // 4. Validar los datos y pedir confirmación antes de enviar
  function solicitarConfirmacion(e: React.FormEvent) {
    e.preventDefault()
    if (!reciboAPagar) return

    const restanteUsd = Math.max(0, Number(reciboAPagar.monto_usd) - Number(reciboAPagar.monto_abonado || 0))
    const abono = Number(montoAbonoUsd)

    setErrorMonto('')
    setErrorReferencia('')
    setErrorMetodo('')

    if (!Number.isFinite(abono) || abono <= 0) {
      setErrorMonto('El monto debe ser mayor a $0.')
      return
    }

    if (abono > restanteUsd + 0.01) {
      setErrorMonto(`El monto no puede superar el saldo pendiente: $${formatoMonto(restanteUsd)}.`)
      return
    }

    if (!metodo) {
      setErrorMetodo('Escoge el método de pago que usaste.')
      return
    }

    if (!referencia.trim()) {
      setErrorReferencia('Ingresa el número de referencia del pago.')
      return
    }

    setMensaje('')
    setMostrarConfirmacion(true)
  }

  // El propietario acepta el aviso de fecha límite y pasa al formulario
  function continuarPago() {
    const recibo = avisoPagoPara
    if (!recibo) return

    const restante = Math.max(0, Number(recibo.monto_usd) - Number(recibo.monto_abonado || 0))
    setReciboAPagar(recibo)
    setMontoAbonoUsd(restante.toFixed(2))
    setMetodo('')
    setMensaje('')
    setErrorMonto('')
    setErrorReferencia('')
    setErrorMetodo('')
    setAvisoPagoPara(null)
  }

  // 5. Guardar el reporte de pago confirmado
  async function reportarPago() {
    if (!reciboAPagar || !referencia || !metodo) return

    const abono = Number(montoAbonoUsd)
    const montoBs = (abono * condoSeleccionado.tasa_bcv).toFixed(2)
    const montoFinal = metodo === 'Zelle' ? Number(abono.toFixed(2)) : Number(montoBs)
    const moneda = metodo === 'Zelle' ? 'USD' : 'VES'

    setEnviando(true)
    const { error } = await supabase.from('pagos').insert({
      recibo_id: reciboAPagar.id,
      metodo,
      referencia,
      monto_pagado: montoFinal,
      moneda,
      estado: 'pendiente'
    })
    setEnviando(false)

    if (!error) {
      // El cambio del recibo a 'en_revision' lo hace un gatillo en la base
      // de datos (supabase/01_seguridad.sql), no el navegador.
      setMensaje('¡Pago reportado con éxito! La junta de condominio lo verificará pronto.')
      setReciboAPagar(null)
      setReferencia('')
      seleccionarInmueble(inmuebleId) // Recargar recibos
    } else {
      setMensaje('Hubo un error al reportar el pago.')
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-800 pb-12">
      {/* Banner superior */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-emerald-900 text-white">
        <div className="max-w-2xl mx-auto px-4 py-6 md:py-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img src="/icon.svg" alt="Los Ruiseñores" className="w-12 h-12 rounded-xl shadow-md ring-2 ring-white/20" />
            <div>
              <h1 className="text-xl md:text-2xl font-bold tracking-tight">
                Condominio Los Ruiseñores
              </h1>
              <p className="text-xs md:text-sm text-blue-100/80">Consulta y paga tu recibo en línea</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {user && (
              <button
                onClick={cerrarSesion}
                className="text-xs font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 px-3.5 py-2 rounded-xl transition backdrop-blur-sm"
              >
                Cerrar sesión
              </button>
            )}
            <a
              href="/admin"
              className="text-xs font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 px-3.5 py-2 rounded-xl transition backdrop-blur-sm"
            >
              Panel Admin
            </a>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 -mt-4">
        <div className="bg-white rounded-2xl shadow-md border border-slate-200 p-5 md:p-8">
          {cargandoAuth ? (
            <p className="text-center text-sm text-slate-500 py-8">Cargando sesión...</p>
          ) : !user ? (
            <form onSubmit={iniciarSesion} autoComplete="off" className="space-y-4 max-w-sm mx-auto py-4">
              <div className="text-center mb-4">
                <h2 className="text-lg font-bold text-slate-900">Acceso de Propietarios</h2>
                <p className="text-xs text-slate-500 mt-1">Ingresa con tu correo y contraseña</p>
              </div>
              {errorAuth && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-medium">
                  {errorAuth}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Correo electrónico</label>
                <input
                  type="email"
                  required
                  name="correo-vecino"
                  autoComplete="off"
                  readOnly={!camposAccesoListos}
                  onFocus={() => setCamposAccesoListos(true)}
                  placeholder="propietario@correo.com"
                  className="w-full p-3 border border-slate-300 rounded-xl text-sm"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Contraseña</label>
                <input
                  type="password"
                  required
                  name="clave-vecino"
                  autoComplete="new-password"
                  readOnly={!camposAccesoListos}
                  onFocus={() => setCamposAccesoListos(true)}
                  placeholder="••••••••"
                  className="w-full p-3 border border-slate-300 rounded-xl text-sm"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button
                type="submit"
                className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl text-sm font-semibold transition"
              >
                Iniciar Sesión
              </button>
            </form>
          ) : cargandoInmueble ? (
            <p className="text-center text-sm text-slate-500 py-8">Cargando tus recibos...</p>
          ) : !inmuebleUsuario ? (
            <div className="text-center py-8 space-y-2">
              <p className="text-sm font-semibold text-slate-700">Tu cuenta aún no está vinculada a un inmueble.</p>
              <p className="text-xs text-slate-500">Solicita al administrador que asocie tu usuario a tu apartamento.</p>
            </div>
          ) : (
            <>
              <div className="mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-slate-50 border border-slate-200 px-4 py-3 rounded-xl">
                <div>
                  <p className="text-xs text-slate-500">{condoSeleccionado?.nombre}</p>
                  <p className="text-sm font-bold text-slate-900">
                    {inmuebleUsuario.identificador} — {inmuebleUsuario.propietario_nombre}
                  </p>
                </div>
                {condoSeleccionado && (
                  <span className="text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1 rounded-full self-start sm:self-center">
                    Tasa BCV: Bs. {formatoMonto(Number(condoSeleccionado.tasa_bcv))}
                  </span>
                )}
              </div>

        {mensaje && (
          <div ref={mensajeRef} className="mb-6 p-4 bg-green-50 border border-green-200 text-green-700 rounded-xl text-sm font-medium">
            {mensaje}
          </div>
        )}

        {/* Resumen de Saldo del Propietario */}
        {inmuebleId && condoSeleccionado && (
          (() => {
            const totalPendienteUsd = recibos
              .filter(r => r.estado === 'pendiente')
              .reduce((acc, r) => acc + Math.max(0, Number(r.monto_usd || 0) - Number(r.monto_abonado || 0)), 0)
            const totalRevisionUsd = recibos
              .filter(r => r.estado === 'en_revision')
              .reduce((acc, r) => acc + Math.max(0, Number(r.monto_usd || 0) - Number(r.monto_abonado || 0)), 0)
            const mesesRevision = Array.from(new Set(
              recibos
                .filter(r => r.estado === 'en_revision')
                .map(r => r.mes_anio || r.concepto || 'Recibo')
            ))
            const totalPendienteBs = formatoMonto(totalPendienteUsd * Number(condoSeleccionado.tasa_bcv))

            return (
              <div className={`mb-6 p-4 rounded-xl border ${totalPendienteUsd > 0 ? 'bg-rose-50 border-rose-200' : 'bg-emerald-50 border-emerald-200'}`}>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Tu Saldo Pendiente
                    </p>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className={`text-2xl font-bold ${totalPendienteUsd > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        ${formatoMonto(totalPendienteUsd)}
                      </span>
                      <span className="text-sm font-semibold text-slate-600 whitespace-nowrap">
                        (Bs. {totalPendienteBs})
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                    <span className="text-xs font-medium bg-white/80 text-slate-700 border border-slate-200 px-3 py-1.5 rounded-full">
                      Calculado a: <strong>Bs. {formatoMonto(Number(condoSeleccionado.tasa_bcv))}</strong> ({new Date().toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' })})
                    </span>
                    {mesesRevision.length > 0 && (
                      <span className="text-xs font-semibold bg-amber-100 text-amber-800 px-3 py-1.5 rounded-lg text-left">
                        En revisión: {mesesRevision.join(', ')}
                        {totalRevisionUsd > 0 && ` — $${formatoMonto(totalRevisionUsd)}`}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          })()
        )}

        {/* Lista de Recibos */}
        {recibos.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold border-b pb-2">Tus Recibos</h2>
            {recibos.map(r => {
              const abonadoUsd = Number(r.monto_abonado || 0)
              const restanteUsd = Math.max(0, Number(r.monto_usd) - abonadoUsd)
              const montoBs = formatoMonto(restanteUsd * condoSeleccionado.tasa_bcv)
              const bordeEstado =
                r.estado === 'pagado'
                  ? 'border-l-4 border-l-emerald-500'
                  : r.estado === 'en_revision'
                    ? 'border-l-4 border-l-amber-500'
                    : 'border-l-4 border-l-rose-500'

              return (
                <div key={r.id} className={`p-4 border border-slate-200 ${bordeEstado} rounded-xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white shadow-xs`}>
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{r.mes_anio}</span>
                    <h3 className="font-semibold text-slate-800">{r.concepto}</h3>
                    <p className="text-sm text-slate-600 mt-1">
                      {abonadoUsd > 0 && r.estado !== 'pagado' ? (
                        <>
                          Total: <strong>${formatoMonto(Number(r.monto_usd))}</strong>
                          <span className="text-slate-400 mx-1.5">|</span>
                          Abonado: <strong className="text-emerald-700">${formatoMonto(abonadoUsd)}</strong>
                          <span className="text-slate-400 mx-1.5">|</span>
                          Resta: <strong className="text-rose-700">${formatoMonto(restanteUsd)}</strong>
                          <span className="text-slate-400 mx-1.5">|</span>
                          <strong className="text-blue-600">Bs. {montoBs}</strong>
                        </>
                      ) : (
                        <>
                          Monto: <strong className="text-slate-900">${r.monto_usd}</strong>
                          <span className="text-slate-400 mx-2">|</span>
                          <strong className="text-blue-600">Bs. {montoBs}</strong>
                        </>
                      )}
                    </p>
                    {r.estado === 'pendiente' && r.motivo_rechazo && (
                      <p className="mt-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                        <strong>Pago rechazado:</strong> {r.motivo_rechazo}
                      </p>
                    )}
                  </div>

                  <div className="shrink-0">
                    {r.estado === 'pendiente' && (
                      <button 
                        onClick={() => setAvisoPagoPara(r)}
                        className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition"
                      >
                        Reportar Pago
                      </button>
                    )}
                    {r.estado === 'en_revision' && (
                      <span className="bg-amber-100 text-amber-800 px-3 py-1 rounded-full text-xs font-semibold">
                        En revisión
                      </span>
                    )}
                    {r.estado === 'pagado' && (
                      <span className="bg-green-100 text-green-800 px-3 py-1 rounded-full text-xs font-semibold">
                        Pagado
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Modal / Formulario de Reporte de Pago */}
        {reciboAPagar && (
          <form ref={formPagoRef} onSubmit={solicitarConfirmacion} noValidate className="scroll-mt-6 mt-8 p-5 border-2 border-blue-100 bg-blue-50/50 rounded-xl space-y-4">
            <h3 className="font-bold text-blue-900">Reportar Pago: {reciboAPagar.mes_anio}</h3>
            {metodo ? (
              <div className="p-3 bg-white rounded-lg border border-blue-100 text-xs text-slate-600 space-y-1">
                <p>
                  <strong>{metodo === 'Zelle' ? 'Datos para enviar por Zelle:' : 'Datos para transferir:'}</strong>
                </p>
                {metodo === 'Pago Móvil' && <p>{condoSeleccionado.datos_pago}</p>}
                {/* TODO: reemplazar por los datos bancarios reales del condominio */}
                {metodo === 'Transferencia' && (
                  <div className="space-y-2.5 pt-1">
                    <DatoCopiable etiqueta="Banco" valor="Banco Nacional de Crédito (0191)" />
                    <DatoCopiable etiqueta="Tipo de cuenta" valor="Cuenta Corriente" />
                    <DatoCopiable etiqueta="Número de cuenta" valor="0191-0000-00-0000000000" mono />
                    <DatoCopiable etiqueta="RIF" valor="J-12345678-9" />
                  </div>
                )}
                {/* TODO: reemplazar por el correo real de Zelle del condominio */}
                {metodo === 'Zelle' && (
                  <div className="space-y-2.5 pt-1">
                    <DatoCopiable etiqueta="Correo Zelle" valor="condominio.losruisenores@gmail.com" />
                    <DatoCopiable etiqueta="Titular" valor="Junta de Condominio Los Ruiseñores" />
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 bg-white rounded-lg border border-dashed border-slate-300 text-xs text-slate-500">
                Escoge tu método de pago para ver los datos de la transferencia.
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">
                Monto a pagar en USD (puede ser parcial)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={Math.max(0, Number(reciboAPagar.monto_usd) - Number(reciboAPagar.monto_abonado || 0))}
                className={`w-full p-2.5 border rounded-lg bg-white text-sm ${errorMonto ? 'border-red-400' : ''}`}
                value={montoAbonoUsd}
                onChange={(e) => {
                  setMontoAbonoUsd(e.target.value)
                  if (errorMonto) setErrorMonto('')
                }}
              />
              {errorMonto && (
                <p className="mt-1 text-xs font-medium text-red-600">{errorMonto}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Método utilizado</label>
              <select 
                className={`w-full p-2.5 border rounded-lg bg-white text-sm ${errorMetodo ? 'border-red-400' : ''}`}
                value={metodo}
                onChange={(e) => {
                  setMetodo(e.target.value)
                  if (errorMetodo) setErrorMetodo('')
                }}
              >
                <option value="" disabled>— Escoge tu método de pago —</option>
                <option value="Pago Móvil">Pago Móvil (Bs. {formatoMonto((Number(montoAbonoUsd) || 0) * condoSeleccionado.tasa_bcv)})</option>
                <option value="Transferencia">Transferencia Nacional (Bs. {formatoMonto((Number(montoAbonoUsd) || 0) * condoSeleccionado.tasa_bcv)})</option>
                <option value="Zelle">Zelle (${formatoMonto(Number(montoAbonoUsd) || 0)})</option>
              </select>
              {errorMetodo && (
                <p className="mt-1 text-xs font-medium text-red-600">{errorMetodo}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Número de Referencia</label>
              <input 
                type="text" 
                placeholder="Ej: 123456"
                className={`w-full p-2.5 border rounded-lg bg-white text-sm ${errorReferencia ? 'border-red-400' : ''}`}
                value={referencia}
                onChange={(e) => {
                  setReferencia(e.target.value)
                  if (errorReferencia) setErrorReferencia('')
                }}
              />
              {errorReferencia && (
                <p className="mt-1 text-xs font-medium text-red-600">{errorReferencia}</p>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              <button type="submit" className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2.5 rounded-lg text-sm font-semibold">
                Enviar Comprobante
              </button>
              <button type="button" onClick={() => setReciboAPagar(null)} className="px-4 py-2.5 border rounded-lg text-sm text-slate-600 hover:bg-slate-100">
                Cancelar
              </button>
            </div>
          </form>
        )}

        {/* Aviso de fecha límite antes de reportar el pago */}
        {avisoPagoPara && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="shrink-0 w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-lg font-bold">
                  !
                </div>
                <div>
                  <h3 className="font-bold text-slate-800">Antes de reportar tu pago</h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Los pagos se reciben hasta el <strong>día {DIA_LIMITE_PAGO} de cada mes a las 11:59 p.m.</strong>
                  </p>
                </div>
              </div>

              <p className="text-sm text-slate-600">
                Reporta tu pago dentro de ese plazo. Si lo haces después de esa fecha, la
                administración revisará el caso antes de aplicarlo al mes en curso.
              </p>

              {new Date().getDate() > DIA_LIMITE_PAGO && (
                <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  Hoy ya pasó el día {DIA_LIMITE_PAGO} del mes en curso.
                </p>
              )}

                <button
                  type="button"
                  onClick={continuarPago}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2.5 rounded-lg text-sm font-semibold"
                >
                  Entendido, continuar
                </button>
            </div>
          </div>
        )}

        {/* Ventana de confirmación antes de enviar el comprobante */}
        {reciboAPagar && mostrarConfirmacion && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="shrink-0 w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-lg font-bold">
                  !
                </div>
                <div>
                  <h3 className="font-bold text-slate-800">¿Confirmar envío?</h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Verifica que los datos suministrados sean correctos. Una vez enviado, la junta de condominio revisará tu comprobante.
                  </p>
                </div>
              </div>

              <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 text-slate-600">
                <p><span className="font-semibold">Monto:</span> ${formatoMonto(Number(montoAbonoUsd) || 0)}</p>
                <p><span className="font-semibold">Método:</span> {metodo}</p>
                <p><span className="font-semibold">Referencia:</span> {referencia}</p>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={enviando}
                  onClick={() => {
                    setMostrarConfirmacion(false)
                    reportarPago()
                  }}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 rounded-lg text-sm font-semibold"
                >
                  {enviando ? 'Enviando…' : 'Sí, enviar'}
                </button>
                <button
                  type="button"
                  disabled={enviando}
                  onClick={() => setMostrarConfirmacion(false)}
                  className="px-4 py-2.5 border rounded-lg text-sm text-slate-600 hover:bg-slate-100"
                >
                  Revisar
                </button>
              </div>
            </div>
          </div>
        )}
            </>
          )}
        </div>
      </div>
      <footer className="max-w-2xl mx-auto px-4 pb-6 text-center text-xs text-slate-500">
        <Link href="/privacidad" className="hover:underline">Política de privacidad</Link>
        <span className="mx-2">·</span>
        <Link href="/admin" className="hover:underline">Administración</Link>
      </footer>
    </main>
  )
}