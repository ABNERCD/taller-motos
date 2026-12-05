# Documentación de Arquitectura y Despliegue (Neon + Render Free Tier)

## 1. Visión General de la Arquitectura

El sistema utiliza un patrón **Local-First con Sincronización Transaccional en Nube**, diseñado específicamente para talleres mecánicos y refaccionarias pequeñas:

1. **Lectura y Escritura Instantánea (`Dexie.js` sobre `IndexedDB`):**
   - Cada alta de refacción, cobro de mostrador, servicio o resurtido se guarda inmediatamente en el navegador del celular o PC en menos de `5 ms`.
   - Si el taller pierde conexión a internet temporalmente o si el servicio gratuito de Render está despertando de su modo de reposo (*cold start*), **el mecánico nunca queda bloqueado**: cobra al instante y la operación queda en `sync_queue`.
2. **Sincronización Atómica (`Express` + `Neon PostgreSQL`):**
   - En cuanto el servidor responde `/api/health` con `dbConnected: true`, el cliente vacía `sync_queue` en orden cronológico invocando las funciones PL/pgSQL (`registrar_movimiento_atomico`, `cancelar_movimiento_atomico`, `registrar_resurtido_atomico`) y descarga el estado unificado mediante `GET /api/sync`.

---

## 2. Aislamiento respecto a otros proyectos (ej. Active Gym)

Para mantener **costo $0** sin mezclar datos ni agotar cuotas gratuitas:
- **En Neon:** Se utiliza un **Proyecto separado** (`taller-motos`) dentro de la misma cuenta de Neon. El plan gratuito de Neon otorga una cuota independiente de almacenamiento (`1 GB`) y cómputo (`100 CU-hrs/mes` con *scale-to-zero* tras 5 min de inactividad) a cada proyecto, por lo que la base de datos del gimnasio permanece 100% aislada e intacta.
- **En Render:** Se despliega bajo un nombre de servicio distinto (`taller-motos-service`) en el plan **Free**. Render suspende automáticamente el contenedor tras 15 minutos sin tráfico; durante ese reposo **no consume horas** de las `750 horas/mes` gratuitas compartidas en la cuenta.

---

## 3. Modelo de Base de Datos (`database/neon_schema.sql`)

| Tabla | Descripción | Detalles Clave |
| :--- | :--- | :--- |
| `refacciones` | Catálogo maestro de piezas | Índice único parcial en `codigo WHERE codigo IS NOT NULL AND activo = TRUE` para soportar piezas con QR/barras y piezas sueltas sin código. |
| `movimientos` | Ventas, servicios y gastos | Soporta pagos en `efectivo`, `transferencia` o `mixto`, además de cancelación lógica (`estado = 'cancelado'`). |
| `movimiento_refacciones` | Detalle de piezas por cobro | Guarda `nombre_snapshot`, `precio_unitario_cobrado` y `costo_unitario_snapshot` para no alterar cortes históricos cuando cambian los costos. |
| `resurtidos` | Entradas de almacén y ajustes | Distingue entre `compra` (descuenta de caja si se pagó con efectivo/transferencia del día) y `ajuste` físico. |

---

## 4. Endpoints de la API (`server/index.mjs`)

- `GET /api/health` — Verifica disponibilidad del servidor y conexión activa con Neon (`SELECT 1`).
- `GET /api/sync` — Devuelve `refacciones`, `movimientos`, `movimiento_refacciones` y `resurtidos` para sincronizar dispositivos.
- `POST /api/refacciones` — Inserta o actualiza (`UPSERT`) una refacción.
- `POST /api/movimientos` — Ejecuta `registrar_movimiento_atomico(...)` descontando existencias en una sola transacción ACID.
- `POST /api/movimientos/:id/cancelar` — Ejecuta `cancelar_movimiento_atomico(...)` devolviendo las piezas al inventario.
- `POST /api/resurtidos` — Ejecuta `registrar_resurtido_atomico(...)` sumando existencias y actualizando costos/precios.

---

## 5. Variables de Entorno en Render

| Variable | Requerida | Descripción |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Sí** | Connection string PostgreSQL de Neon (`postgresql://...?sslmode=require`). |
| `NODE_ENV` | Recomendada | `production` |
| `TALLER_ACCESS_TOKEN` | Opcional | Si se define, exige la misma clave en el panel *Ajustes* de la app para autorizar sincronización. |
