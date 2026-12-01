'use client'

import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Home() {
  const [user, setUser] = useState<any>(null)
  const [cargandoAuth, setCargandoAuth] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorAuth, setErrorAuth] = useState('')

  const [condoSeleccionado, setCondoSeleccionado] = useState<any>(null)
  const [inmuebleUsuario, setInmuebleUsuario] = useState<any>(null)
  const [inmuebleId, setInmuebleId] = useState('')
  const [recibos, setRecibos] = useState<any[]>([])
  
  // Estados para el formulario de pago
  const [reciboAPagar, setReciboAPagar] = useState<any>(null)
  const [metodo, setMetodo] = useState('Pago Móvil')
  const [referencia, setReferencia] = useState('')
  const [montoAbonoUsd, setMontoAbonoUsd] = useState('')
  const [mensaje, setMensaje] = useState('')

  const formatoMonto = (valor: number) =>
    new Intl.NumberFormat('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(valor)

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
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  // 2. Cargar inmueble y condominio del propietario autenticado
  async function cargarDatosPropietario(userId: string) {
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
    }
  }

  async function iniciarSesion(e: React.FormEvent) {
    e.preventDefault()
    setErrorAuth('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      setErrorAuth('Correo o contraseña incorrectos.')
    }
  }

  async function cerrarSesion() {
    await supabase.auth.signOut()
    setMensaje('')
    setReciboAPagar(null)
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

  // 4. Enviar reporte de pago
  async function reportarPago(e: React.FormEvent) {
    e.preventDefault()
    if (!reciboAPagar || !referencia) return

    const restanteUsd = Math.max(0, Number(reciboAPagar.monto_usd) - Number(reciboAPagar.monto_abonado || 0))
    const abono = Number(montoAbonoUsd)
    if (!Number.isFinite(abono) || abono <= 0 || abono > restanteUsd + 0.01) {
      setMensaje(`El monto a pagar debe ser mayor a $0 y menor o igual a $${formatoMonto(restanteUsd)}.`)
      return
    }

    const montoBs = (abono * condoSeleccionado.tasa_bcv).toFixed(2)
    const montoFinal = metodo === 'Zelle' ? Number(abono.toFixed(2)) : Number(montoBs)
    const moneda = metodo === 'Zelle' ? 'USD' : 'VES'

    const { error } = await supabase.from('pagos').insert({
      recibo_id: reciboAPagar.id,
      metodo,
      referencia,
      monto_pagado: montoFinal,
      moneda
    })

    if (!error) {
      // Actualizar estado del recibo a 'en_revision' y limpiar motivo de rechazo previo
      await supabase
        .from('recibos')
        .update({ estado: 'en_revision', motivo_rechazo: null })
        .eq('id', reciboAPagar.id)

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
            <form onSubmit={iniciarSesion} className="space-y-4 max-w-sm mx-auto py-4">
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
          <div className="mb-6 p-4 bg-green-50 border border-green-200 text-green-700 rounded-xl text-sm font-medium">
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
            const totalPendienteBs = formatoMonto(totalPendienteUsd * Number(condoSeleccionado.tasa_bcv))

            return (
              <div className={`mb-6 p-4 rounded-xl border ${totalPendienteUsd > 0 ? 'bg-rose-50 border-rose-200' : 'bg-emerald-50 border-emerald-200'}`}>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Tu Saldo Pendiente
                    </p>
                    <p className={`text-2xl font-bold ${totalPendienteUsd > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      ${formatoMonto(totalPendienteUsd)}
                      <span className="text-sm font-semibold text-slate-600 ml-2">
                        (Bs. {totalPendienteBs})
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                    <span className="text-xs font-medium bg-white/80 text-slate-700 border border-slate-200 px-3 py-1.5 rounded-full">
                      Calculado a: <strong>Bs. {formatoMonto(Number(condoSeleccionado.tasa_bcv))}</strong> ({new Date().toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' })})
                    </span>
                    {totalRevisionUsd > 0 && (
                      <span className="text-xs font-semibold bg-amber-100 text-amber-800 px-3 py-1.5 rounded-full">
                        En revisión: ${formatoMonto(totalRevisionUsd)}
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
                        onClick={() => {
                          setReciboAPagar(r)
                          setMontoAbonoUsd(restanteUsd.toFixed(2))
                          setMensaje('')
                        }}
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
          <form onSubmit={reportarPago} className="mt-8 p-5 border-2 border-blue-100 bg-blue-50/50 rounded-xl space-y-4">
            <h3 className="font-bold text-blue-900">Reportar Pago: {reciboAPagar.mes_anio}</h3>
            <div className="p-3 bg-white rounded-lg border border-blue-100 text-xs text-slate-600">
              <strong>Datos para transferir:</strong><br/>
              {condoSeleccionado.datos_pago}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                Monto a pagar en USD (puede ser parcial)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={Math.max(0, Number(reciboAPagar.monto_usd) - Number(reciboAPagar.monto_abonado || 0))}
                required
                className="w-full p-2.5 border rounded-lg bg-white text-sm"
                value={montoAbonoUsd}
                onChange={(e) => setMontoAbonoUsd(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Método utilizado</label>
              <select 
                className="w-full p-2.5 border rounded-lg bg-white text-sm"
                value={metodo}
                onChange={(e) => setMetodo(e.target.value)}
              >
                <option value="Pago Móvil">Pago Móvil (Bs. {formatoMonto((Number(montoAbonoUsd) || 0) * condoSeleccionado.tasa_bcv)})</option>
                <option value="Transferencia">Transferencia Nacional (Bs. {formatoMonto((Number(montoAbonoUsd) || 0) * condoSeleccionado.tasa_bcv)})</option>
                <option value="Zelle">Zelle (${formatoMonto(Number(montoAbonoUsd) || 0)})</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Número de Referencia</label>
              <input 
                type="text" 
                required
                placeholder="Ej: 123456"
                className="w-full p-2.5 border rounded-lg bg-white text-sm"
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
              />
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
            </>
          )}
        </div>
      </div>
    </main>
  )
}