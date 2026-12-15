# Despliegue en producción

El sistema se despliega en producción mediante **Dokploy**, una plataforma de código abierto para la administración de despliegues que se instala sobre un servidor privado virtual (VPS). Dokploy construye la aplicación a partir del repositorio de GitHub, ejecuta sus servicios con Docker Compose, administra las variables de entorno y publica el servicio en un dominio con certificado HTTPS emitido por Let's Encrypt a través de su proxy inverso.

La configuración de producción se encuentra en `docker-compose.dokploy.yml` y define tres servicios: la aplicación (`api`), la base de datos relacional (`mysql`) y la base de datos vectorial (`qdrant`). MySQL y Qdrant se comunican con la aplicación únicamente a través de una red interna y no exponen puertos al exterior; la aplicación se conecta además a la red `dokploy-network`, propia de Dokploy, por la que el proxy le dirige el tráfico del dominio. Los datos de ambas bases persisten en volúmenes de Docker, de modo que se conservan entre despliegues.

En esta guía se emplea `https://chatbot.tudominio.com` como dominio de ejemplo, que debe sustituirse por el dominio real.

## 1. Aplicación en Dokploy

Los pasos siguientes se realizan en el panel de Dokploy:

1. Crear una aplicación de tipo **Docker Compose** conectada al repositorio de GitHub.
2. **Compose Path:** `./docker-compose.dokploy.yml`.
3. Pestaña **Environment:** cargar las variables de la tabla de la sección [Variables](#variables). No se suben a git.
4. Pestaña **Domains:** agregar un dominio con:
   - **Servicio:** `api`
   - **Host:** `chatbot.tudominio.com`
   - **Puerto del contenedor:** `3040`
   - **HTTPS:** activado, con certificado Let's Encrypt
5. **Deploy.**

El DNS de `chatbot.tudominio.com` debe apuntar (registro A) a la IP del VPS antes de desplegar, para que se emita el certificado.

Al arrancar, el contenedor aplica las migraciones, sincroniza la base de conocimiento, configura el botón "Empezar" de Messenger y levanta el servidor.

## 2. Comprobaciones

- `https://chatbot.tudominio.com/ready` debe responder `{"status":"ok","checks":{"mysql":"ok","qdrant":"ok"}}`.
- En los logs de `api` deben aparecer las migraciones aplicadas, "base de conocimiento sincronizada" y "Perfil de Messenger configurado".

## 3. Meta

En el caso de uso de Messenger, **Messenger API Settings → Webhooks**:

| Campo | Valor |
|---|---|
| Callback URL | `https://chatbot.tudominio.com/webhook` |
| Verify token | el valor de `VERIFY_TOKEN` |

Después de verificar, suscribir la página a los campos `messages` y `messaging_postbacks`.

En **App settings → Basic**, Privacy Policy URL: `https://chatbot.tudominio.com/privacy.html`.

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
| `PAYMENT_INSTRUCTIONS` | recomendada | Cómo pagar (número de Yape o cuenta). El bot la muestra cuando el pedido queda en proceso, así que escríbela como continuación de "Para registrarlo, …", por ejemplo `realiza tu pago por Yape al 900000000` |
| `PAYMENT_EXPIRY_HOURS` | no | 2. Los pedidos en proceso sin captura se cancelan automáticamente y se repone el stock. El bot avisa este plazo al cliente |
| `RETURN_WINDOW_DAYS` | no | 7. Plazo para pedir una devolución desde la entrega |
| `MYSQL_POOL_SIZE`, `MYSQL_LOCK_POOL_SIZE`, `MYSQL_MAX_CONNECTIONS` | no | 10, 30 y 200 |

Las contraseñas de MySQL se fijan la primera vez que se crea el volumen. Cambiar `MYSQL_MIGRATION_PASSWORD` después requiere cambiarla también dentro de MySQL.

## Operación de pedidos y devoluciones

Todas las rutas van bajo `/api/v1` y piden la cabecera `x-api-key`.

```
en proceso (esperando el pago) → registrado (foto válida recibida) → entregado
        │                                 │
        └─ cancelado (por plazo o         └─ pago rechazado en una revisión posterior:
           a pedido del cliente)             vuelve a "en proceso"
```

| Ruta | Cuerpo | Para qué |
|---|---|---|
| `GET /orders/:code` | | Ver un pedido |
| `GET /orders/:code/payment-proof` | | Ver la captura (base64) |
| `POST /orders/:code/payment-review` | `{"approved": true}` o `{"approved": false, "reason": "..."}` | Revisión opcional del pago de un pedido ya registrado |
| `POST /orders/:code/delivery` | | Marcar como entregado |
| `POST /orders/:code/cancellation` | | Cancelar y reponer stock |
| `GET /returns?status=requested` | | Devoluciones por revisar |
| `POST /returns/:code/resolution` | `{"approved": true, "restock": true, "note": "..."}` | Resolver una devolución |

El pedido se registra automáticamente al recibir una foto válida (JPG, PNG o WEBP); no se aceptan PDF ni otros archivos. El sistema no verifica el dinero: la revisión es opcional y permite rechazar un pago que no llegó, con lo que el pedido vuelve a "en proceso" y el cliente recibe un aviso para enviar una nueva captura. El reembolso de una devolución es manual.

Messenger solo permite escribir al cliente durante las 24 horas siguientes a su último mensaje. Fuera de ese plazo el aviso por Messenger falla tras los reintentos y queda registrado como fallido en `notifications`.

Al confirmar el resumen, los productos se apartan y el pedido queda en proceso: el código y el detalle completo del pedido se muestran en el chat cuando llega una foto válida de la captura. No se envían correos. Si no llega en `PAYMENT_EXPIRY_HOURS` (2 horas por defecto), el pedido se cancela automáticamente y se libera el stock. La verificación se ejecuta cada minuto.

## Fallos parciales

| Fallo | Qué pasa |
|---|---|
| El servidor se cae tras recibir un mensaje | El evento ya está en `inbound_events` y se retoma al arrancar |
| Meta no acepta la respuesta | Se reintenta la respuesta guardada, sin volver a llamar al modelo |
| El modelo falla después de apartar los productos | El cliente recibe las instrucciones de pago, y el borrador ya quedó vacío en la misma transacción |
| Se repite la confirmación | `orders.draft_id` es único: devuelve el mismo pedido |
| El precio cambió desde el resumen | No se registra y se pide confirmar de nuevo |
| Falla un aviso por Messenger | Queda en `notifications` y se reintenta hasta 5 veces |

La entrega de mensajes es "al menos una vez": en un corte justo entre el envío y su registro, un mensaje puede repetirse.
