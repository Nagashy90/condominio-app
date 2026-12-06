'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { supabase } from '../lib/supabase'
import { formatearMonto } from '../lib/formato'

// Día límite para reportar el pago de cada mes
const DIA_LIMITE_PAGO = 16

// Datos bancarios del condominio (tomados de los recibos oficiales).
// Si "numeroCuenta" quedara vacío, el portal muestra un aviso en vez
// de datos falsos, para que nadie transfiera a una cuenta equivocada.
const DATOS_TRANSFERENCIA = {
  banco: 'Banco Nacional de Crédito (BNC) — 0191',
  tipoCuenta: 'Cuenta Corriente',
  numeroCuenta: '0191-0171-11-2100013785',
  rif: 'J-31393340-6',
  titular: 'CONJ. RESD. SECTOR LOS RUISEÑORES',
}

// Los archivos de Word no se pueden ver dentro del navegador: se descargan.
function esArchivoWord(nombre?: string | null, tipo?: string | null) {
  return (
    /\.docx?$/i.test(String(nombre || '')) ||
    /word|msword|officedocument/i.test(String(tipo || ''))
  )
}

// Copia texto al portapapeles con respaldo para navegadores antiguos
async function copiarAlPortapapeles(texto: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(texto)
    return
  }

  const ta = document.createElement('textarea')
  ta.value = texto
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  document.execCommand('copy')
  document.body.removeChild(ta)
}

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
      await copiarAlPortapapeles(valor)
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
  const [inmueblesUsuario, setInmueblesUsuario] = useState<any[]>([])
  const [inmuebleUsuario, setInmuebleUsuario] = useState<any>(null)
  const [inmuebleId, setInmuebleId] = useState('')
  const [recibos, setRecibos] = useState<any[]>([])
  const [pagos, setPagos] = useState<any[]>([])
  const [cargandoPagos, setCargandoPagos] = useState(false)
  const [tabActiva, setTabActiva] = useState<'pendientes' | 'historial'>('pendientes')
  const [pagoComprobante, setPagoComprobante] = useState<any>(null)

  // Estados para el formulario de pago
  const [reciboAPagar, setReciboAPagar] = useState<any>(null)
  const [avisoPagoPara, setAvisoPagoPara] = useState<any>(null)
  // El condominio solo acepta transferencia bancaria por ahora.
  const metodo: string = 'Transferencia'
  const [referencia, setReferencia] = useState('')
  const [montoAbonoUsd, setMontoAbonoUsd] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false)
  const [pagoTotal, setPagoTotal] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorMonto, setErrorMonto] = useState('')
  const [errorReferencia, setErrorReferencia] = useState('')
  const [montoBsCopiado, setMontoBsCopiado] = useState(false)

  // Cambio de contraseña
  const [mostrarCambioClave, setMostrarCambioClave] = useState(false)
  const [nuevaClave, setNuevaClave] = useState('')
  const [repetirClave, setRepetirClave] = useState('')
  const [errorClave, setErrorClave] = useState('')
  const [guardandoClave, setGuardandoClave] = useState(false)
  const [claveActualizada, setClaveActualizada] = useState(false)

  const formPagoRef = useRef<HTMLFormElement>(null)
  const mensajeRef = useRef<HTMLDivElement>(null)
  // Evita que un evento de sesión (por ejemplo al volver a la pestaña)
  // recargue los datos y cierre el formulario de pago a medias.
  const datosPropietarioCargados = useRef(false)

  // Fecha y hora en que se actualizó la tasa BCV que se está usando
  const formatoFechaHora = (valor?: string | null) => {
    if (!valor) return null
    const fecha = new Date(valor)
    if (Number.isNaN(fecha.getTime())) return null
    return fecha.toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' })
  }

  // Fecha oficial del BCV (solo día, sin hora)
  const formatoFecha = (valor?: string | null) => {
    if (!valor) return null
    const fecha = new Date(valor)
    if (Number.isNaN(fecha.getTime())) return null
    return fecha.toLocaleDateString('es-VE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
  }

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

    const { data: { subscription } } = supabase.auth.onAuthStateChange((evento, session) => {
      setUser(session?.user ?? null)
      if (session?.user) {
        // No recargar los recibos en cada evento de sesión: al volver a
        // la pestaña Supabase puede emitir SIGNED_IN y eso cerraba el
        // formulario de pago que el propietario estaba llenando.
        if (
          !datosPropietarioCargados.current &&
          (evento === 'SIGNED_IN' || evento === 'INITIAL_SESSION')
        ) {
          cargarDatosPropietario(session.user.id)
        }
      } else {
        datosPropietarioCargados.current = false
        setInmueblesUsuario([])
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

  // 2. Cargar los inmuebles y el condominio del propietario autenticado
  async function cargarDatosPropietario(userId: string) {
    setCargandoInmueble(true)
    try {
      // Fuente principal: tabla de vínculos (varias cuentas por inmueble y
      // varios inmuebles por cuenta).
      const { data, error } = await supabase
        .from('inmuebles_propietarios')
        .select('inmuebles(*, condominios(*))')
        .eq('user_id', userId)

      let lista: any[] = []

      if (!error) {
        // La consulta devuelve filas de vínculo; se extrae el inmueble de cada una.
        lista = (data || []).map((fila: any) => fila.inmuebles).filter(Boolean)
      } else {
        // Compatibilidad mientras no se ejecute la migración 04.
        const { data: antiguos } = await supabase
          .from('inmuebles')
          .select('*, condominios (*)')
          .eq('user_id', userId)
        lista = antiguos || []
      }

      lista.sort((a: any, b: any) =>
        String(a.identificador).localeCompare(String(b.identificador), 'es', { numeric: true })
      )
      setInmueblesUsuario(lista)
      datosPropietarioCargados.current = true

      if (lista.length > 0) {
        elegirInmueble(lista[0])
      } else {
        setInmuebleUsuario(null)
        setInmuebleId('')
        setCondoSeleccionado(null)
        setRecibos([])
      }
    } finally {
      setCargandoInmueble(false)
    }
  }

  // Cambia el apartamento activo (una cuenta puede tener varios)
  function elegirInmueble(inmueble: any) {
    setInmuebleUsuario(inmueble)
    setInmuebleId(inmueble.id)
    setCondoSeleccionado(inmueble.condominios)
    // Al cambiar de apartamento, cerrar cualquier pago a medias
    setReciboAPagar(null)
    setAvisoPagoPara(null)
    setMostrarConfirmacion(false)
    setPagoTotal(false)
    setReferencia('')
    setMontoAbonoUsd('')
    setMensaje('')
    setErrorMonto('')
    setErrorReferencia('')
    setTabActiva('pendientes')
    setPagos([])
    setPagoComprobante(null)
    seleccionarInmueble(inmueble.id)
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
    setMostrarCambioClave(false)
    setNuevaClave('')
    setRepetirClave('')
    setErrorClave('')
    setClaveActualizada(false)
    datosPropietarioCargados.current = false
    setInmueblesUsuario([])
    setInmuebleUsuario(null)
    setInmuebleId('')
    setCondoSeleccionado(null)
    setRecibos([])
    setPagos([])
    setTabActiva('pendientes')
    setPagoComprobante(null)
  }

  // Abre el formulario de cambio de contraseña
  function abrirCambioClave() {
    setNuevaClave('')
    setRepetirClave('')
    setErrorClave('')
    setClaveActualizada(false)
    setMostrarCambioClave(true)
  }

  function cerrarCambioClave() {
    setMostrarCambioClave(false)
    setNuevaClave('')
    setRepetirClave('')
    setErrorClave('')
    setClaveActualizada(false)
  }

  // Cambia la contraseña del usuario con la sesión actual
  async function cambiarClave(e: React.FormEvent) {
    e.preventDefault()
    setErrorClave('')

    if (nuevaClave.length < 6) {
      setErrorClave('La contraseña debe tener al menos 6 caracteres.')
      return
    }

    if (nuevaClave !== repetirClave) {
      setErrorClave('Las dos contraseñas no coinciden.')
      return
    }

    setGuardandoClave(true)
    const { error } = await supabase.auth.updateUser({ password: nuevaClave })
    setGuardandoClave(false)

    if (error) {
      if (/different/i.test(error.message)) {
        setErrorClave('La nueva contraseña debe ser distinta a la actual.')
      } else if (/reauth|recent/i.test(error.message)) {
        setErrorClave('Por seguridad, cierra sesión y vuelve a entrar antes de cambiar la contraseña.')
      } else {
        setErrorClave('No se pudo cambiar la contraseña. Intenta de nuevo.')
      }
      return
    }

    // La confirmación se muestra dentro de la misma ventana.
    setClaveActualizada(true)
    setNuevaClave('')
    setRepetirClave('')
  }

  // 3. Cargar recibos cuando se elige un apartamento
  async function seleccionarInmueble(id: string) {
    setInmuebleId(id)
    if (id) {
      // Poner al día los intereses de mora antes de mostrarlos.
      await supabase.rpc('calcular_intereses')

      const { data, error } = await supabase
        .from('recibos')
        .select('*')
        .eq('inmueble_id', id)
        .order('created_at', { ascending: false })
      console.log('Recibos encontrados:', data, 'Error:', error)
      const lista = data || []
      if (data) setRecibos(lista)
      cargarPagos(lista.map((r: any) => r.id))
    }
  }

  // Carga el historial de pagos de los recibos del apartamento activo.
  // Se consulta por recibo_id para evitar la relación ambigua
  // recibos ↔ pagos (pago_reserva_id).
  async function cargarPagos(reciboIds: string[]) {
    if (reciboIds.length === 0) {
      setPagos([])
      return
    }

    setCargandoPagos(true)
    const { data, error } = await supabase
      .from('pagos')
      .select('*')
      .in('recibo_id', reciboIds)
      .order('created_at', { ascending: false })

    setPagos(error ? [] : data || [])
    setCargandoPagos(false)
  }

  // 4. Validar los datos y pedir confirmación antes de enviar
  function solicitarConfirmacion(e: React.FormEvent) {
    e.preventDefault()
    if (!reciboAPagar) return

    const abono = Number(montoAbonoUsd)

    setErrorMonto('')
    setErrorReferencia('')

    if (!Number.isFinite(abono) || abono <= 0) {
      setErrorMonto('El monto debe ser mayor a $0.')
      return
    }

    if (!referencia.trim()) {
      setErrorReferencia('Ingresa el número de referencia del pago.')
      return
    }

    setMensaje('')
    setMostrarConfirmacion(true)
  }

  // Abre el pago de TODAS las deudas del apartamento
  function iniciarPagoTotal() {
    const pendientes = recibos.filter((r) => r.estado === 'pendiente')
    if (pendientes.length === 0) return

    const ordenados = pendientes.slice().sort((a, b) => {
      const fa = a.fecha_vencimiento || '9999-12-31'
      const fb = b.fecha_vencimiento || '9999-12-31'
      if (fa !== fb) return fa < fb ? -1 : 1
      return String(a.created_at || '').localeCompare(String(b.created_at || ''))
    })

    const total = pendientes.reduce(
      (acc, r) =>
        acc +
        Math.max(
          0,
          Number(r.monto_usd || 0) +
            Number(r.interes_moratorio || 0) -
            Number(r.monto_abonado || 0)
        ),
      0
    )

    setReciboAPagar(ordenados[0])
    setMontoAbonoUsd(total.toFixed(2))
    setPagoTotal(true)
    setMensaje('')
    setErrorMonto('')
    setErrorReferencia('')
  }

  // El propietario acepta el aviso de fecha límite y pasa al formulario
  function continuarPago() {
    const recibo = avisoPagoPara
    if (!recibo) return

    const restante = Math.max(
      0,
      Number(recibo.monto_usd) +
        Number(recibo.interes_moratorio || 0) -
        Number(recibo.monto_abonado || 0)
    )
    setReciboAPagar(recibo)
    setPagoTotal(false)
    setMontoAbonoUsd(restante.toFixed(2))
    setMensaje('')
    setErrorMonto('')
    setErrorReferencia('')
    setAvisoPagoPara(null)
  }

  // 5. Guardar el reporte de pago confirmado
  async function reportarPago() {
    if (!reciboAPagar || !referencia) return

    const abono = Number(montoAbonoUsd)
    const tasaUsada = Number(condoSeleccionado.tasa_bcv)
    const montoFinal = Number((abono * tasaUsada).toFixed(2))

    // Datos base del pago (compatibles con la tabla anterior).
    const pagoBase = {
      recibo_id: reciboAPagar.id,
      metodo,
      referencia,
      monto_pagado: montoFinal,
      moneda: 'VES',
      estado: 'pendiente',
    }

    setEnviando(true)

    // Se guarda también la tasa usada y el monto en dólares, para que la
    // aprobación no dependa de la tasa del día en que el admin revise.
    let { data: nuevoPago, error } = await supabase
      .from('pagos')
      .insert({
        ...pagoBase,
        monto_usd: Number(abono.toFixed(2)),
        tasa_bcv: Number(tasaUsada.toFixed(4)),
      })
      .select('id')
      .single()

    // Si la migración 05 todavía no se ejecutó, reportar sin esos campos.
    if (error && /column .* does not exist/i.test(error.message)) {
      const reintento = await supabase
        .from('pagos')
        .insert(pagoBase)
        .select('id')
        .single()
      nuevoPago = reintento.data
      error = reintento.error
    }

    setEnviando(false)

    if (!error) {
      // El cambio del recibo a 'en_revision' lo hace un gatillo en la base
      // de datos (supabase/01_seguridad.sql), no el navegador.
      const eraPagoTotal = pagoTotal
      if (eraPagoTotal && nuevoPago?.id) {
        // Marcar también en revisión las demás deudas que este monto cubre.
        await supabase.rpc('marcar_pago_en_revision', {
          p_pago_id: nuevoPago.id,
        })
      }

      setMensaje(
        eraPagoTotal
          ? '¡Pago reportado con éxito! Se aplicará a todas tus deudas. Si pagaste de más, el excedente quedará como saldo a favor al aprobarse.'
          : '¡Pago reportado con éxito! La junta de condominio lo verificará pronto.'
      )
      setReciboAPagar(null)
      setPagoTotal(false)
      setReferencia('')
      seleccionarInmueble(inmuebleId) // Recargar recibos
    } else {
      setMensaje('Hubo un error al reportar el pago.')
    }
  }

  // Monto en bolívares que el propietario debe transferir.
  const montoBsPago =
    (Number(montoAbonoUsd) || 0) * Number(condoSeleccionado?.tasa_bcv || 0)
  const montoBsPagoTexto = formatearMonto(montoBsPago)
  // Para copiar se usa sin separador de miles (9343,00) y así se puede
  // pegar directamente en el banco.
  const montoBsPagoParaCopiar = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(montoBsPago)

  async function copiarMontoBs() {
    try {
      await copiarAlPortapapeles(montoBsPagoParaCopiar)
      setMontoBsCopiado(true)
      setTimeout(() => setMontoBsCopiado(false), 1800)
    } catch {
      // Si el navegador bloquea el portapapeles, el propietario puede
      // seleccionar el monto a mano.
    }
  }

  // Abre el recibo de condominio detallado con un enlace temporal
  async function abrirReciboDetalle(path: string) {
    const ventana = window.open('', '_blank')
    const { data, error } = await supabase.storage
      .from('recibos-detalle')
      .createSignedUrl(path, 3600)

    if (error || !data?.signedUrl) {
      ventana?.close()
      setMensaje('No se pudo abrir el recibo detallado. Intenta de nuevo en un momento.')
      return
    }

    if (ventana) {
      ventana.location.href = data.signedUrl
    } else {
      window.location.href = data.signedUrl
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-800 pb-10">
      {/* Banner superior */}
      <header className="relative w-full overflow-hidden bg-slate-900 text-white">
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: "url('/ruisenor.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-900/55 to-emerald-950/30" />

        <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 pt-8 pb-20 sm:pt-10 sm:pb-24 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight drop-shadow-sm">
              Condominio Los Ruiseñores
            </h1>
            <p className="text-sm text-slate-200/95 font-medium drop-shadow-sm">
              Consulta y paga tu recibo en línea
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {user && (
              <>
                <button
                  type="button"
                  onClick={abrirCambioClave}
                  className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 text-white text-xs font-semibold transition"
                >
                  Cambiar contraseña
                </button>
                <button
                  onClick={cerrarSesion}
                  className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 text-white text-xs font-semibold transition"
                >
                  Cerrar sesión
                </button>
              </>
            )}
            <a
              href="/admin"
              className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 text-white text-xs font-semibold transition"
            >
              Panel Admin
            </a>
          </div>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 -mt-12 relative z-20 pb-8">
        <div className="bg-white rounded-2xl shadow-lg border border-slate-200/80 p-5 sm:p-7 space-y-5">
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
              {/* Datos del apartamento y tasa BCV */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/90 border border-slate-200/80 rounded-xl p-4">
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                    {condoSeleccionado?.nombre}
                  </div>
                  {inmueblesUsuario.length > 1 ? (
                    <div className="pt-0.5">
                      <label htmlFor="selector-inmueble" className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1">
                        Tus apartamentos
                      </label>
                      <select
                        id="selector-inmueble"
                        value={inmuebleUsuario?.id || ''}
                        onChange={(e) => {
                          const elegido = inmueblesUsuario.find((i) => i.id === e.target.value)
                          if (elegido) elegirInmueble(elegido)
                        }}
                        className="w-full sm:w-auto max-w-full p-2 border border-slate-300 rounded-lg bg-white text-sm font-bold text-slate-900"
                      >
                        {inmueblesUsuario.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.identificador} — {i.propietario_nombre}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="text-sm sm:text-base font-bold text-slate-900 break-words">
                      {inmuebleUsuario.identificador} — {inmuebleUsuario.propietario_nombre}
                    </div>
                  )}
                </div>

                {condoSeleccionado && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 sm:text-right shrink-0">
                    <div className="text-sm font-bold text-emerald-800 tabular-nums">
                      Tasa BCV: Bs. {formatearMonto(Number(condoSeleccionado.tasa_bcv))}
                    </div>
                    <div className="text-xs text-emerald-700 mt-0.5">
                      {formatoFecha(condoSeleccionado.tasa_fecha_bcv)
                        ? `Tasa oficial del ${formatoFecha(condoSeleccionado.tasa_fecha_bcv)}`
                        : formatoFechaHora(condoSeleccionado.tasa_actualizada_en)
                          ? `Actualizada: ${formatoFechaHora(condoSeleccionado.tasa_actualizada_en)}`
                          : 'Fecha de actualización no registrada'}
                    </div>
                  </div>
                )}
              </div>

              {/* Pestañas: deudas por pagar e historial */}
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                <button
                  type="button"
                  onClick={() => setTabActiva('pendientes')}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
                    tabActiva === 'pendientes'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span>Por Pagar</span>
                  <span className={`px-2 py-0.5 text-xs rounded-full tabular-nums ${tabActiva === 'pendientes' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
                    {recibos.filter((r) => r.estado === 'pendiente').length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTabActiva('historial')}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
                    tabActiva === 'historial'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span>Historial de Pagos</span>
                  <span className={`px-2 py-0.5 text-xs rounded-full tabular-nums ${tabActiva === 'historial' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
                    {pagos.length}
                  </span>
                </button>
              </div>

        {mensaje && (
          <div ref={mensajeRef} className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-sm font-medium">
            {mensaje}
          </div>
        )}

        {tabActiva === 'pendientes' && (
          <>
            {/* Resumen de Saldo del Propietario */}
            {inmuebleId && condoSeleccionado && (
              (() => {
                const totalPendienteUsd = recibos
                  .filter(r => r.estado === 'pendiente')
                  .reduce((acc, r) => acc + Math.max(0, Number(r.monto_usd || 0) + Number(r.interes_moratorio || 0) - Number(r.monto_abonado || 0)), 0)
                const totalRevisionUsd = recibos
                  .filter(r => r.estado === 'en_revision')
                  .reduce((acc, r) => acc + Math.max(0, Number(r.monto_usd || 0) + Number(r.interes_moratorio || 0) - Number(r.monto_abonado || 0)), 0)
                const mesesRevision = Array.from(new Set(
                  recibos
                    .filter(r => r.estado === 'en_revision')
                    .map(r => r.mes_anio || r.concepto || 'Recibo')
                ))
                const totalPendienteBs = formatearMonto(totalPendienteUsd * Number(condoSeleccionado.tasa_bcv))
                const saldoFavor = Number(inmuebleUsuario?.saldo_favor || 0)

                return (
                  <div className={`rounded-xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${totalPendienteUsd > 0 ? 'bg-rose-50/90 border-rose-200/90' : 'bg-emerald-50/90 border-emerald-200'}`}>
                    <div className="space-y-1">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                        {totalPendienteUsd > 0
                          ? 'Tu saldo pendiente'
                          : mesesRevision.length > 0
                            ? 'Estado de cuenta'
                            : '¡Estás al día!'}
                      </p>
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className={`text-3xl font-extrabold tabular-nums ${totalPendienteUsd > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                          ${formatearMonto(totalPendienteUsd)}
                        </span>
                        <span className="text-sm font-semibold text-slate-700 tabular-nums">
                          {totalPendienteUsd > 0
                            ? `(Bs. ${totalPendienteBs})`
                            : mesesRevision.length > 0
                              ? 'Pagos en validación administrativa'
                              : 'Sin deuda pendiente'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 flex items-center gap-1.5 pt-0.5">
                        <span aria-hidden="true" className="w-1 h-3.5 bg-blue-600 rounded-full inline-block" />
                        Monto en bolívares calculado a la tasa oficial BCV del día
                      </p>
                      {saldoFavor > 0 && (
                        <p className="text-xs font-semibold text-emerald-700">
                          Saldo a favor: ${formatearMonto(saldoFavor)}
                        </p>
                      )}
                      {totalPendienteUsd > 0 && mesesRevision.length > 0 && (
                        <span className="inline-block text-xs font-semibold bg-amber-100 text-amber-800 px-3 py-1.5 rounded-lg">
                          En revisión: {mesesRevision.join(', ')}
                          {totalRevisionUsd > 0 && ` — $${formatearMonto(totalRevisionUsd)}`}
                        </span>
                      )}
                    </div>
                    {totalPendienteUsd > 0 && (
                      <button
                        type="button"
                        onClick={iniciarPagoTotal}
                        className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm px-5 py-3 rounded-xl shadow-sm transition shrink-0 tabular-nums"
                      >
                        Pagar todas mis deudas (${formatearMonto(totalPendienteUsd)})
                      </button>
                    )}
                  </div>
                )
              })()
            )}

            {/* Lista de Recibos */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <h2 className="text-base font-bold text-slate-900">Tus Recibos</h2>
                <span className="text-xs text-slate-500">Reporta el pago de cada recibo</span>
              </div>

              {recibos.length === 0 ? (
                <p className="text-sm text-slate-500 py-2">No tienes recibos registrados.</p>
              ) : (
                <div className="space-y-3">
                  {recibos.map(r => {
                    const abonadoUsd = Number(r.monto_abonado || 0)
                    const interesUsd = Number(r.interes_moratorio || 0)
                    const totalUsd = Number(r.monto_usd) + interesUsd
                    const restanteUsd = Math.max(0, totalUsd - abonadoUsd)
                    const esPagado = r.estado === 'pagado'
                    const esRevision = r.estado === 'en_revision'
                    const montoVisible = esPagado || esRevision ? totalUsd : restanteUsd
                    const montoBs = formatearMonto(montoVisible * Number(condoSeleccionado.tasa_bcv))
                    const bordeEstado =
                      esPagado
                        ? 'border-l-emerald-500'
                        : esRevision
                          ? 'border-l-amber-500'
                          : 'border-l-rose-500'
                    const estadoBadge = esPagado
                      ? { texto: 'Pagado', clase: 'bg-emerald-50 text-emerald-700 border border-emerald-200' }
                      : esRevision
                        ? { texto: 'En revisión', clase: 'bg-amber-50 text-amber-700 border border-amber-200' }
                        : { texto: 'Pendiente', clase: 'bg-rose-50 text-rose-700 border border-rose-200' }

                    return (
                      <div key={r.id} className={`bg-white border border-slate-200 border-l-4 ${bordeEstado} rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm`}>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{r.mes_anio}</span>
                            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${estadoBadge.clase}`}>
                              {estadoBadge.texto}
                            </span>
                          </div>
                          <div className="text-base font-bold text-slate-900">{r.concepto}</div>
                          <div className="text-sm text-slate-600 tabular-nums">
                            Monto: <strong className="text-slate-900">${formatearMonto(montoVisible)}</strong>
                            <span className="text-slate-300 mx-1">|</span>
                            <span className="font-semibold text-blue-700">Bs. {montoBs}</span>
                          </div>
                          {interesUsd > 0 && (
                            <div className="text-xs text-slate-500 tabular-nums">
                              Capital: <strong>${formatearMonto(Number(r.monto_usd))}</strong>
                              <span className="text-slate-300 mx-1">+</span>
                              Mora: <strong className="text-rose-700">${formatearMonto(interesUsd)}</strong>
                              <span className="text-slate-300 mx-1">=</span>
                              Total: <strong>${formatearMonto(totalUsd)}</strong>
                            </div>
                          )}
                          {abonadoUsd > 0 && !esPagado && (
                            <div className="text-xs text-slate-500 tabular-nums">
                              Abonado: <strong className="text-emerald-700">${formatearMonto(abonadoUsd)}</strong>
                              <span className="text-slate-300 mx-1">·</span>
                              Resta: <strong className="text-rose-700">${formatearMonto(restanteUsd)}</strong>
                            </div>
                          )}
                          {interesUsd > 0 && (
                            <p className="text-xs font-medium text-rose-700">
                              Intereses de mora (1% mensual) por atraso desde el{' '}
                              {formatoFecha(r.fecha_vencimiento) || 'día 16 del mes'}.
                            </p>
                          )}
                          {r.estado === 'pendiente' && r.motivo_rechazo && (
                            <p className="mt-1 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                              <strong>Pago rechazado:</strong> {r.motivo_rechazo}
                            </p>
                          )}
                        </div>

                        <div className="shrink-0 flex flex-col items-stretch sm:items-end gap-2">
                          {r.detalle_path && (
                            <button
                              type="button"
                              onClick={() => abrirReciboDetalle(r.detalle_path)}
                              className="border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition"
                            >
                              {esArchivoWord(r.detalle_nombre, r.detalle_tipo)
                                ? 'Descargar recibo detallado'
                                : 'Ver recibo detallado'}
                            </button>
                          )}
                          {r.estado === 'pendiente' && (
                            <button
                              onClick={() => setAvisoPagoPara(r)}
                              className="bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-700 px-4 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap transition"
                            >
                              Reportar Pago
                            </button>
                          )}
                          {esRevision && (
                            <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-3.5 py-2 rounded-xl text-center">
                              Validando pago
                            </span>
                          )}
                          {esPagado && (
                            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3.5 py-2 rounded-xl text-center">
                              Pagado
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* Historial de pagos */}
        {tabActiva === 'historial' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="text-base font-bold text-slate-900">Pagos Reportados y Aprobados</h2>
              <span className="text-xs text-slate-500">Ver comprobante</span>
            </div>

            {cargandoPagos ? (
              <p className="text-sm text-slate-500 py-2">Cargando historial...</p>
            ) : pagos.length === 0 ? (
              <p className="text-sm text-slate-500 py-2">Aún no tienes pagos reportados.</p>
            ) : (
              <div className="space-y-3">
                {pagos.map((p) => {
                  const recibo = recibos.find((r) => r.id === p.recibo_id)
                  const usd = Number(p.monto_usd) > 0
                    ? Number(p.monto_usd)
                    : Number(p.tasa_bcv) > 0
                      ? Number(p.monto_pagado) / Number(p.tasa_bcv)
                      : 0
                  const bs = p.moneda === 'VES'
                    ? Number(p.monto_pagado)
                    : usd * Number(p.tasa_bcv || condoSeleccionado?.tasa_bcv || 0)
                  const esAprobado = p.estado === 'aprobado'
                  const esRechazado = p.estado === 'rechazado'
                  const estadoTexto = esAprobado ? 'Aprobado' : esRechazado ? 'Rechazado' : 'En revisión'
                  const estadoClase = esAprobado
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : esRechazado
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'

                  return (
                    <div key={p.id} className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-500">{formatoFecha(p.created_at)}</span>
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${estadoClase}`}>
                            {estadoTexto}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-slate-900 break-words">
                          {recibo?.concepto || 'Pago reportado'}
                          {recibo?.mes_anio ? ` — ${recibo.mes_anio}` : ''}
                        </div>
                        <div className="text-xs text-slate-500">
                          {p.metodo || 'Transferencia'}
                          {p.referencia ? ` · Ref. ${p.referencia}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-3">
                        <div className="text-right tabular-nums">
                          <div className="text-sm font-bold text-slate-900">${formatearMonto(usd)}</div>
                          <div className="text-xs text-slate-500">Bs. {formatearMonto(bs)}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPagoComprobante(p)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition"
                        >
                          Ver
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        )}

        {/* Modal / Formulario de Reporte de Pago */}
        {reciboAPagar && (
          <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto">
            <form ref={formPagoRef} onSubmit={solicitarConfirmacion} noValidate className="w-full max-w-md bg-white rounded-2xl shadow-xl p-5 space-y-4 my-8 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-bold text-slate-900">
                    {pagoTotal
                      ? 'Pagar todas mis deudas'
                      : `Reportar Pago: ${reciboAPagar.mes_anio}`}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">Transferencia bancaria</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReciboAPagar(null)
                    setPagoTotal(false)
                  }}
                  aria-label="Cerrar"
                  className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 text-xl leading-none"
                >
                  ×
                </button>
              </div>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-600 space-y-1">
              <p><strong>Datos para transferir:</strong></p>
              {DATOS_TRANSFERENCIA.numeroCuenta ? (
                <div className="space-y-2.5 pt-1">
                  <DatoCopiable etiqueta="Banco" valor={DATOS_TRANSFERENCIA.banco} />
                  <DatoCopiable etiqueta="Tipo de cuenta" valor={DATOS_TRANSFERENCIA.tipoCuenta} />
                  <DatoCopiable etiqueta="Número de cuenta" valor={DATOS_TRANSFERENCIA.numeroCuenta} mono />
                  <DatoCopiable etiqueta="RIF" valor={DATOS_TRANSFERENCIA.rif} />
                  <DatoCopiable etiqueta="Titular" valor={DATOS_TRANSFERENCIA.titular} />
                </div>
              ) : (
                <p className="pt-1 text-slate-500">
                  Los datos bancarios aún no están configurados. Pídelos a la junta de condominio.
                </p>
              )}
            </div>

            {pagoTotal ? (
              <div className="p-3 bg-white rounded-lg border border-blue-100 text-xs text-slate-600 space-y-0.5">
                <p>Estás pagando todas las deudas pendientes de este apartamento.</p>
                <p>
                  Total de tus deudas:{' '}
                  <strong>
                    ${formatearMonto(
                      recibos
                        .filter((x) => x.estado === 'pendiente')
                        .reduce(
                          (acc, x) =>
                            acc +
                            Math.max(
                              0,
                              Number(x.monto_usd || 0) +
                                Number(x.interes_moratorio || 0) -
                                Number(x.monto_abonado || 0)
                            ),
                          0
                        )
                    )}
                  </strong>
                </p>
              </div>
            ) : (
              Number(reciboAPagar.interes_moratorio || 0) > 0 && (
                <div className="p-3 bg-white rounded-lg border border-rose-100 text-xs text-slate-600 space-y-0.5">
                  <p>
                    Capital: <strong>${formatearMonto(Number(reciboAPagar.monto_usd))}</strong>
                  </p>
                  <p className="text-rose-700">
                    Intereses de mora (1% mensual):{' '}
                    <strong>${formatearMonto(Number(reciboAPagar.interes_moratorio))}</strong>
                  </p>
                  <p>
                    Total a pagar:{' '}
                    <strong>
                      ${formatearMonto(
                        Number(reciboAPagar.monto_usd) +
                          Number(reciboAPagar.interes_moratorio || 0) -
                          Number(reciboAPagar.monto_abonado || 0)
                      )}
                    </strong>
                  </p>
                </div>
              )
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">
                Monto a pagar en USD (puede ser parcial)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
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
              <p className="mt-1 text-[11px] text-slate-500">
                Si pagas de más, el excedente queda como saldo a favor del apartamento.
              </p>
            </div>

            <div className="p-3 bg-white rounded-lg border border-blue-100 text-xs text-slate-600">
              <p>
                <span className="font-semibold">Método de pago:</span> Transferencia bancaria
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                <span>
                  Monto en bolívares: <strong className="text-slate-800">Bs. {montoBsPagoTexto}</strong>
                </span>
                <button
                  type="button"
                  onClick={copiarMontoBs}
                  title="Copia el monto listo para pegar en el banco"
                  className={`shrink-0 text-[11px] font-semibold px-2.5 py-1.5 rounded-md border transition ${
                    montoBsCopiado
                      ? 'bg-green-50 border-green-200 text-green-700'
                      : 'bg-white border-slate-200 text-blue-700 hover:bg-blue-50'
                  }`}
                >
                  {montoBsCopiado ? '✓ Copiado' : 'Copiar monto'}
                </button>
              </div>
              <p className="flex items-start gap-1.5 mt-1.5 text-[11px] text-slate-500">
                <span aria-hidden="true" className="shrink-0 font-bold text-blue-600">i</span>
                Monto en bolívares calculado a la tasa del día
              </p>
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
              <button
                type="button"
                onClick={() => {
                  setReciboAPagar(null)
                  setPagoTotal(false)
                }}
                className="px-4 py-2.5 border rounded-lg text-sm text-slate-600 hover:bg-slate-100"
              >
                Cancelar
              </button>
            </div>
            </form>
          </div>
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
                <p><span className="font-semibold">Monto:</span> ${formatearMonto(Number(montoAbonoUsd) || 0)}</p>
                <p><span className="font-semibold">Método:</span> Transferencia bancaria</p>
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
        {/* Comprobante de un pago del historial */}
        {pagoComprobante && (() => {
          const p = pagoComprobante
          const recibo = recibos.find((r) => r.id === p.recibo_id)
          const usd = Number(p.monto_usd) > 0
            ? Number(p.monto_usd)
            : Number(p.tasa_bcv) > 0
              ? Number(p.monto_pagado) / Number(p.tasa_bcv)
              : 0
          const bs = p.moneda === 'VES'
            ? Number(p.monto_pagado)
            : usd * Number(p.tasa_bcv || condoSeleccionado?.tasa_bcv || 0)
          const esAprobado = p.estado === 'aprobado'
          const esRechazado = p.estado === 'rechazado'
          const estadoTexto = esAprobado ? 'Aprobado' : esRechazado ? 'Rechazado' : 'En revisión'
          const estadoClase = esAprobado
            ? 'text-emerald-700'
            : esRechazado
              ? 'text-rose-700'
              : 'text-amber-700'

          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
              <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="font-bold text-slate-900">Comprobante de pago</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Reporte #{String(p.id).slice(0, 8)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPagoComprobante(null)}
                    aria-label="Cerrar"
                    className="shrink-0 text-slate-400 hover:text-slate-700 text-xl leading-none px-1"
                  >
                    ×
                  </button>
                </div>

                <div className="space-y-2 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Apartamento</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {inmuebleUsuario?.identificador} ({condoSeleccionado?.nombre})
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Concepto</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {recibo?.concepto || 'Pago reportado'}
                      {recibo?.mes_anio ? ` — ${recibo.mes_anio}` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Método / Ref.</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {p.metodo || 'Transferencia'}{p.referencia ? ` (${p.referencia})` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Fecha</span>
                    <span className="font-semibold text-slate-900 text-right">{formatoFecha(p.created_at)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Monto</span>
                    <span className="font-bold text-slate-900 text-right">
                      ${formatearMonto(usd)} (Bs. {formatearMonto(bs)})
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Estado</span>
                    <span className={`font-semibold ${estadoClase}`}>{estadoTexto}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setPagoComprobante(null)}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white py-2.5 rounded-xl text-sm font-semibold transition"
                >
                  Cerrar
                </button>
              </div>
            </div>
          )
        })()}

        {/* Ventana de cambio de contraseña */}
        {mostrarCambioClave && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-cambio-clave">
            <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 id="titulo-cambio-clave" className="font-bold text-slate-800">
                    {claveActualizada ? 'Contraseña actualizada' : 'Cambiar contraseña'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {claveActualizada
                      ? 'El cambio se aplicó a tu cuenta.'
                      : 'Mínimo 6 caracteres. La usarás la próxima vez que entres.'}
                  </p>
                </div>
                {!claveActualizada && (
                  <button
                    type="button"
                    onClick={cerrarCambioClave}
                    aria-label="Cerrar"
                    className="shrink-0 text-slate-400 hover:text-slate-700 text-xl leading-none px-1"
                  >
                    ×
                  </button>
                )}
              </div>

              {claveActualizada ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                    <span className="shrink-0 w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                      ✓
                    </span>
                    <p className="text-sm text-emerald-800">
                      Tu contraseña se cambió correctamente. Úsala la próxima vez que entres al portal.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={cerrarCambioClave}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-lg text-sm font-semibold"
                  >
                    Entendido
                  </button>
                </div>
              ) : (
              <form onSubmit={cambiarClave} noValidate autoComplete="off" className="space-y-3">
                {errorClave && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs font-medium">
                    {errorClave}
                  </div>
                )}

                <div>
                  <label htmlFor="nueva-clave" className="block text-xs font-semibold text-slate-600 mb-1">
                    Nueva contraseña
                  </label>
                  <input
                    id="nueva-clave"
                    type="password"
                    name="clave-nueva-vecino"
                    autoComplete="new-password"
                    placeholder="••••••••"
                    className={`w-full p-2.5 border rounded-lg text-sm ${errorClave ? 'border-rose-300' : 'border-slate-300'}`}
                    value={nuevaClave}
                    onChange={(e) => {
                      setNuevaClave(e.target.value)
                      if (errorClave) setErrorClave('')
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="repetir-clave" className="block text-xs font-semibold text-slate-600 mb-1">
                    Repite la contraseña
                  </label>
                  <input
                    id="repetir-clave"
                    type="password"
                    name="clave-repetida-vecino"
                    autoComplete="new-password"
                    placeholder="••••••••"
                    className={`w-full p-2.5 border rounded-lg text-sm ${errorClave ? 'border-rose-300' : 'border-slate-300'}`}
                    value={repetirClave}
                    onChange={(e) => {
                      setRepetirClave(e.target.value)
                      if (errorClave) setErrorClave('')
                    }}
                  />
                </div>

                <div className="flex gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={guardandoClave}
                    className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-2.5 rounded-lg text-sm font-semibold"
                  >
                    {guardandoClave ? 'Guardando…' : 'Guardar'}
                  </button>
                  <button
                    type="button"
                    disabled={guardandoClave}
                    onClick={cerrarCambioClave}
                    className="px-4 py-2.5 border rounded-lg text-sm text-slate-600 hover:bg-slate-100"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
              )}
            </div>
          </div>
        )}
            </>
          )}
        </div>
      </div>
      <footer className="max-w-3xl mx-auto px-4 pb-6 text-center text-xs text-slate-500">
        <Link href="/privacidad" className="hover:underline">Política de privacidad</Link>
        <span className="mx-2">·</span>
        <Link href="/admin" className="hover:underline">Administración</Link>
      </footer>
    </main>
  )
}