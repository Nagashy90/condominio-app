// Formato único de montos para toda la aplicación.
//
// Se usa el formato venezolano: separador de miles con punto y decimales
// con coma, siempre con dos decimales (ej. 2.145,77). Así el portal y el
// panel administrativo muestran las mismas cifras de la misma manera.
const FORMATO_MONTO = new Intl.NumberFormat('es-VE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Devuelve un monto con separador de miles y exactamente 2 decimales. */
export function formatearMonto(valor: number): string {
  if (!Number.isFinite(valor)) return '0,00'
  return FORMATO_MONTO.format(valor)
}
