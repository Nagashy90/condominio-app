import Link from 'next/link'

export const metadata = {
  title: 'Política de privacidad | Condominio Los Ruiseñores',
}

export default function Privacidad() {
  return (
    <main className="min-h-screen bg-slate-100 text-slate-800 py-10 px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-6 md:p-8 space-y-6">
        <div>
          <Link href="/" className="text-xs font-semibold text-blue-600 hover:underline">
            ← Volver al portal
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 mt-3">Política de privacidad</h1>
          <p className="text-xs text-slate-500 mt-1">Última actualización: diciembre de 2026</p>
        </div>

        <section className="space-y-2">
          <h2 className="font-bold text-slate-900">1. Quién trata tus datos</h2>
          <p className="text-sm text-slate-600">
            Este portal es operado por la junta de condominio y su administración. El responsable
            del tratamiento de los datos es la administración del condominio, que puede ser
            contactada a través de los canales oficiales de la junta.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-bold text-slate-900">2. Qué datos recogemos</h2>
          <ul className="list-disc pl-5 text-sm text-slate-600 space-y-1">
            <li>Identificación del inmueble: edificio, apartamento y alícuota.</li>
            <li>Datos de contacto: nombre del propietario y correo electrónico.</li>
            <li>Datos de pago: monto, método, número de referencia y fecha.</li>
            <li>Comprobantes que el propietario decida adjuntar.</li>
            <li>Credenciales de acceso, gestionadas por el servicio de autenticación.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-bold text-slate-900">3. Para qué los usamos</h2>
          <p className="text-sm text-slate-600">
            Para emitir y consultar recibos, registrar y verificar pagos, llevar el control de
            morosidad, comunicarnos contigo sobre tu inmueble y elaborar reportes internos de la
            administración. No usamos los datos para publicidad ni los vendemos a terceros.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-bold text-slate-900">4. Dónde se almacenan</h2>
          <p className="text-sm text-slate-600">
            La información se guarda en una base de datos alojada en Supabase, con acceso
            restringido por roles. Solo la administración autorizada y el propietario de cada
            inmueble pueden consultar los datos correspondientes.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-bold text-slate-900">5. Con quién se comparten</h2>
          <p className="text-sm text-slate-600">
            Los datos se comparten únicamente con la junta de condominio y la administración, y con
            los proveedores técnicos necesarios para operar el servicio (alojamiento y base de
            datos). No se ceden a terceros con fines comerciales.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-bold text-slate-900">6. Cuánto tiempo se conservan</h2>
          <p className="text-sm text-slate-600">
            Mientras el inmueble esté vinculado al condominio y durante el plazo necesario para
            cumplir obligaciones contables y legales de la administración.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-bold text-slate-900">7. Tus derechos</h2>
          <p className="text-sm text-slate-600">
            Puedes solicitar acceso, corrección o eliminación de tus datos dirigiéndote a la
            administración del condominio. Si detectas un error en tu información, también puedes
            pedir la corrección por los canales habituales de la junta.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-bold text-slate-900">8. Seguridad</h2>
          <p className="text-sm text-slate-600">
            Aplicamos control de acceso por roles y aislamiento de datos por condominio. Ningún
            sistema es infalible: si detectamos un incidente que afecte tus datos, lo comunicaremos
            a la junta y a los propietarios afectados.
          </p>
        </section>

        <p className="text-xs text-slate-400 border-t border-slate-200 pt-4">
          Este texto es una base de trabajo y debe ser revisado por la administración y, si
          corresponde, por un asesor legal antes de publicarse.
        </p>
      </div>
    </main>
  )
}
