# Seguridad: login de administración + RLS + privacidad

Este cambio tiene dos mitades que **deben aplicarse juntas**:

- **Base de datos**: `supabase/01_seguridad.sql` (roles, RLS, gatillos).
- **Código**: login en `/admin`, API de tasa BCV con token y página `/privacidad`.

Si aplicas solo una, la app queda a medias: sin el SQL, el login no encuentra
la tabla `perfiles` y te deja fuera del panel. Sin el código, el panel viejo
intenta leer la base de datos sin sesión y RLS le devuelve todo vacío.

---

## Orden recomendado

### Paso 1 — Crear el usuario administrador en Supabase

1. Entra al proyecto en Supabase.
2. Ve a **Authentication → Users → Add user → Create new user**.
3. Usa el correo y contraseña que vas a usar tú (y opcionalmente otro para tu padre).
4. Marca **Auto Confirm User** para que no tenga que verificar el correo.

### Paso 2 — Ejecutar el SQL

1. Abre `supabase/01_seguridad.sql`.
2. En la sección **11. ASIGNAR ADMINISTRADORES**, reemplaza
   `TU_CORREO_ADMIN@EJEMPLO.COM` por el correo real que creaste.
   Si son dos administradores, descomenta la segunda línea y pon su correo.
3. Copia todo el archivo y pégalo en **Supabase → SQL Editor → New query → Run**.
4. Verifica al final con las consultas de la sección **12. VERIFICACIÓN**.

Resultado esperado:

- La tabla `perfiles` existe con una fila por cada usuario.
- Tu usuario tiene `rol = 'admin'`.
- La columna `condominios.admin_id` apunta a un usuario.

### Paso 3 — Desplegar el código

```powershell
git add -A
git commit -m "Seguridad: login de admin, RLS y política de privacidad"
git push
```

No hay variables de entorno nuevas.

### Paso 4 — Probar

**Portal del propietario (`/`)**

- [ ] Iniciar sesión con un propietario muestra solo su apartamento y sus recibos.
- [ ] Reportar un pago funciona y el recibo pasa a “En revisión”.
- [ ] Un propietario **no** puede marcar su recibo como pagado (lo impide
      la base de datos, no solo el botón).

**Panel de administración (`/admin`)**

- [ ] Sin sesión, `/admin` muestra el formulario de acceso.
- [ ] Con una cuenta sin rol `admin`, muestra “Sin permiso”.
- [ ] Con tu cuenta de administrador, entra y ve los condominios.
- [ ] Crear recibo, actualizar tasa BCV, aprobar y rechazar pagos funcionan.
- [ ] El botón de sincronizar la tasa BCV funciona (usa tu sesión).

**Privacidad**

- [ ] `/privacidad` carga y el enlace del pie de página funciona.

---

## Qué protege exactamente

| Antes | Ahora |
|---|---|
| Cualquiera con la URL veía todos los datos | Sin sesión no se devuelve nada |
| Cualquiera podía aprobar pagos en `/admin` | Solo usuarios con rol `admin` |
| Un propietario podía leer otros apartamentos | Solo ve el suyo |
| Un propietario podía cambiar su recibo a “pagado” | Lo hace un gatillo en la base de datos |
| Los datos bancarios estaban en el código | Se leen por condominio |

La `anon key` sigue siendo pública, y eso está bien: con RLS activo, la clave
pública ya no da acceso a nada sin una sesión válida.

---

## Reversión (si algo sale mal)

Al final de `01_seguridad.sql` hay un bloque comentado con los
`disable row level security`. Descoméntalo y ejecútalo para volver al estado
anterior mientras investigas.

---

## Notas importantes

1. **Cada propietario necesita cuenta y vínculo.** Un propietario solo ve su
   apartamento si `inmuebles.user_id` coincide con su usuario de Supabase.
   Para los 96 apartamentos de Ruiseñores 1 esto hay que hacerlo por cada uno
   (o con un script de importación, que es el siguiente paso lógico).

2. **El rol no se puede cambiar desde el navegador.** Se asigna solo desde el
   SQL Editor. Es a propósito: si un usuario pudiera editar su perfil, podría
   hacerse admin.

3. **La política de privacidad es una base.** Revisa el texto con la
   administración y, si corresponde, con un abogado antes de publicarla.

4. **Quedan 3 avisos de ESLint preexistentes** (`no-explicit-any` en el panel
   de administración). No afectan el funcionamiento ni la compilación; se
   limpian tipando los estados cuando quieras.
