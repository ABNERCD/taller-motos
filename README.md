# 🏍️ Taller de Motos y Refaccionaria — Sistema POS, Inventario QR/Barras y Corte Diario

Sistema web progresivo (**PWA**) de punto de venta, control de servicios mecánicos, inventario con lector **QR + Código de Barras** y arqueo diario, diseñado para operar con una sola mano desde el **teléfono celular** y a pantalla completa desde **PC o Laptop**.

---

## ✨ Características Principales

- **Cobro en menos de 30 segundos (`Cobrar / Vender`):**
  - Modo **Venta de Refacción** (mostrador) y modo **Servicio / Reparación** (mano de obra + refacciones instaladas).
  - **Lector Dual QR + Código de Barras:** Compatible con cámara móvil/webcam (`QR`, `DataMatrix`, `EAN-13`, `UPC`, `Code-128`, `Code-39`, `ITF`), lectura desde fotografía y **lectores láser USB** plug-and-play.
  - **Cero fricción con piezas sin código:** Búsqueda tolerante a acentos, filtros rápidos por familia de refacciones y alta de *"Concepto libre / pieza al vuelo"* sin salir de la cuenta.
  - Cobros en **Efectivo**, **Transferencia** o **Pago Mixto**.
- **Control de Existencias y Alertas (`Inventario` y `Por Surtir`):**
  - Semáforo automático: `✅ Buen Stock`, `⚠️ Por Surtir` y `🚨 Agotada`.
  - Formulario guiado en 4 pasos con cálculo automático de margen de ganancia por pieza.
  - Entradas rápidas por compra de lote o ajuste físico.
- **Arqueo Real (`Mi Dinero Hoy`):**
  - Separa con claridad **💵 Efectivo neto en cajón** vs. **📲 Transferencias en cuenta bancaria**, descontando gastos operativos y resurtidos pagados en el día.
  - Cancelación/anulación con **devolución atómica** de refacciones al inventario.
  - Descarga de respaldo completo en **Excel / CSV** en 1 clic.
- **Arquitectura Híbrida Local-First + Nube Gratuita (`Render + Neon`):**
  - Opera al instante en `IndexedDB` (`Dexie.js`) incluso si falla el internet en el taller, encolando movimientos en `sync_queue` y sincronizando automáticamente con **Neon Serverless PostgreSQL** a través de la API en **Render**.

---

## 🏗️ Stack Tecnológico

| Capa | Tecnología | Propósito |
| :--- | :--- | :--- |
| **Frontend / PWA** | React 19 + TypeScript + Vite + Tailwind CSS v4 | Interfaz responsiva instalable en celular y PC |
| **Persistencia Local** | Dexie.js (`IndexedDB`) | Respuesta en `0 ms` y tolerancia offline |
| **Escaneo Óptico** | `html5-qrcode` + Listener HID USB | Lectura de códigos QR y códigos de barras 1D/2D |
| **Backend API** | Node.js + Express + `pg` | Endpoints REST seguros + servidor estático SPA |
| **Base de Datos Cloud** | **Neon** (Serverless PostgreSQL) | Proyecto aislado gratuito con transacciones ACID |
| **Hosting Producción** | **Render** (`Web Service` Free Tier) | Despliegue continuo desde GitHub con SSL/HTTPS |

---

## 📂 Estructura del Proyecto

```text
Taller_Motos/
├── database/
│   └── neon_schema.sql          # Tablas, triggers y funciones transaccionales PostgreSQL
├── docs/
│   └── ARQUITECTURA_Y_DESPLIEGUE.md # Documentación técnica detallada y guía Render + Neon
├── public/
│   └── moto-icon.svg            # Ícono vectorial PWA
├── server/
│   ├── index.mjs                # Servidor Express + API REST + auto-migración Neon
│   └── migrate.mjs              # Script CLI independiente para aplicar esquema SQL
├── src/
│   ├── components/              # Escáner QR/Barras, modales de alta, surtido y ajustes
│   ├── db/                      # Base local Dexie.js + repositorio de sincronización
│   ├── hooks/                   # Detector global para lector láser USB
│   ├── lib/                     # Formateadores MXN y cliente HTTP hacia Render API
│   ├── types/                   # Modelos TypeScript del dominio
│   ├── views/                   # Vistas principales: Cobrar, Inventario y Corte
│   ├── App.tsx                  # Shell responsivo (Header PC + Barra inferior móvil)
│   └── main.tsx                 # Punto de entrada React
├── render.yaml                  # Blueprint declarativo para despliegue gratuito en Render
└── package.json
```

---

## 🚀 Ejecución Local

1. Instalar dependencias:
   ```bash
   npm install
   ```
2. *(Opcional)* Configurar conexión local a Neon copiando `.env.example` a `.env` y definiendo `DATABASE_URL`. Sin `.env`, la aplicación funciona al 100% usando su base de datos local `IndexedDB`.
3. Iniciar en desarrollo:
   ```bash
   npm run dev
   ```
   *(En Windows también puedes hacer doble clic en `iniciar_taller.bat`).*

4. Compilar y probar versión de producción completa (Frontend + Servidor Express):
   ```bash
   npm run build
   npm start
   ```

---

## ☁️ Despliegue Costo $0 en Neon + Render

Consulta la guía paso a paso en [docs/ARQUITECTURA_Y_DESPLIEGUE.md](./docs/ARQUITECTURA_Y_DESPLIEGUE.md):
1. En **Neon**, crea un proyecto independiente (`taller-motos`) y copia su cadena `DATABASE_URL`.
2. En **Render**, crea un nuevo **Web Service** (`taller-motos-service`, plan **Free**) conectado a este repositorio de GitHub y agrega la variable de entorno `DATABASE_URL`.
3. Al iniciar por primera vez, `server/index.mjs` crea automáticamente todas las tablas y funciones en Neon sin pasos manuales extra.
