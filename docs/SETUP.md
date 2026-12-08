# Puesta en marcha (todo con planes gratuitos)

Tiempo estimado: 30–45 minutos. No hace falta instalar nada en tu ordenador.
Orden recomendado: Supabase → claves VAPID → `web/config.js` → GitHub (subir + secretos) → GitHub Pages → diagnóstico → iPhone.

## 1. Supabase (base de datos)
1. Crea una cuenta en https://supabase.com → *New project* (región cercana; la contraseña de la base de datos guárdala en tu gestor, la app no la necesita).
2. **SQL Editor → New query**: pega y ejecuta `supabase/schema.sql`. Después, en otra consulta, `supabase/002_data.sql`. (Se pueden repetir sin peligro.)
3. **Project Settings → API Keys** (o *API*): anota
   - `Project URL` (p. ej. `https://abcdefgh.supabase.co`)
   - la clave **pública**: `publishable` (`sb_publishable_…`) o, en proyectos antiguos, `anon public` (`eyJ…`). Va en el frontend; solo permite leer.
   - la clave **secreta**: `secret` (`sb_secret_…`) o `service_role` (`eyJ…`). **Solo en GitHub Secrets, nunca en `web/config.js`.**
4. **Authentication → Sign In / Providers**: desactiva *Allow new users to sign up*. La app no usa cuentas de usuario, así nadie puede crearse una con la clave pública.

> El plan gratuito pausa el proyecto tras 7 días sin uso; el ciclo cada 15 min lo mantiene activo. Límite: 500 MB (hay una limpieza diaria automática).

## 2. Claves de notificaciones (VAPID)
1. Abre `tools/vapid.html` con doble clic (funciona sin internet) y pulsa *Generar claves*.
2. La **pública** va en `web/config.js` (paso 3); la **privada** en GitHub Secrets (paso 5).

## 3. Frontend: `web/config.js`
Ábrelo con el Bloc de notas y rellena entre las comillas `SUPABASE_URL`, `SUPABASE_ANON_KEY` (la clave **pública** del paso 1.3) y `VAPID_PUBLIC_KEY`.

## 4. GitHub (repositorio público)
1. Crea una cuenta en https://github.com y un repositorio **público** nuevo (p. ej. `parley-ia`), sin README.
2. Sube el proyecto. Dos opciones:
   - **Navegador:** en el repositorio vacío, *uploading an existing file* → arrastra **el contenido** de la carpeta del proyecto (incluida la carpeta `.github`, imprescindible para la automatización) → *Commit changes*. Comprueba después que aparece `.github/workflows`.
   - **Git** (si lo tienes instalado): `git init`, `git add .`, `git commit -m "Parley IA"`, `git remote add origin <url>`, `git push -u origin main`.
3. En el repositorio: **Settings → Actions → General → Allow all actions**.

> Los registros (logs) de Actions de un repositorio público son públicos. El código nunca imprime secretos y GitHub los oculta automáticamente.
> GitHub desactiva las tareas programadas tras **60 días sin actividad** en el repositorio: haz cualquier cambio (o pulsa *Enable workflow*) si eso ocurre.

## 5. GitHub Secrets
Repositorio → **Settings → Secrets and variables → Actions → New repository secret**:

| Nombre | Valor |
|---|---|
| `SUPABASE_URL` | Project URL de Supabase |
| `SUPABASE_SERVICE_KEY` | clave **secreta** (`sb_secret_…` o `service_role`) |
| `VAPID_PRIVATE_KEY` | clave privada de `tools/vapid.html` |
| `VAPID_SUBJECT` | `mailto:` + un correo tuyo (lo exige el estándar Web Push; solo lo ven los servicios de push) |

## 6. Hosting de la app: GitHub Pages (recomendado)
1. Repositorio → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. GitHub → **Actions → Publicar app (GitHub Pages) → Run workflow** (después se publica sola con cada cambio en `web/`).
3. La dirección es `https://<usuario>.github.io/<repositorio>/` (en minúsculas).

*Alternativa:* Cloudflare Pages (**Workers & Pages → Create → Pages → Connect to Git**, preset **None**, build vacío, directorio **`web`**). Su verificación anti‑bots puede fallar en navegadores integrados.

## 7. Diagnóstico (comprueba que todo está bien conectado)
GitHub → **Actions → Diagnóstico del despliegue → Run workflow**. Comprueba, sin mostrar ninguna clave:
- que las 17 tablas existen con todas sus columnas (el SQL se ejecutó bien);
- que con la clave pública **no** se puede escribir, modificar, ver borradores, leer suscripciones ni ejecutar la limpieza;
- que `web/config.js` apunta al mismo proyecto y **no** contiene la clave secreta;
- que las dos claves VAPID forman pareja.

Si algo falla, el registro dice qué corregir. El resultado también aparece en la app → Configuración → *Estado de las fuentes*.

## 8. Primeras ejecuciones
En GitHub → **Actions**:
1. *Pruebas* → *Run workflow*: pruebas automáticas, comprobación real de Kalshi/ESPN/MLB y una notificación de prueba.
2. *Carga histórica* → *Run workflow*: descarga temporadas anteriores (se repite sola cada día; tarda varios días en completarse).
3. *Ciclo de análisis* se ejecuta solo, de forma constante, cada ~10 min: cada ejecución lanza la siguiente (el horario de 15 min de GitHub queda de respaldo por si la cadena se corta). Puedes lanzarlo a mano; para pararlo, «Disable workflow».
4. *Validación de modelos* se ejecuta cada lunes. Lánzala a mano cuando la carga histórica tenga al menos unas semanas de partidos. **Mientras un modelo no pase esa validación, sus selecciones nunca salen en VERDE y no habrá parley diario.** Según el backtest del 7 dic 2026 (`docs/BACKTEST_ETAPA4.md`), ninguno la pasa todavía.

## 9. iPhone
1. Abre `https://<usuario>.github.io/<repositorio>/` en **Safari** → Compartir → **Añadir a pantalla de inicio**.
2. Abre la app desde el icono → Configuración → activa las notificaciones.
3. Para probarlas: GitHub → Actions → *Pruebas* → *Run workflow*.

Requisitos: iOS 16.4 o superior. iOS no permite elegir el sonido ni vibrar desde una app web.

## Mantenimiento
- **Cambiar umbrales del semáforo:** edita `backend/config.yaml` en GitHub; se aplican en el siguiente ciclo y se ven en Configuración.
- **Si una fuente falla:** aparece en rojo en *Estado de las fuentes* con el error; la app nunca rellena datos que faltan.
- **Si se filtra la clave secreta:** regenérala en Supabase y actualiza el secreto `SUPABASE_SERVICE_KEY`.
- **Coste:** 0 €. Todo funciona dentro de los planes gratuitos de GitHub (repositorio público, Actions y Pages) y Supabase. La app no realiza apuestas ni órdenes en Kalshi.
