import { supabase } from './supabase'

export type Rol = 'admin' | 'propietario'

export type Perfil = {
  id: string
  rol: Rol
  nombre: string | null
}

export async function obtenerPerfil(): Promise<Perfil | null> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data, error } = await supabase
    .from('perfiles')
    .select('id, rol, nombre')
    .eq('id', user.id)
    .maybeSingle()

  if (error || !data) return null
  return data as Perfil
}

export async function esAdministrador(): Promise<boolean> {
  const perfil = await obtenerPerfil()
  return perfil?.rol === 'admin'
}
