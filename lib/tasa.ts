// Redondeo de la tasa BCV a 2 decimales.
//
// `toFixed(2)` de JavaScript falla en algunos valores que terminan
// exactamente en 5 (por ejemplo 934.295 -> "934.29", 1.005 -> "1.00"),
// porque internamente la cifra no es exacta. El BCV exige redondeo
// normal: si el tercer decimal es 5 o mayor, el segundo sube.
//
// `Intl.NumberFormat` sí aplica ese redondeo (half-up) de forma estable,
// así que lo usamos para obtener el valor y luego lo devolvemos como número.
const FORMATEADOR_TASA = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
})

/** Redondea una tasa a 2 decimales (5 o más en el tercero sube el segundo). */
export function redondearTasa(valor: number): number {
  if (!Number.isFinite(valor)) return valor
  return Number(FORMATEADOR_TASA.format(valor))
}

/** Devuelve la tasa redondeada como texto con 2 decimales (ej. "934.30"). */
export function formatearTasa(valor: number): string {
  return redondearTasa(valor).toFixed(2)
}
