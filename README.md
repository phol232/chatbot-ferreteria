# Chatbot de atención al cliente para ferretería

Asistente conversacional para Messenger que atiende a los clientes de una ferretería: responde preguntas frecuentes, consulta el catálogo y el stock, arma pedidos de varios productos, registra el pago mediante una captura de pantalla y gestiona cancelaciones y devoluciones.

Este repositorio reúne el código fuente, el esquema de la base de datos, las pruebas automatizadas y la documentación técnica del sistema. Está desarrollado con Node.js 26 y Express 5, emplea la Responses API de OpenAI como modelo de lenguaje, MySQL 8.4 como base de datos relacional y Qdrant como base de datos vectorial.

## Prueba del asistente en Messenger

**Enlace de prueba:** https://www.facebook.com/profile.php?id=61597400439360

El asistente se encuentra desplegado y conectado a la página de Facebook **Ferreteria Mineral**. Para probarlo, se debe abrir el enlace anterior y pulsar el botón **Message**, o escribirle a la página desde la aplicación de Messenger. El primer mensaje inicia la conversación con el saludo del asistente.

![Página de Facebook Ferreteria Mineral con el botón Message](docs/img/pagina-messenger.png)

Ejemplos de mensajes para la prueba: «¿Qué productos venden?», «¿Atienden los domingos?», «Quiero 2 bolsas de cemento y una cinta métrica» o «¿Tienen tubos de PVC?» (producto fuera del catálogo).

## Contenido

