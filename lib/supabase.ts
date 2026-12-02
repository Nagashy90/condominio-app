import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://djblynczvbdrzdugodjr.supabase.co'
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRqYmx5bmN6dmJkcnpkdWdvZGpyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwNjA4NDEsImV4cCI6MjExMDYzNjg0MX0.z6qsWalDJyPLdKxciTdWZjpEN4mUIx_HRcRKzfp-pxY'

// Cliente del navegador: mantiene la sesión del usuario logueado.
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Cliente para el servidor (route handlers): actúa con los permisos
// del usuario que envía el token, para que RLS siga aplicándose.
export function crearClienteConToken(token: string) {
  return createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
