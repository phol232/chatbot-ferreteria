# Despliegue en Dokploy

URL de producción: `https://pruebatecnica.optrix.cloud`

## 1. Aplicación en Dokploy

1. Crear una aplicación de tipo **Docker Compose** conectada al repositorio de GitHub.
2. **Compose Path:** `./docker-compose.dokploy.yml`.
3. Pestaña **Environment:** pegar el contenido de `.env.dokploy` (archivo local, no se sube a git).
4. Pestaña **Domains:** agregar un dominio con:
   - **Servicio:** `api`
   - **Host:** `pruebatecnica.optrix.cloud`
   - **Puerto del contenedor:** `3040`
   - **HTTPS:** activado, con certificado Let's Encrypt
5. **Deploy.**

El DNS de `pruebatecnica.optrix.cloud` debe apuntar (registro A) a la IP del VPS antes de desplegar, para que se emita el certificado.

Al arrancar, el contenedor aplica las migraciones, sincroniza la base de conocimiento, configura el botón "Empezar" de Messenger y levanta el servidor.

## 2. Comprobaciones

- `https://pruebatecnica.optrix.cloud/ready` debe responder `{"status":"ok","checks":{"mysql":"ok","qdrant":"ok"}}`.
- En los logs de `api` deben aparecer las migraciones aplicadas, "base de conocimiento sincronizada" y "Perfil de Messenger configurado".

## 3. Meta

En el caso de uso de Messenger, **Messenger API Settings → Webhooks**:

| Campo | Valor |
|---|---|
| Callback URL | `https://pruebatecnica.optrix.cloud/webhook` |
| Verify token | el valor de `VERIFY_TOKEN` |

Después de verificar, suscribir la página a los campos `messages` y `messaging_postbacks`.

En **App settings → Basic**, Privacy Policy URL: `https://pruebatecnica.optrix.cloud/privacy.html`.

Con la app en modo desarrollo solo reciben respuesta las cuentas con un rol en la app: agregar al evaluador en **App roles**.

## Variables

| Variable | Obligatoria | Para qué |
|---|---|---|
| `API_KEY` | sí | Protege `/api/v1` |
| `MYSQL_PASSWORD` | sí | Usuario de la aplicación (solo `EXECUTE`) |
| `MYSQL_MIGRATION_PASSWORD` | sí | `root`, usado por las migraciones |
| `OPENAI_API_KEY` | sí | Modelo y embeddings |
| `PAGE_ACCESS_TOKEN`, `APP_SECRET`, `VERIFY_TOKEN` | para Messenger | Sin las tres, el webhook queda deshabilitado |
| `OPENAI_MODEL` | no | `gpt-6-luna` por defecto |
| `MYSQL_POOL_SIZE`, `MYSQL_LOCK_POOL_SIZE`, `MYSQL_MAX_CONNECTIONS` | no | 10, 30 y 200 |

Las contraseñas de MySQL se fijan la primera vez que se crea el volumen. Cambiar `MYSQL_MIGRATION_PASSWORD` después requiere cambiarla también dentro de MySQL.