1. [Alcance funcional](#1-alcance-funcional)
2. [Tecnologías](#2-tecnologías)
3. [Arquitectura](#3-arquitectura)
4. [Flujo de comunicación](#4-flujo-de-comunicación)
5. [Agente conversacional](#5-agente-conversacional)
6. [Base de conocimiento vectorial](#6-base-de-conocimiento-vectorial)
7. [Base de datos relacional](#7-base-de-datos-relacional)
8. [Pedidos, pagos y devoluciones](#8-pedidos-pagos-y-devoluciones)
9. [API HTTP](#9-api-http)
10. [Manejo de errores](#10-manejo-de-errores)
11. [Seguridad](#11-seguridad)
12. [Escalabilidad y tolerancia a fallos](#12-escalabilidad-y-tolerancia-a-fallos)
13. [Estructura del proyecto](#13-estructura-del-proyecto)
14. [Configuración](#14-configuración)
15. [Ejecución local](#15-ejecución-local)
16. [Pruebas y evaluación del prompt](#16-pruebas-y-evaluación-del-prompt)
17. [Despliegue e integración con Messenger](#17-despliegue-e-integración-con-messenger)
18. [Documentación adicional](#18-documentación-adicional)

---

## 1. Alcance funcional

| Capacidad | Descripción |
|---|---|
| Saludo inicial | En el primer contacto responde "Hola, ¿en qué puedo ayudarte hoy?" |
| Preguntas frecuentes | Responde sobre productos, servicios y horarios usando únicamente la información registrada |
| Sin información | Si no dispone del dato, responde que lo consultará y deja la consulta registrada para su seguimiento |
| Catálogo y stock | Verifica disponibilidad y precio antes de ofrecer un producto. Para cualquier artículo fuera del catálogo indica que no hay stock |
| Pedidos de varios productos | Acumula los productos, presenta el resumen con el total, solicita nombre completo, celular y dirección, y pide confirmación |
| Pago | Reserva el stock, deja el pedido en proceso y solicita una foto de la captura del pago. Al recibir una foto válida (JPG, PNG o WEBP) el pedido queda registrado. Si no llega en 2 horas, se cancela automáticamente |
| Detalle del pedido | Al registrarse el pedido, muestra en el mismo chat el código, los productos, el total y los datos de entrega. No se envían correos ni mensajes por otros canales |
| Cancelaciones | Permite cancelar un pedido que aún no fue entregado y repone el stock |
| Devoluciones | Gestiona devoluciones de pedidos entregados dentro del plazo configurado |
| Horario de atención | Lunes a sábado de 8:00 a 18:00, hora de Lima, sin feriados. Los pedidos fuera de horario se reciben y se atienden en el siguiente horario hábil |
| Historial | Guarda cada mensaje, las herramientas invocadas y los datos del cliente |

## 2. Tecnologías

| Componente | Tecnología |
|---|---|
| Entorno de ejecución | Node.js 26 (ESM), pnpm 10 |
| API | Express 5, Helmet, express-rate-limit, Zod |
| Modelo de lenguaje | OpenAI Responses API con herramientas de esquema estricto (`gpt-6-luna`) |
| Embeddings | OpenAI `text-embedding-3-small` (1536 dimensiones) |
| Base de datos relacional | MySQL 8.4 con funciones y procedimientos almacenados |
| Base de datos vectorial | Qdrant |
| Canal | Messenger (Meta Graph API) |
| Registros | Pino, con datos personales ocultos |
| Pruebas | `node:test` y Supertest |
| Contenedores | Docker y Docker Compose |

## 3. Arquitectura

El proyecto sigue una **arquitectura hexagonal** (puertos y adaptadores) organizada por funcionalidades. El dominio y los casos de uso no conocen ninguna tecnología externa: dependen de puertos (contratos) que implementan los adaptadores.

```mermaid
flowchart LR
    cliente([Cliente]) -->|mensaje o captura| messenger[Messenger / Meta]
    messenger -->|webhook firmado| api
    operador([Personal de la tienda]) -->|API con clave| api

    subgraph api[API Node.js - Express]
        direction TB
        entrada[Adaptadores de entrada<br/>HTTP, webhook, trabajos] --> app[Casos de uso<br/>y agente conversacional]
        app --> dominio[Dominio]
        app --> salida[Adaptadores de salida]
    end

    salida --> mysql[(MySQL<br/>datos y colas)]
    salida --> qdrant[(Qdrant<br/>vectores)]
    salida --> openai[OpenAI<br/>modelo y embeddings]
    salida --> graph[Graph API<br/>respuestas]
```

### Reglas de dependencia

- `domain/` y `application/` no importan Express, MySQL, OpenAI, Qdrant, Pino ni ningún adaptador. Una prueba automática (`tests/domain/architecture.test.js`) verifica esta regla.
- Cada dependencia externa se define como un **puerto** y existe un adaptador por tecnología. Para las pruebas hay adaptadores en memoria que cumplen los mismos contratos que los reales (`tests/contracts/`).
- Un módulo solo puede depender de la capa `domain/` de otro módulo. Los casos de uso y los adaptadores de otro módulo se reciben por inyección desde la composición, nunca mediante importación directa. La misma prueba de arquitectura verifica esta regla.
- El ensamblado de dependencias ocurre en un único lugar: `src/composition/`.

### Capas

| Capa | Responsabilidad |
|---|---|
| `domain` | Entidades y reglas de negocio puras: pedidos, dinero, estado de la conversación, clientes |
| `application` | Casos de uso, agente, herramientas y puertos |
| `adapters/inbound` | HTTP, webhook de Messenger y trabajos en segundo plano |
| `adapters/outbound` | MySQL, Qdrant, OpenAI y Graph API |
| `composition` y `main` | Configuración, ensamblado y arranque |

## 4. Flujo de comunicación

### 4.1 Mensaje recibido desde Messenger

```mermaid
sequenceDiagram
    autonumber
    participant C as Cliente
    participant M as Meta
    participant W as Webhook
    participant DB as MySQL
    participant T as Trabajador
    participant A as Agente
    participant O as OpenAI
    participant Q as Qdrant

    C->>M: Escribe o envía una captura
    M->>W: POST /webhook (firma HMAC)
    W->>W: Valida la firma con APP_SECRET
    W->>DB: Guarda el evento en inbound_events
    W-->>M: 200 OK
    T->>DB: Toma el evento pendiente
    T->>DB: Bloquea la conversación
    T->>A: Procesa el mensaje con el historial
    loop Hasta AGENT_MAX_ITERATIONS
        A->>O: Mensaje, instrucciones y herramientas
        O-->>A: Respuesta o llamada a herramienta
        A->>Q: search_knowledge (si corresponde)
        A->>DB: Catálogo, pedidos, cliente (si corresponde)
    end
    A->>DB: Guarda mensajes y respuesta
    T->>M: Envía la respuesta por Graph API
    T->>DB: Marca el evento como completado
    M-->>C: Respuesta
```

1. **Recepción.** Meta envía el evento firmado. El webhook valida la firma `x-hub-signature-256` con `APP_SECRET`.
2. **Bandeja de entrada.** El evento se guarda en `inbound_events` antes de responder `200` a Meta. Si el servidor se cae, el mensaje no se pierde.
3. **Procesamiento.** Un trabajador toma el evento y obtiene un bloqueo por conversación, de modo que los mensajes de un mismo cliente se atienden de uno en uno.
4. **Agente.** Se carga el historial reciente y se ejecuta el ciclo del modelo con herramientas hasta obtener una respuesta final.
5. **Respuesta.** La respuesta se guarda y se envía por la Graph API. Si el envío falla, se reintenta sin volver a invocar al modelo.
6. **Capturas de pago.** Si el mensaje contiene una imagen, se descarga y se convierte a base64 antes de pasar al caso de uso del pedido.

### 4.2 Mensaje recibido por la API

`POST /api/v1/chat` ejecuta el mismo caso de uso (`ProcessIncomingMessage`) de forma síncrona y devuelve la respuesta en el cuerpo. Este endpoint permite verificar el funcionamiento del asistente sin depender de Messenger.

## 5. Agente conversacional

El comportamiento del asistente se define en un único prompt de sistema (`src/features/conversation/application/agent/prompts/system.md`) y un conjunto de herramientas. El modelo elige qué herramienta invocar; el código valida cada llamada.

### Herramientas

| Herramienta | Función |
|---|---|
| `search_knowledge` | Busca por significado en preguntas frecuentes y productos |
| `list_catalog` | Lista el catálogo completo con precios y stock |
| `check_product_availability` | Verifica stock de uno o varios productos |
| `set_order_items` | Define los productos y cantidades del pedido en armado |
| `clear_order` | Descarta el pedido en armado |
| `save_customer_details` | Guarda nombre, celular y dirección |
| `create_order` | Reserva el stock una vez confirmado el resumen |
| `get_my_orders` | Consulta el estado de los pedidos del cliente |
| `cancel_order` | Cancela un pedido no entregado |
| `request_return` | Registra una devolución |
| `register_unanswered_question` | Guarda una consulta que el asistente no pudo responder |

### Criterios de diseño

- **Decisión autónoma.** El modelo no recibe el catálogo ni las preguntas frecuentes en el prompt: las consulta cuando las necesita.
- **Esquemas estrictos.** Los parámetros de cada herramienta se definen con Zod y se exponen al modelo con `strict: true`. Los argumentos se validan de nuevo antes de ejecutarse.
- **Reglas en el código, no solo en el prompt.** El stock, los precios, los totales, el plazo de devolución y el orden del flujo de pago los controla el código y la base de datos. El modelo no puede eludir dichas reglas.
- **Límite de iteraciones.** El ciclo de herramientas se corta en `AGENT_MAX_ITERATIONS` para evitar bucles.
- **Protección ante instrucciones maliciosas.** El prompt trata el contenido del cliente como datos. Un escenario de evaluación comprueba que no se revelen las instrucciones internas.

## 6. Base de conocimiento vectorial

Qdrant almacena el **significado** de las preguntas frecuentes y de los productos, no pedidos ni datos de clientes.

| Dato | Detalle |
|---|---|
| Colección | `ferreteria_knowledge` |
| Contenido | 11 preguntas frecuentes y 10 productos |
| Vector | 1536 dimensiones, distancia coseno |
| Carga útil | Tipo (`faq` o `product`), identificador de origen, huella del contenido y texto |
| Filtro | Índice por `type` para buscar solo preguntas o solo productos |

**Por qué un almacén vectorial.** Permite que "¿abren los domingos?" encuentre "¿Atienden los domingos o feriados?", o que "wincha" encuentre "Cinta Métrica de 5 metros", lo cual una búsqueda textual convencional no resuelve.

**Sincronización.** Al arrancar, `scripts/sync-knowledge.js` compara la huella (`content_hash`) de cada registro de MySQL con la guardada en Qdrant y recalcula solo los embeddings que cambiaron. Un cambio en el catálogo se refleja en la búsqueda sin intervención manual y sin costos innecesarios.

**Umbrales.** `KNOWLEDGE_SCORE_THRESHOLD` y `PRODUCT_SCORE_THRESHOLD` definen la similitud mínima para considerar un resultado válido. Si ningún resultado la alcanza, el asistente informa que no dispone de la información.

**Degradación.** Si Qdrant no está disponible, la búsqueda recurre automáticamente a los índices FULLTEXT de MySQL y el servicio continúa operando.

## 7. Base de datos relacional

MySQL guarda clientes, conversaciones, historial, catálogo, pedidos, pagos, devoluciones y las colas de mensajes y avisos. La aplicación accede a los datos **solo mediante funciones y procedimientos almacenados**, con un usuario que únicamente tiene permiso `EXECUTE`.

Las migraciones se aplican de forma automática al iniciar el contenedor.

Documentación completa del modelo, tablas, índices, reglas de consistencia y proceso de migraciones: **[`db/mysql/README.md`](db/mysql/README.md)**.

## 8. Pedidos, pagos y devoluciones

### Flujo del pedido

```mermaid
flowchart LR
    A[Resumen confirmado] --> B[En proceso<br/>stock reservado]
    B -->|foto válida de la captura| D[Registrado]
    B -->|PDF u otro archivo| B
    B -->|vencen las 2 horas o cancela| X[Cancelado]
    D -->|revisión: pago rechazado| B
    D --> E[Entregado]
    D -->|cancela el personal| X
```

1. El cliente confirma el resumen. `create_order` reserva el stock y deja el pedido **en proceso**: aún no se comunica un código. El asistente solicita la foto de la captura e informa que, si no la recibe en el plazo, el pedido se cancelará automáticamente.
2. El archivo recibido se valida por su contenido real, no por su nombre ni su extensión: solo se aceptan fotos JPG, PNG o WEBP de hasta 5 MB. Un PDF u otro formato se rechaza con un mensaje que pide enviar la captura como imagen.
3. Con una foto válida, el pedido queda **registrado** sin intervención de un asesor: se asigna el código `PED-AAMMDD-XXXX` y el asistente muestra en el chat el detalle completo: productos, total, nombre, celular y dirección de entrega.
4. De forma opcional, el personal puede revisar el pago con `POST /api/v1/orders/:code/payment-review`. Si lo rechaza, el pedido vuelve a estar en proceso y el cliente recibe un aviso para enviar una nueva captura.
5. Un pedido en proceso sin captura se cancela automáticamente tras `PAYMENT_EXPIRY_HOURS` (2 horas por defecto) y el stock vuelve al inventario. La verificación se ejecuta cada minuto.

> **Alcance de la verificación del pago.** En la versión actual, la validación de la captura es únicamente de formato. El sistema acepta cualquier fotografía en un formato admitido y no analiza su contenido: no comprueba que la imagen corresponda a un comprobante de pago, ni el monto, la fecha, el destinatario o el número de operación. La captura se conserva asociada al pedido para que el personal pueda contrastarla con los movimientos de la cuenta y, de ser necesario, rechazar el pago mediante la revisión descrita en el paso 4. La verificación automática del comprobante queda planteada como una mejora futura.

La creación del pedido es **idempotente**: cada borrador tiene un identificador único (`draft_id`), por lo que repetir la confirmación o reintentar tras un fallo parcial no genera pedidos duplicados. El stock se descuenta con una actualización condicionada dentro de una transacción.

### Devoluciones

Solo pueden devolverse productos de pedidos entregados, dentro de `RETURN_WINDOW_DAYS` (7 días por defecto) y por cantidades que no excedan lo comprado. El personal las resuelve con `POST /api/v1/returns/:code/resolution`. El reembolso del dinero se gestiona fuera del sistema.

## 9. API HTTP

Base: `/api/v1`. Todas las rutas requieren la cabecera `x-api-key` y están limitadas a `RATE_LIMIT_PER_MINUTE` solicitudes por minuto. Los cuerpos y parámetros se validan con Zod.

### Conversación

| Método y ruta | Descripción |
|---|---|
| `POST /api/v1/chat` | Procesa un mensaje y devuelve la respuesta |
| `GET /api/v1/conversations/:userId/messages` | Historial de un usuario (`channel`, `limit`) |

Cuerpo de `POST /api/v1/chat`:

```json
{ "userId": "cliente-001", "message": "Necesito 2 bolsas de cemento" }
```

También acepta `imageBase64` (hasta 7 MB) para enviar una captura de pago. Debe incluir `message`, `imageBase64` o ambos.

### Pedidos y pagos

| Método y ruta | Descripción |
|---|---|
| `GET /api/v1/orders/:code` | Detalle de un pedido |
| `GET /api/v1/orders/:code/payment-proof` | Última captura de pago recibida |
| `POST /api/v1/orders/:code/payment-review` | Revisión opcional del pago de un pedido registrado |
| `POST /api/v1/orders/:code/delivery` | Marca el pedido como entregado |
| `POST /api/v1/orders/:code/cancellation` | Cancela el pedido |

### Devoluciones y consultas

| Método y ruta | Descripción |
|---|---|
| `GET /api/v1/returns` | Lista de devoluciones |
| `POST /api/v1/returns/:code/resolution` | Aprueba o rechaza una devolución |
| `GET /api/v1/pending-questions` | Consultas que el asistente no pudo responder (`status`, `limit`) |

### Messenger y salud

| Método y ruta | Descripción |
|---|---|
| `GET /webhook` | Verificación del webhook con `VERIFY_TOKEN` |
| `POST /webhook` | Recepción de eventos firmados por Meta |
| `GET /health` | La aplicación está en ejecución |
| `GET /ready` | MySQL y Qdrant responden (`200` o `503`) |
| `GET /privacy.html` | Política de privacidad |

## 10. Manejo de errores

- Todas las respuestas de error tienen la misma forma y un mensaje en español:

  ```json
  { "error": { "code": "VALIDATION_ERROR", "message": "…", "requestId": "…" } }
  ```

- Los errores esperados (validación, clave inválida, recurso inexistente, regla de negocio) son `AppError` con código y estado HTTP propios.
- Los errores de servicios externos (OpenAI, Qdrant, Graph API) se encapsulan como `ExternalServiceError`. El cliente recibe un mensaje genérico y el detalle queda solo en el registro.
- Los errores inesperados devuelven `500` sin exponer trazas.
- Cada solicitud recibe un `requestId` que aparece en la respuesta y en los registros.
- Los errores de reglas de negocio de MySQL se traducen a códigos y mensajes en español.
- Si el procesamiento de un mensaje de Messenger falla (por ejemplo, porque el modelo no está disponible), el mensaje no se pierde: permanece en la bandeja de entrada y se reintenta hasta 5 veces con una espera creciente.

## 11. Seguridad

| Medida | Detalle |
|---|---|
| Autenticación de la API | Cabecera `x-api-key`, comparada en tiempo constante |
| Firma del webhook | Validación HMAC SHA-256 con `APP_SECRET` sobre el cuerpo sin modificar |
| Mínimo privilegio en la base de datos | El usuario de la aplicación solo ejecuta rutinas. No puede leer ni modificar tablas |
| Cabeceras HTTP | Helmet |
| Límite de tasa | `express-rate-limit` en toda la API |
| Límites de tamaño | 8 MB en `/chat`, 256 KB en el webhook, 2000 caracteres por mensaje |
| Validación de entradas | Zod en todos los puntos de entrada |
| Inyección de instrucciones | El prompt trata el texto del usuario como datos y hay un escenario de evaluación específico |
| Datos personales en registros | Pino oculta teléfono, dirección, nombre y credenciales |
| Secretos | Solo por variables de entorno. `.env` está excluido de git |
| Contenedor | Se ejecuta con el usuario `node`, sin privilegios de administrador |
| Capturas de pago | Se valida el formato por los bytes del archivo (solo JPG, PNG o WEBP, hasta 5 MB) y se calcula su huella SHA-256 para impedir usar la misma imagen en dos pedidos |

## 12. Escalabilidad y tolerancia a fallos

| Aspecto | Solución |
|---|---|
| Varias instancias | La aplicación no guarda estado en memoria: conversaciones, colas y bloqueos viven en MySQL |
| Orden por cliente | Bloqueo de MySQL por conversación; clientes distintos se procesan en paralelo |
| Pérdida de mensajes | Bandeja de entrada persistente con reintentos y espera creciente |
| Trabajo duplicado | Las colas se reclaman con `FOR UPDATE SKIP LOCKED`: dos instancias nunca toman el mismo elemento |
| Avisos por Messenger | Bandeja de salida transaccional: el aviso se guarda junto con el cambio que lo origina y se reintenta si falla |
| Pedidos duplicados | Creación idempotente por `draft_id` |
| Conexiones | Pool de conexiones de MySQL y pool independiente para los bloqueos de conversación, configurables |
| Qdrant caído | Búsqueda alternativa por texto completo en MySQL |
| Costos | Embeddings recalculados solo si cambia el contenido; modelo económico para el agente |
| Cierre ordenado | Al recibir la señal de parada se termina el trabajo en curso antes de cerrar |
| Migraciones | Se aplican una sola vez y con bloqueo, aun con varias instancias arrancando a la vez |

Líneas de evolución ante una mayor carga: separar los trabajadores de la bandeja en procesos propios, usar un clúster de Qdrant y sustituir el sondeo de las colas por un broker de mensajes.

## 13. Estructura del proyecto

```
.
├── src/
│   ├── main/                  Configuración, aplicación Express y arranque
│   ├── composition/           Ensamblado de dependencias (único lugar que conoce las implementaciones)
│   ├── shared/                Errores, validación, dinero, pool de MySQL, middlewares y trabajos periódicos
│   └── features/
│       ├── conversation/      Agente, herramientas, prompt, estado de la conversación y API de chat
│       ├── catalog/           Productos y disponibilidad
│       ├── knowledge/         Búsqueda vectorial, sincronización y consultas sin respuesta
│       ├── customers/         Datos de contacto
│       ├── orders/            Pedidos, capturas de pago y revisión
│       ├── returns/           Devoluciones
│       ├── notifications/     Avisos pendientes por Messenger
│       ├── channels/messenger Webhook, bandeja de entrada y Graph API
│       └── health/            /health y /ready
├── db/mysql/                  Esquema, funciones, procedimientos y migraciones
├── scripts/                   migrate, sync-knowledge y configuración del perfil de Messenger
├── tests/                     Pruebas unitarias, de contrato, de adaptadores, de punta a punta y evaluaciones
├── docker/                    Dockerfile y script de arranque
├── docs/                      Guías adicionales
├── public/                    Política de privacidad
├── docker-compose.yml         Entorno local: MySQL, Qdrant y API
└── docker-compose.dokploy.yml Despliegue en producción
```

Cada funcionalidad contiene las carpetas `domain/`, `application/` y `adapters/` (con `inbound/` y `outbound/`).

**Justificación.** Agrupar por funcionalidad y no por tipo de archivo mantiene juntos todos los cambios de un mismo caso de uso. Dentro de cada funcionalidad, las carpetas `domain`, `application` y `adapters` hacen visible la dirección de las dependencias, y reemplazar una tecnología (por ejemplo, Qdrant por otro almacén vectorial) solo toca su adaptador.

## 14. Configuración

Toda la configuración se carga por variables de entorno y se valida al arrancar. Plantilla: [`.env.example`](.env.example).

| Variable | Descripción |
|---|---|
| `PORT`, `NODE_ENV`, `LOG_LEVEL` | Puerto, entorno y nivel de registros |
| `TRUST_PROXY_HOPS` | Número de proxies de confianza delante de la API |
| `RATE_LIMIT_PER_MINUTE` | Solicitudes por minuto permitidas en `/api/v1` |
| `API_KEY` | Clave de la API de administración y pruebas |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE` | Conexión a MySQL |
| `MYSQL_USER`, `MYSQL_PASSWORD` | Usuario de la aplicación (solo `EXECUTE`) |
| `MYSQL_MIGRATION_USER`, `MYSQL_MIGRATION_PASSWORD` | Usuario administrador para migraciones |
| `MYSQL_POOL_SIZE`, `MYSQL_LOCK_POOL_SIZE`, `MYSQL_MAX_CONNECTIONS` | Tamaños de los pools y del servidor |
| `QDRANT_URL`, `QDRANT_API_KEY`, `QDRANT_COLLECTION` | Conexión a Qdrant |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Acceso y modelo del agente |
| `OPENAI_EMBEDDING_MODEL`, `OPENAI_EMBEDDING_DIMENSIONS` | Modelo y dimensiones de los embeddings |
| `PAGE_ACCESS_TOKEN`, `APP_SECRET`, `VERIFY_TOKEN`, `GRAPH_API_VERSION` | Integración con Messenger |
| `HISTORY_LIMIT` | Mensajes del historial enviados al modelo |
| `KNOWLEDGE_SCORE_THRESHOLD`, `PRODUCT_SCORE_THRESHOLD` | Similitud mínima de las búsquedas vectoriales |
| `AGENT_MAX_ITERATIONS` | Máximo de rondas de herramientas por mensaje |
| `TZ_BUSINESS` | Zona horaria del negocio (`America/Lima`) |
| `PAYMENT_INSTRUCTIONS` | Indicaciones de pago, por ejemplo `realiza tu pago por Yape al 900000000` |
| `PAYMENT_EXPIRY_HOURS`, `RETURN_WINDOW_DAYS` | Plazo para pagar y plazo de devolución |

## 15. Ejecución local

### 15.1 Instalar los requisitos

Se necesitan **Node.js 26**, **pnpm 10** y **Git**, más **MySQL 8.4** y **Qdrant**. Estos dos últimos pueden ejecutarse mediante Docker, que es la alternativa recomendada, o instalarse directamente en el equipo (véase [15.2](#152-mysql-y-qdrant-sin-docker)). Para verificar el software ya instalado:

```bash
node --version      # debe mostrar v26.x
pnpm --version      # debe mostrar 10.x
docker --version    # solo si se utilizará Docker
git --version
```

**Node.js 26**

| Sistema | Instalación |
|---|---|
| macOS | `brew install node@26` o el instalador de [nodejs.org](https://nodejs.org) |
| Linux | Con [nvm](https://github.com/nvm-sh/nvm): `nvm install 26 && nvm use 26` |
| Windows | Instalador de [nodejs.org](https://nodejs.org) o `winget install OpenJS.NodeJS` (elegir la versión 26) |

**pnpm 10** (una vez instalado Node.js):

```bash
npm install --global pnpm@10
```

**Docker** (opcional)

| Sistema | Instalación |
|---|---|
| macOS y Windows | [Docker Desktop](https://www.docker.com/products/docker-desktop/). Debe iniciarse y esperarse a que indique que está en ejecución |
| Linux | [Docker Engine](https://docs.docker.com/engine/install/) con el plugin Compose |

El comando `docker compose version` debe mostrar la versión instalada. En Windows, Docker Desktop requiere WSL 2, que el propio instalador indica cómo habilitar.

**Credenciales.** La ejecución del asistente requiere una clave de API de OpenAI (`OPENAI_API_KEY`). Las credenciales de Messenger son opcionales en un entorno local: sin ellas, el webhook permanece deshabilitado. El resto de la funcionalidad puede verificarse mediante `POST /api/v1/chat`.

### 15.2 MySQL y Qdrant sin Docker

Si no se dispone de Docker, ambos servicios pueden instalarse directamente en el equipo. El comando `pnpm migrate` crea la base de datos y el usuario de la aplicación; para ello solo requiere una cuenta administradora de MySQL.

**MySQL 8.4**

| Sistema | Instalación |
|---|---|
| macOS | `brew install mysql@8.4` y `brew services start mysql@8.4` |
| Windows | [MySQL Installer](https://dev.mysql.com/downloads/installer/): elegir la versión 8.4 LTS y definir la contraseña de `root` |
| Linux | Repositorio oficial: [MySQL APT/YUM](https://dev.mysql.com/doc/refman/8.4/en/linux-installation.html). Después, `sudo systemctl start mysql` |

Si la cuenta `root` no tiene contraseña (caso habitual de la instalación con Homebrew en macOS), debe definirse una:

```bash
mysql -uroot -e "ALTER USER 'root'@'localhost' IDENTIFIED BY 'una-contraseña';"
```

En `.env`: `MYSQL_HOST=127.0.0.1`, `MYSQL_PORT=3306`, `MYSQL_MIGRATION_USER=root` y `MYSQL_MIGRATION_PASSWORD=una-contraseña`. `MYSQL_USER` y `MYSQL_PASSWORD` admiten cualquier valor: `pnpm migrate` crea ese usuario con permiso exclusivo de ejecución. También es válido cualquier servidor MySQL 8.4 sobre el que se disponga de acceso administrativo.

**Qdrant.** Se dispone de dos alternativas:

| Opción | Cómo |
|---|---|
| Qdrant Cloud (servicio administrado) | Crear un clúster gratuito en [cloud.qdrant.io](https://cloud.qdrant.io) y registrar en `.env` su dirección en `QDRANT_URL` y su clave en `QDRANT_API_KEY` |
| Instalación local | Descargar el binario correspondiente al sistema operativo desde las [versiones de Qdrant](https://github.com/qdrant/qdrant/releases), descomprimirlo y ejecutarlo. Atiende en `http://127.0.0.1:6333`, valor por defecto de `QDRANT_URL`; `QDRANT_API_KEY` debe quedar vacío |

Verificación de ambos servicios:

```bash
curl http://127.0.0.1:6333/healthz
mysql -uroot -p -e "SELECT VERSION();"
```

### 15.3 Puesta en marcha

```bash
cp .env.example .env
# completar OPENAI_API_KEY, API_KEY y las contraseñas de MySQL en .env

docker compose up -d --wait mysql qdrant   # omitir si MySQL y Qdrant se instalaron sin Docker
pnpm install
pnpm migrate
pnpm sync:knowledge
pnpm dev
```

Verificación de la aplicación:

```bash
curl http://localhost:3000/ready

curl -X POST http://localhost:3000/api/v1/chat \
  -H "x-api-key: <API_KEY>" \
  -H "content-type: application/json" \
  -d '{"userId":"prueba-1","message":"Hola"}'
```

### Scripts

| Comando | Descripción |
|---|---|
| `pnpm dev` | Servidor con recarga automática |
| `pnpm start` | Servidor en modo producción |
| `pnpm migrate`, `migrate:status`, `migrate:history`, `migrate:new` | Migraciones (ver [`db/mysql/README.md`](db/mysql/README.md)) |
| `pnpm sync:knowledge` | Sincroniza la base vectorial con el catálogo y las preguntas frecuentes |
| `pnpm messenger:profile` | Configura el botón "Empezar" y el saludo de Messenger |
| `pnpm test` | Todas las pruebas |
| `pnpm test:unit` | Pruebas que no requieren base de datos |
| `pnpm eval` | Evaluación del prompt con el modelo real |
| `pnpm lint` | ESLint |

## 16. Pruebas y evaluación del prompt

| Tipo | Ubicación | Qué cubre |
|---|---|---|
| Dominio | `tests/domain/` | Dinero, pedidos, estado de conversación y reglas de arquitectura |
| Casos de uso | `tests/use-cases/` | Agente, conocimiento, pagos y procesamiento de mensajes con dobles en memoria |
| Contratos | `tests/contracts/` | Los adaptadores reales y los de memoria cumplen el mismo contrato |
| Adaptadores | `tests/adapters/` | HTTP, webhook, MySQL, Qdrant, OpenAI y Graph API |
| Punta a punta | `tests/e2e/` | Flujos completos de conversación con MySQL real |
| Evaluación del prompt | `tests/evals/` | 20 escenarios contra el modelo real |

Las pruebas que usan MySQL requieren MySQL y Qdrant en marcha (con `docker compose` o instalados en el equipo) y las variables `MYSQL_PASSWORD` y `MYSQL_MIGRATION_PASSWORD` en el entorno. `.env.test` aporta el resto.

**Escenarios de evaluación.** Verifican el comportamiento del asistente frente al modelo real, entre otros: saludo, preguntas frecuentes, consultas sin información, productos fuera del catálogo, pedido completo, faltantes de stock, pedidos fuera de horario, mensajes mezclados, intentos de inyección de instrucciones, nombres coloquiales de productos, métodos de pago no admitidos, cancelaciones y devoluciones.

## 17. Despliegue e integración con Messenger

La imagen de Docker aplica las migraciones, sincroniza la base de conocimiento, configura el perfil de Messenger e inicia el servidor, en ese orden. Si falla la sincronización o el perfil, el servidor arranca igualmente con una advertencia.

Guía paso a paso del despliegue en producción, variables de entorno, dominio y configuración del webhook en Meta: **[`docs/despliegue.md`](docs/despliegue.md)**.

Para Messenger se necesita una app de Meta con el caso de uso de Messenger, el webhook suscrito a `messages` y `messaging_postbacks`, y una página vinculada. Mientras la aplicación se encuentre en modo de desarrollo, solo responde a las cuentas que tengan un rol asignado en ella.

La política de privacidad se sirve en `/privacy.html`.

## 18. Documentación adicional

| Documento | Contenido |
|---|---|
| [`docs/Flujo_Chatbot.pdf`](docs/Flujo_Chatbot.pdf) | Anexo técnico del examen: arquitectura, flujo de comunicación, base de datos, API, prompting e integración con Messenger |
| [`db/mysql/README.md`](db/mysql/README.md) | Modelo de datos, tablas, índices, rutinas, consistencia y migraciones |
| [`docs/despliegue.md`](docs/despliegue.md) | Despliegue en producción y configuración de Meta |
| [`.env.example`](.env.example) | Plantilla de variables de entorno |
| [`public/privacy.html`](public/privacy.html) | Política de privacidad |
