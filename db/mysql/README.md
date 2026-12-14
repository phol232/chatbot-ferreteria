# Base de datos MySQL

## Estructura

```
db/mysql/
  schema/
    schema.sql        esquema completo y vigente: todas las tablas, índices, FKs y CHECKs
    functions/        una función por archivo (fn_<nombre>.sql), siempre en su versión vigente
    procedures/       un procedimiento por archivo (sp_<nombre>.sql), siempre en su versión vigente
  migrations/         cambios versionados V0001__..., V0002__..., inmutables una vez aplicados
```

- **`schema/schema.sql`** es lo que se lee para entender la base de datos: muestra el estado actual completo. Un test (`tests/adapters/mysql/schema-drift.test.js`) construye una base con las migraciones y otra con este archivo, y falla si difieren en tablas, columnas, índices, FKs o CHECKs.
- **`migrations/`** es lo que se aplica en cada entorno y en orden. `V0001__baseline_schema.sql` es la foto inicial; cada cambio posterior va en una migración nueva.
- **`functions/` y `procedures/`** son la única forma en que la aplicación accede a los datos. El usuario MySQL de la app solo tiene permiso `EXECUTE`.

## Cómo se aplica (`pnpm migrate`, y solo en cada arranque del contenedor)

1. Se toma `GET_LOCK('schema_migrations')` para que dos réplicas no migren a la vez.
2. Se aplican las migraciones pendientes en orden de versión. Si una ya aplicada cambió (checksum distinto), el proceso aborta.
3. Se aplican las funciones y luego los procedimientos cuyo contenido cambió (`DROP ... IF EXISTS` + `CREATE`).
4. Las rutinas cuyo archivo se borró del repo se eliminan de la base.
5. Cada aplicación queda en `schema_migrations` con script, checksum, fecha, duración y resultado.

Comandos:
- `pnpm migrate`: aplica lo pendiente.
- `pnpm migrate:status`: estado de cada archivo (`applied`, `pending`, `changed`, `failed`, `checksum-mismatch`, `removed`).
- `pnpm migrate:history [script]`: todas las versiones aplicadas de un archivo.
- `pnpm migrate:new <nombre>`: crea la siguiente migración vacía.

## Versiones de funciones y procedimientos

Cada archivo de `functions/` o `procedures/` contiene siempre la versión vigente de su rutina. Para cambiar una:
1. Se edita el archivo.
2. En el siguiente deploy su checksum cambia y se reaplica sola.
3. La versión anterior queda en git (el diff exacto) y en `schema_migrations` (cuándo se aplicó cada checksum).

No se crean archivos `sp_x_v2.sql`: el versionado lo dan git y el historial, igual que con el resto del código.

## Ejemplo: agregar una columna que usa un procedimiento

Caso: guardar una referencia de entrega en el pedido. Todo va en **un mismo commit**:

1. `pnpm migrate:new add_orders_delivery_reference`, que crea `migrations/V0004__add_orders_delivery_reference.sql`:
   ```sql
   ALTER TABLE orders ADD COLUMN delivery_reference VARCHAR(255) NULL AFTER address;
   ```
2. Agregar la misma columna en `schema/schema.sql`, dentro del `CREATE TABLE orders`.
3. Actualizar `procedures/sp_order_create.sql` (nuevo parámetro y columna en el `INSERT`) y `procedures/sp_order_get_by_code.sql` (columna en el `SELECT`).
4. Actualizar el adaptador `mysql-order.repository.js` que llama a esos procedimientos.
5. `pnpm test`: el test de drift confirma que `schema.sql` coincide con las migraciones, y las suites de contrato confirman el adaptador.

En el deploy, el contenedor primero aplica `V0004`, luego reaplica los dos procedimientos y recién después arranca la app con el código nuevo, así que esquema, rutinas y código quedan siempre alineados.

**Varias réplicas en producción (cambio sin cortes):** si hay réplicas con el código viejo corriendo mientras se despliega, un cambio de firma de un procedimiento se hace en dos pasos (expand/contract):
1. Primero se agrega el parámetro o la columna de forma compatible (columna `NULL` o con `DEFAULT`, y un procedimiento nuevo o que acepta ambos casos).
2. En un deploy posterior se retira lo viejo.

## Tablas e índices

| Tabla | Para qué | Índices |
|---|---|---|
| `customers` | Cliente por canal (Messenger o API) y sus datos de contacto | PK `id`, único `(channel, external_id)`, `phone` |
| `products` | Catálogo con precio y stock | PK `id`, único `sku`, `(active, name)`, FULLTEXT `(name, description)` |
| `conversations` | Una por cliente, con el estado JSON (borrador del pedido, datos conocidos) | PK `id`, único `customer_id`, `last_activity_at` |
| `messages` | Historial completo: usuario, asistente y tools | PK `id`, `(conversation_id, created_at, id)`, `tool_name` |
| `orders` | Cabecera del pedido con snapshot de los datos de contacto | PK `id`, único `code`, `(customer_id, created_at)`, `(status, created_at)` |
| `order_items` | Ítems con precio unitario congelado | PK `(order_id, product_id)`, `product_id` |
| `faqs` | Preguntas frecuentes, fuente de verdad que se vectoriza | PK `id`, `(active, category)`, FULLTEXT `(question, answer)` |
| `processed_events` | Idempotencia del webhook de Meta | PK `mid`, `received_at` |
| `pending_questions` | Consultas sin respuesta, para que un operador las atienda | PK `id`, `(status, created_at)`, `conversation_id`, `customer_id` |
| `holidays` | Feriados de Perú para el horario de atención | PK `holiday_date` |

Los índices FULLTEXT respaldan la búsqueda (`sp_products_search`, `sp_faqs_search`) cuando Qdrant no está disponible.

## Rutinas

| Funciones | Procedimientos |
|---|---|
| `fn_is_first_contact`, `fn_generate_order_code`, `fn_order_total`, `fn_is_business_open`, `fn_next_business_opening`, `fn_conversation_lock`, `fn_conversation_unlock` | `sp_customer_upsert`, `sp_customer_update_contact`, `sp_conversation_get_or_create`, `sp_conversation_set_state`, `sp_message_insert`, `sp_messages_recent`, `sp_conversation_messages_by_external`, `sp_products_list_active`, `sp_products_search`, `sp_product_check_availability`, `sp_order_create`, `sp_order_get_by_code`, `sp_order_by_customer_latest`, `sp_faqs_list`, `sp_faqs_search`, `sp_event_mark_processed`, `sp_pending_question_insert`, `sp_pending_questions_list` |
