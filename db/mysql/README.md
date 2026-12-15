# Base de datos MySQL

Aquí está todo lo de la base de datos: qué tablas hay, qué guarda cada una, cómo las usa la aplicación y cómo se actualiza en cada despliegue.

- MySQL 8.4 con InnoDB y `utf8mb4`.
- Las fechas se guardan en UTC. La aplicación las muestra en hora de Lima.
- Los montos están en soles y se guardan como `DECIMAL(10,2)`.

## Contenido

1. [Organización de la carpeta](#1-organización-de-la-carpeta)
2. [Modelo de datos](#2-modelo-de-datos)
3. [Tablas](#3-tablas)
4. [Acceso a los datos y seguridad](#4-acceso-a-los-datos-y-seguridad)
5. [Funciones y procedimientos](#5-funciones-y-procedimientos)
6. [Reglas de consistencia](#6-reglas-de-consistencia)
7. [Ciclo de vida de pedidos, pagos y devoluciones](#7-ciclo-de-vida-de-pedidos-pagos-y-devoluciones)
8. [Migraciones](#8-migraciones)
9. [Cómo hacer un cambio](#9-cómo-hacer-un-cambio)
10. [Comandos y pruebas](#10-comandos-y-pruebas)

---

## 1. Organización de la carpeta

```
db/mysql/
├── schema/
│   ├── schema.sql        Esquema completo y vigente: tablas, índices, claves foráneas y restricciones
│   ├── functions/        Una función por archivo (fn_*.sql), siempre en su versión actual
│   └── procedures/       Un procedimiento por archivo (sp_*.sql), siempre en su versión actual
├── migrations/           Cambios versionados (V0001, V0002...) que se aplican una sola vez y en orden
└── README.md
```

| Ruta | Para qué sirve | ¿Se ejecuta? |
|---|---|---|
| `schema/schema.sql` | Leer en un solo archivo cómo es la base de datos hoy | No. Solo lo usan las pruebas para verificar que coincide con las migraciones |
| `schema/functions/` y `schema/procedures/` | Definición vigente de cada rutina | Sí. Se aplican en cada despliegue si cambiaron |
| `migrations/` | Historial de cambios sobre tablas y datos | Sí. Cada migración se ejecuta una sola vez |

Las rutinas van separadas de las migraciones porque una tabla tiene datos y no se puede reemplazar, pero una rutina sí se puede borrar y crear de nuevo sin perder nada. Por eso las tablas cambian con migraciones numeradas, y cada rutina es un archivo con su versión actual, como el resto del código. Las versiones anteriores quedan en el historial de git.

## 2. Modelo de datos

```mermaid
erDiagram
    customers ||--o| conversations : "tiene una"
    customers ||--o{ orders : "realiza"
    customers ||--o{ returns : "solicita"
    conversations ||--o{ messages : "registra"
    conversations ||--o{ pending_questions : "origina"
    customers ||--o{ pending_questions : "pregunta"
    orders ||--|{ order_items : "contiene"
    products ||--o{ order_items : "se vende en"
    orders ||--o{ payment_proofs : "recibe"
    orders ||--o{ returns : "puede tener"
    returns ||--|{ return_items : "incluye"
    products ||--o{ return_items : "se devuelve en"
```

`faqs`, `holidays`, `inbound_events` y `notifications` no tienen claves foráneas: son datos de consulta o colas de trabajo.

## 3. Tablas

### Clientes y conversación

| Tabla | Qué guarda | Índices principales |
|---|---|---|
| `customers` | Un registro por persona y canal (`messenger` o `api`) con nombre, celular y dirección | Único `(channel, external_id)`; `phone` |
| `conversations` | Una conversación por cliente. La columna `state` (JSON) guarda el pedido en armado, los datos de contacto reconocidos y el último pedido | Único `customer_id`; `last_activity_at` |
| `messages` | Historial completo: mensajes del cliente, respuestas del asistente y llamadas a herramientas, con su cantidad de tokens | `(conversation_id, created_at, id)`; `tool_name` |

### Catálogo y conocimiento

| Tabla | Qué guarda | Índices principales |
|---|---|---|
| `products` | Catálogo con SKU, precio, stock y unidad. `content_hash` se calcula solo y permite saber si hay que volver a generar su vector | Único `sku`; `(active, name)`; FULLTEXT `(name, description)` |
| `faqs` | Preguntas frecuentes por categoría (`productos`, `servicios`, `horarios`), también con `content_hash` | `(active, category)`; FULLTEXT `(question, answer)` |
| `holidays` | Feriados de Perú, usados para calcular el horario de atención | PK `holiday_date` |
| `pending_questions` | Consultas que el asistente no pudo responder, con estado `pending` o `answered` | `(status, created_at)`; `conversation_id`; `customer_id` |

Los índices FULLTEXT sirven de respaldo: si la base de datos vectorial no está disponible, la búsqueda de productos y preguntas sigue funcionando con ellos.

### Pedidos, pagos y devoluciones

| Tabla | Qué guarda | Índices principales |
|---|---|---|
| `orders` | Cabecera del pedido con una copia de los datos de contacto del momento de la compra, el total, el estado y el identificador del borrador del que nació (`draft_id`) | Único `code`; único `draft_id`; `(customer_id, created_at)`; `(status, created_at)` |
| `order_items` | Productos del pedido con el precio unitario congelado | PK `(order_id, product_id)`; `product_id` |
| `payment_proofs` | Capturas de pago en base64, con su estado de revisión y la huella SHA-256 de la imagen | Único `sha256`; `(order_id, created_at)` |
| `returns` | Solicitudes de devolución con su motivo, estado y resolución | Único `code`; `order_id`; `customer_id`; `(status, created_at)` |
| `return_items` | Productos y cantidades de cada devolución | PK `(return_id, product_id)`; `product_id` |

Los datos de contacto se copian en `orders` a propósito: si el cliente cambia su dirección, los pedidos anteriores conservan la que usó. Por lo mismo, `order_items` guarda el precio de ese momento y no lo lee del catálogo.

### Colas de trabajo

| Tabla | Qué guarda | Índices principales |
|---|---|---|
| `inbound_events` | Bandeja de entrada de Messenger. Cada mensaje recibido se guarda antes de responder a Meta, junto con la respuesta generada y el número de intentos | Único `mid`; `(status, next_attempt_at)`; `(sender_id, status, id)` |
| `notifications` | Bandeja de salida de los avisos de Messenger pendientes de enviar (pago rechazado, devolución resuelta) | `(status, next_attempt_at)` |

### Control de migraciones

`schema_migrations` la crea y mantiene el sistema de migraciones (ver [sección 8](#8-migraciones)). No forma parte de `schema.sql`.

## 4. Acceso a los datos y seguridad

La aplicación **no ejecuta consultas sobre las tablas**. Todo acceso pasa por funciones y procedimientos almacenados.

| Usuario | Permisos | Uso |
|---|---|---|
| `MYSQL_USER` (por defecto `chatbot_app`) | Solo `EXECUTE` sobre la base | La aplicación en ejecución |
| `MYSQL_MIGRATION_USER` | Administrador | Aplicar migraciones al arrancar el contenedor |

Por qué así:

- Si se filtrara la contraseña de la aplicación, igual no se podría leer ni modificar una tabla: solo ejecutar estas operaciones.
- Las reglas importantes (descontar stock, cambiar estados) viven en la base de datos, dentro de transacciones.
- Si algún día se cambia de motor de base de datos, solo hay que reescribir el adaptador y estas rutinas.

## 5. Funciones y procedimientos

### Funciones

| Función | Devuelve |
|---|---|
| `fn_generate_order_code` | Código único de pedido con formato `PED-AAMMDD-XXXX` |
| `fn_generate_return_code` | Código único de devolución con formato `DEV-AAMMDD-XXXX` |
| `fn_order_total` | Suma de los subtotales de un pedido |
| `fn_is_business_open` | Si la tienda atiende en una fecha y hora dadas (lunes a sábado, de 8:00 a 18:00, sin feriados) |
| `fn_next_business_opening` | Próxima fecha y hora de atención |
| `fn_is_first_contact` | Si es la primera vez que el cliente habla con el asistente |
| `fn_conversation_lock` / `fn_conversation_unlock` | Toman y liberan un bloqueo por conversación (ver [sección 6](#6-reglas-de-consistencia)) |

### Procedimientos por área

| Área | Procedimientos |
|---|---|
| Clientes | `sp_customer_upsert`, `sp_customer_update_contact` |
| Conversación | `sp_conversation_get_or_create`, `sp_conversation_set_state`, `sp_conversation_messages_by_external`, `sp_message_insert`, `sp_messages_recent` |
| Catálogo | `sp_products_list_active`, `sp_products_search`, `sp_product_check_availability` |
| Preguntas frecuentes | `sp_faqs_list`, `sp_faqs_search` |
| Consultas sin respuesta | `sp_pending_question_insert`, `sp_pending_questions_list` |
| Pedidos | `sp_order_create`, `sp_order_get_by_code`, `sp_order_by_customer_latest`, `sp_order_cancel`, `sp_order_expire_unpaid`, `sp_order_mark_delivered` |
| Pagos | `sp_payment_proof_submit`, `sp_payment_proof_latest`, `sp_payment_review` |
| Devoluciones | `sp_return_request`, `sp_returns_list`, `sp_return_resolve` |
| Mensajes recibidos | `sp_inbound_enqueue`, `sp_inbound_claim`, `sp_inbound_save_reply`, `sp_inbound_complete`, `sp_inbound_fail` |
| Notificaciones | `sp_notification_enqueue`, `sp_notification_claim`, `sp_notification_complete`, `sp_notification_fail` |

Cuando algo no se puede hacer, la rutina devuelve un código como `INSUFFICIENT_STOCK`, `PRICE_CHANGED` o `RETURN_WINDOW_EXPIRED`, y la aplicación lo muestra en español.

## 6. Reglas de consistencia

| Riesgo | Cómo se evita |
|---|---|
| Vender más stock del que hay | `sp_order_create` descuenta el stock con una sola actualización condicionada (`stock >= cantidad`) dentro de una transacción. Si algún producto no alcanza, se deshace todo |
| Duplicar un pedido al repetirse una confirmación | `orders.draft_id` es único: confirmar dos veces el mismo borrador devuelve el mismo pedido |
| Quedar con un pedido creado pero el borrador sin vaciar | El pedido y la limpieza del borrador en `conversations.state` se hacen en la misma transacción |
| Cobrar un precio distinto al del resumen | `sp_order_create` compara el total con el que vio el cliente y rechaza el pedido con `PRICE_CHANGED` si cambió |
| Usar una misma captura de pago en dos pedidos | `payment_proofs.sha256` es único |
| Procesar dos mensajes de un cliente al mismo tiempo | Un bloqueo con nombre por conversación (`GET_LOCK`) obliga a atenderlos de uno en uno |
| Perder un mensaje de Messenger si el servidor se cae | `inbound_events` guarda el mensaje antes de responder a Meta; se reintenta hasta cinco veces y, si ya hay respuesta generada, solo se reenvía |
| Perder un aviso por Messenger | El aviso se guarda en `notifications` dentro de la misma transacción que el cambio que lo origina y se reintenta si falla |
| Dos instancias tomando el mismo trabajo | `sp_inbound_claim` y `sp_notification_claim` usan `FOR UPDATE SKIP LOCKED` y reservan el elemento por un tiempo limitado |
| Dos instancias migrando a la vez | El sistema de migraciones toma un bloqueo (`schema_migrations`) |

## 7. Ciclo de vida de pedidos, pagos y devoluciones

### Pedido

```
 en proceso ──(llega una foto válida)──▶ registrado ──▶ entregado
 pending_payment                          confirmed       delivered
      │                                      │
      │                                      └──(revisión: pago rechazado)──▶ vuelve a en proceso
      └──(se cancela o vencen las 2 horas)──▶ cancelado (cancelled)
```

| Estado | Significado | Quién lo cambia |
|---|---|---|
| `pending_payment` | En proceso: los productos están apartados y se espera la foto de la captura de pago | `sp_order_create`, o `sp_payment_review` al rechazar un pago |
| `confirmed` | Registrado: se recibió una foto válida de la captura | `sp_payment_proof_submit` |
| `payment_review` | Estado del flujo anterior, en el que un asesor debía validar el pago. Ya no se asigna; se conserva para los pedidos antiguos | — |
| `delivered` | Pedido entregado | `sp_order_mark_delivered` |
| `cancelled` | Anulado; el stock vuelve al inventario | `sp_order_cancel` o `sp_order_expire_unpaid` |

Un pedido en `pending_payment` que no recibe su captura en el plazo configurado (`PAYMENT_EXPIRY_HOURS`, 2 horas por defecto) se cancela solo y se repone su stock.

La revisión del pago con `sp_payment_review` es opcional: se aplica a un pedido registrado que tenga una captura sin revisar. Al aprobarla se marca la captura como aprobada; al rechazarla, el pedido vuelve a `pending_payment`.

### Devolución

`requested` → `approved` o `rejected`. Solo se pueden devolver productos de pedidos `delivered` dentro del plazo (`RETURN_WINDOW_DAYS`, 7 días por defecto) y por cantidades que no superen lo comprado. Al aprobarla se puede reponer el stock. El reembolso del dinero se gestiona fuera del sistema.

### Mensajes y avisos

`inbound_events`: `received` → `done`, o `failed` tras agotar los intentos. `notifications`: `pending` → `sent`, o `failed`.

## 8. Migraciones

Las migraciones son scripts numerados que se aplican **una sola vez y en orden**. La base de datos anota cuáles ya se aplicaron en la tabla `schema_migrations`.

| Migración | Contenido |
|---|---|
| `V0001__baseline_schema` | Tablas iniciales |
| `V0002__seed_products_faqs` | 10 productos y 11 preguntas frecuentes |
| `V0003__seed_holidays_2026_2027` | Feriados de 2026 y 2027 |
| `V0004__order_payments_returns_and_messaging` | Correo del cliente, estados de pago, capturas, devoluciones y colas de mensajes y avisos |
| `V0005__remove_email` | Elimina el correo de clientes y pedidos y el canal de correo de los avisos |
| `V0006__restore_catalog_stock` | Restablece los 10 productos con el precio, la descripción y el stock del enunciado. Al stock se le descuentan las unidades reservadas por pedidos en proceso, que vuelven al inventario cuando esos pedidos vencen |

### Qué ocurre en cada despliegue

Antes de iniciar la aplicación, el contenedor hace esto:

1. Se toma un bloqueo para que dos instancias no migren a la vez.
2. Se comparan los scripts de `migrations/` con el registro de `schema_migrations` y se aplican los pendientes, en orden.
3. Se aplican las funciones y luego los procedimientos cuyo contenido cambió: se elimina la versión anterior y se crea la nueva.
4. Si se borró el archivo de una rutina, se elimina de la base de datos.
5. Se verifica que el usuario de la aplicación tenga únicamente el permiso `EXECUTE`.

Si se reinicia el contenedor sin cambios, no se aplica nada.

### Reglas

- **Una migración aplicada no se edita.** Se guarda una huella (SHA-256) de su contenido; si cambia, el arranque se detiene. Un error se corrige con una migración nueva.
- **Si una migración falla**, la aplicación no arranca y queda registrada como fallida. MySQL no deshace los cambios de estructura de tablas, por lo que lo que alcanzó a ejecutarse hay que revisarlo a mano antes de reintentar. Conviene tener una copia de la base antes de cada despliegue.
- **Las rutinas** se detectan por el contenido de su archivo, sin necesidad de una migración.

## 9. Cómo hacer un cambio

| Quiero... | Qué hago |
|---|---|
| Agregar o modificar una tabla, columna, índice o restricción | Crear una migración nueva y reflejar el mismo cambio en `schema/schema.sql` |
| Cargar o corregir datos | Crear una migración nueva |
| Cambiar una función o procedimiento | Editar su archivo en `schema/functions/` o `schema/procedures/` |
| Crear una función o procedimiento | Crear su archivo nuevo en esa carpeta. El nombre del archivo debe coincidir con el de la rutina |
| Eliminar una rutina | Borrar su archivo |

### Ejemplo: guardar una referencia de entrega en el pedido

1. Crear la migración:
   ```bash
   pnpm migrate:new add_orders_delivery_reference
   ```
   y escribir en `migrations/V0007__add_orders_delivery_reference.sql`:
   ```sql
   ALTER TABLE orders ADD COLUMN delivery_reference VARCHAR(255) NULL AFTER address;
   ```
2. Agregar la misma columna en el `CREATE TABLE orders` de `schema/schema.sql`.
3. Actualizar `procedures/sp_order_create.sql` y `procedures/sp_order_get_by_code.sql` para usarla.
4. Actualizar el adaptador `src/features/orders/adapters/outbound/mysql/mysql-order.repository.js`.
5. Ejecutar `pnpm test`.

En el siguiente despliegue se aplica primero `V0007`, después se actualizan los dos procedimientos y por último arranca la aplicación con el código nuevo, de modo que tablas, rutinas y código quedan siempre alineados.

**Despliegues sin interrupción con varias instancias:** mientras convivan instancias con el código anterior y el nuevo, un cambio incompatible se hace en dos pasos. Primero se agrega lo nuevo de forma compatible (columna opcional o con valor por defecto) y, en un despliegue posterior, se retira lo antiguo.

## 10. Comandos y pruebas

| Comando | Qué hace |
|---|---|
| `pnpm migrate` | Aplica las migraciones y rutinas pendientes |
| `pnpm migrate:status` | Muestra el estado de cada archivo: aplicado, pendiente, modificado, fallido o eliminado |
| `pnpm migrate:history [archivo]` | Muestra cuándo se aplicó cada versión de un archivo, con su huella |
| `pnpm migrate:new <nombre>` | Crea el siguiente archivo de migración vacío |
| `pnpm test` | Ejecuta todas las pruebas, incluidas las de esta base de datos |

La base de datos solo guarda la huella y la fecha de cada versión aplicada. Para ver cómo era una rutina antes, mira el historial de git.

Pruebas de esta carpeta (`tests/adapters/mysql/`):

| Prueba | Qué verifica |
|---|---|
| `schema-drift.test.js` | Que `schema.sql` produce la misma estructura que las migraciones |
| `migration-runner.test.js` | Orden de aplicación, repetición sin efectos, detección de migraciones modificadas, fallos y reintentos |
| `routines.test.js` | Comportamiento de las rutinas y que el usuario de la aplicación no puede leer tablas directamente |
| `contracts.test.js` | Que el adaptador de MySQL cumple los mismos contratos que el adaptador en memoria |
| `conversation-lock.test.js` | Que el bloqueo por conversación no se bloquea a sí mismo bajo carga |
