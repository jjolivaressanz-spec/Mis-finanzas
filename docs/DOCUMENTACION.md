# Documentación Funcional y Técnica — Mis-finanzas (FinanzasPro)

Aplicación web de contabilidad y análisis financiero personal construida con **React 19 + TypeScript + Vite 6 + Tailwind CSS + Recharts + Supabase**, alineada funcional y visualmente con la app nativa de macOS **ContabilidadMac** (compartiendo el mismo backend y motor de clasificación en Supabase).

---

## Índice

1. [Visión general y arquitectura](#1-visión-general-y-arquitectura)
2. [Inventario completo del proyecto](#2-inventario-completo-del-proyecto)
3. [Base de datos y backend en Supabase](#3-base-de-datos-y-backend-en-supabase)
4. [Conceptos transversales (Caché, Clasificador y Compensación de devoluciones)](#4-conceptos-transversales)
5. [Guía funcional de cada Dashboard y vista](#5-guía-funcional-de-cada-dashboard-y-vista)
   - [5.1 Análisis Mensual](#51-análisis-mensual-dashboardtsx)
   - [5.2 Estado de Cuentas](#52-estado-de-cuentas-accountstsx)
   - [5.3 Análisis Anual](#53-análisis-anual-annualanalysistsx)
   - [5.4 Estudios de Evolución](#54-estudios-de-evolución-evolutionstudiestsx)
   - [5.5 Entrenar Clasificador](#55-entrenar-clasificador-trainingtsx)
   - [5.6 Diccionario de Reglas](#56-diccionario-de-reglas-dictionarymanagertsx)
   - [5.7 Importar Apuntes](#57-importar-apuntes-importdashboardtsx)
   - [5.8 Ajustes y Copia de Seguridad](#58-ajustes-y-copia-de-seguridad-settingsviewtsx)
6. [Rendimiento y optimizaciones](#6-rendimiento-y-optimizaciones)
7. [Puesta en marcha y despliegue](#7-puesta-en-marcha-y-despliegue)

---

## 1. Visión general y arquitectura

**Mis-finanzas** permite importar extractos bancarios (Excel `.xlsx`/`.xls` o `.csv`) de una o varias cuentas identificadas por su IBAN, clasificar automáticamente cada apunte mediante un diccionario de reglas personalizables y explorar la situación financiera mediante cuatro dashboards interactivos, exportación a PDF y copias de seguridad completas en JSON.

### Stack tecnológico

| Capa | Tecnología | Versión | Uso principal |
|---|---|---:|---|
| UI Framework | React + React DOM | 19.2.4 | Componentes funcionales, hooks, `React.lazy` |
| Lenguaje | TypeScript | ~5.8.2 | Tipado estricto de dominio y respuestas |
| Bundler | Vite + `@vitejs/plugin-react` | 6.2.0 | Dev server HMR y build de producción con code-splitting |
| Estilos | Tailwind CSS (CDN) + Lucide React | 0.563.0 | Diseño minimalista estilo macOS con modo claro/oscuro |
| Gráficos | Recharts | 3.7.0 | Donuts, gráficos combinados área/línea y barras comparativas |
| Importación | SheetJS (`xlsx`) | 0.18.5 | Lectura de extractos bancarios Excel/CSV *(chunk diferido)* |
| Exportación PDF | `jspdf` + `jspdf-autotable` | 4.2.0 / 5.0.7 | Informe anual en A4 apaisado *(importación dinámica)* |
| Backend / Auth / BD | Supabase (`@supabase/supabase-js`) | 2.93.3 | PostgreSQL 17, Auth, RLS, Triggers y RPCs |

### Flujo de datos

```mermaid
flowchart LR
    U["Usuario autenticado"] --> Auth["AuthContext (Supabase Auth)"]
    Auth --> Cache["FinanceDataContext (caché en memoria)"]
    Cache -- "1 RPC: obtener_snapshot_financiero()" --> SB[("Supabase PostgreSQL + RLS")]
    Cache --> D1["Análisis Mensual"]
    Cache --> D2["Estado de Cuentas"]
    Cache --> D3["Análisis Anual + PDF"]
    Cache --> D4["Estudios de Evolución"]
    Cache --> D5["Entrenar Clasificador"]
    Cache --> D6["Diccionario"]
    Cache --> D7["Importar Apuntes"]
    Cache --> D8["Ajustes / Backup JSON"]
    D5 & D6 & D7 & D8 -- "Mutaciones + refreshAll / refreshReglas" --> SB
```

---

## 2. Inventario completo del proyecto

### Raíz y configuración

| Archivo | Función |
|---|---|
| `index.html` | Documento HTML base, carga Tailwind CSS, favicon/icono `/app-icon.png` y metadatos PWA/iOS. |
| `index.tsx` | Punto de entrada React; envuelve `<App />` con `<AuthProvider>` y `<FinanceDataProvider>`. |
| `App.tsx` | Enrutador de vistas (`ViewState`), estado de filtros activos (`dashboardFilter`, `selectedAccountId`), carga diferida de `ImportDashboard` y sistema de notificaciones flotantes (*toasts*). |
| `types.ts` | Interfaces TypeScript del dominio (`MovimientoRaw`, `DiccionarioItem`, `ResumenMensual`, `GastoCategoria`, `ViewState`, `FilterState`, `Toast`). |
| `package.json` | Dependencias y scripts (`dev`, `build`, `preview`). |
| `vite.config.ts` | Configuración de Vite y puerto de desarrollo (`3000`). |
| `tsconfig.json` | Configuración del compilador TypeScript. |
| `metadata.json` | Metadatos de la aplicación. |
| `public/app-icon.png` | Icono oficial (copiado de ContabilidadMac, 512×512) usado en barra lateral, móvil, favicon y PWA. |
| `public/app-icon-192.png` | Versión 192×192 del icono oficial para instalación PWA (Chrome/Edge/Android). |
| `public/manifest.webmanifest` | Manifiesto Web App (`display: standalone`, iconos y colores) para instalar la web como app nativa. |
| `public/sw.js` | Service Worker mínimo (passthrough a red sin caché obsoleta) para habilitar la instalación PWA. |
| `public/logo.png` | Icono previo conservado por compatibilidad. |

### Contextos (`contexts/`)

| Archivo | Responsabilidad |
|---|---|
| `contexts/AuthContext.tsx` | Gestiona sesión de Supabase Auth (`user`, `session`, `loading`, `signOut`) y escucha cambios de autenticación. |
| `contexts/FinanceDataContext.tsx` | Almacén central en memoria para toda la sesión autenticada. Hidrata `cuentas`, `reglas` y `movimientos` en una única RPC (`obtener_snapshot_financiero`) con fallback paginado; expone selectores memoizados (`resumenCuentas`, `allCategories`, `getPeriodosDisponibles`, `getAnyosDisponibles`, `getUltimaActualizacion`), acciones de refresco (`refreshAll`, `refreshCuentas`, `refreshReglas`) y el estado compartido `compensarDevoluciones`. |

### Componentes (`components/`)

| Archivo | Tipo | Responsabilidad |
|---|---|---|
| `components/Auth.tsx` | Acceso | Pantalla de inicio de sesión / registro con Supabase Auth. |
| `components/Layout.tsx` | Shell | Navegación lateral estilo ContabilidadMac (`Dashboards`, `Clasificación`, `Datos`), cabecera/drawer móvil, alternador de tema claro/oscuro y cierre de sesión. |
| `components/Dashboard.tsx` | Vista | **Análisis Mensual**: KPIs del mes, donut de gastos por categoría y desglose expandible. |
| `components/Accounts.tsx` | Vista | **Estado de Cuentas**: patrimonio consolidado, gestión CRUD de cuentas bancarias (IBAN), asignación de apuntes huérfanos y gráficos de evolución 24m y patrimonio por año. |
| `components/AnnualAnalysis.tsx` | Vista | **Análisis Anual**: KPIs anuales, matriz completa Enero–Diciembre expandible a 3 niveles, vista reducida/detallada y exportación a PDF apaisado con gráficos vectoriales. |
| `components/EvolutionStudies.tsx` | Vista | **Estudios de Evolución**: comparativa interanual por categoría y concepto con gráfico de barras agrupadas y variación porcentual. |
| `components/Training.tsx` | Vista | **Entrenar Clasificador**: bandeja de apuntes sin regla coincidente con filtros avanzados y modal de creación rápida de reglas + reprocesado automático. |
| `components/DictionaryManager.tsx` | Vista | **Diccionario de Reglas**: catálogo completo de reglas, buscador, filtros por categoría y origen (genérica vs. personalizada), alta/edición/borrado y botón de reprocesado histórico. |
| `components/ManualEntries.tsx` | Vista | **Apuntes Manuales**: auditoría centralizada de excepciones puntuales (`clasificacion_manual`) y apuntes con nota personal, con filtros, edición directa y botón **Volver a automático**. |
| `components/ImportDashboard.tsx` | Vista *(lazy)* | **Importar Apuntes**: carga arrastrar/soltar de Excel/CSV, detección automática de IBAN, corte anti-duplicados por fecha, previsualización paginada, gestión rápida de cuentas y guardado en lotes. |
| `components/SettingsView.tsx` | Vista | **Ajustes y Copia de Seguridad**: contadores de estado, exportación/restauración completa en `.json` y acciones destructivas de mantenimiento con doble confirmación. |
| `components/AccountSelector.tsx` | Control | Selector desplegable de cuenta (`Todas las cuentas` o una cuenta específica). |
| `components/PeriodSelector.tsx` | Control | Selector de año/mes disponible según la cuenta filtrada, con autoajuste al periodo más reciente. |
| `components/YearSelector.tsx` | Control | Selector de año disponible según la cuenta filtrada. |
| `components/CompensarToggle.tsx` | Control | Botón interruptor sincronizado para activar/desactivar el neteo contable de devoluciones. |
| `components/ComboBox.tsx` | Control | Campo desplegable editable con sugerencias filtrables; muestra siempre todas las opciones de la categoría elegida independientemente del texto sugerido inicial. |
| `components/MovementDrawer.tsx` | Panel lateral | Buscador global (`⌘K`) y *drill-down* de apuntes exactos con edición puntual inline (reclasificación manual protegida, notas personales y restauración automática). |

### Servicios (`services/`) y Utilidades (`utils/`)

| Archivo | Responsabilidad |
|---|---|
| `services/supabase.ts` | Inicialización del cliente Supabase y formateadores (`formatCurrency`, `formatPercent`, `getMonthName`). |
| `services/cuentas.ts` | CRUD de `cuentas`, asignación de apuntes huérfanos, cálculo del saldo por cuenta, algoritmo `serieConArrastre` (saldo diario continuo 24 meses) y consolidación de `patrimonio` y `patrimonioAnual`. |
| `services/iban.ts` | Normalización, formateo en bloques de 4, validación oficial **ISO 7064 MOD 97-10** y extractor de IBAN desde las cabeceras de extractos bancarios. |
| `services/clasificacion.ts` | Motor de coincidencia en cliente (`coincideRegla`, `coincideAlgunaRegla`) replicando exactamente la lógica SQL y de ContabilidadMac (subcadena para genéricas, palabra completa Unicode para personalizadas). |
| `services/movimientos.ts` | Helper genérico de paginación (`fetchTodosPaginado` en bloques de 1.000) y consultas auxiliares de respaldo. |
| `utils/financeNetting.ts` | Motor contable de compensación de devoluciones (`clasificarFlujo`, `esCategoriaIngreso`, `normalizarOrigen`, `round2`, `isZeroAmount`). |
| `utils/chartColors.ts` | Paleta cromática compartida de 16 colores de alto contraste (en formatos Hex y RGB) alternando tonos fríos y cálidos. |

### Scripts SQL (`sql/`) y herramientas (`scripts/`)

| Archivo | Propósito |
|---|---|
| `sql/setup_rls.sql` | Configuración inicial de `user_id`, activación de RLS y `security_invoker` en vistas legacy. |
| `sql/setup_cuentas.sql` | Creación de la tabla `cuentas`, columna `cuenta_id` en `movimientos_bancarios`, índices y políticas RLS. |
| `sql/setup_clasificacion.sql` | Migración de `diccionario_categorias` a PK `id` (UUID), columna `es_generica`, siembra de las 13 reglas genéricas de fábrica y funciones SQL de clasificación. |
| `sql/setup_rendimiento.sql` | Optimización de rendimiento: RLS con `(select auth.uid())`, limpieza de índices redundantes, índice compuesto `(user_id, fecha, id)`, prefiltro C `position(...)` en el clasificador (30× más rápido) y RPC `obtener_snapshot_financiero()`. |
| `sql/setup_notas_manual.sql` | Columnas `nota` y `clasificacion_manual` en `movimientos_bancarios`, protección en trigger/reprocesado y RPC `reclasificar_movimiento_automatico()`. |
| `sql/setup_settings.sql` | Tabla legacy `cuenta_ahorro` (sustituida por multi-cuenta `cuentas`). |
| `scripts/check_rpc.ts`, `check_supabase.ts`, `check_supabase_2.ts`, `pack_project.ts` | Scripts utilitarios internos de diagnóstico y empaquetado. |

---

## 3. Base de datos y backend en Supabase

### Tablas activas (`public`)

1. **`public.cuentas`**
   - Columnas: `id` (UUID PK), `user_id` (UUID FK → `auth.users`), `iban` (TEXT, único por usuario), `alias` (TEXT), `fecha_creacion` (TIMESTAMPTZ).
   - Seguridad: RLS activo con 4 políticas (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) para `authenticated` usando `(select auth.uid()) = user_id`.

2. **`public.diccionario_categorias`**
   - Columnas: `id` (UUID PK), `user_id` (UUID), `patron` (TEXT, único insensible a mayúsculas por usuario), `categoria` (TEXT), `concepto_reducido` (TEXT), `es_generica` (BOOLEAN, default `false`).
   - Seguridad: RLS activo por usuario.

3. **`public.movimientos_bancarios`**
   - Columnas principales: `id` (UUID PK), `user_id` (UUID), `cuenta_id` (UUID FK → `cuentas` `ON DELETE SET NULL`), `fecha` (DATE), `fecha_valor` (DATE), `movimiento` (TEXT), `mas_datos` (TEXT), `importe` (NUMERIC), `saldo` (NUMERIC), `categoria` (TEXT), `concepto_reducido` (TEXT), `nota` (TEXT, opcional), `clasificacion_manual` (BOOLEAN, default `false`), `anyo` (INT), `mes` (INT), `mes_nombre` (TEXT).
   - Índices optimizados:
     - `movimientos_bancarios_user_fecha_id_idx (user_id, fecha ASC, id ASC)` — acelera la RPC de arranque sin ordenación en memoria.
     - `movimientos_bancarios_user_anyo_mes_idx (user_id, anyo, mes)`
     - `movimientos_bancarios_user_cuenta_fecha_idx (user_id, cuenta_id, fecha)`
     - `movimientos_bancarios_cuenta_id_idx (cuenta_id)` — cubre la clave foránea en borrados de cuenta.
   - Trigger `BEFORE INSERT`: ejecuta `categorizar_movimiento_final()` clasificando automáticamente cada apunte al insertarlo.

### Funciones y RPCs principales

| Función SQL | Tipo | Qué hace |
|---|---|---|
| `obtener_snapshot_financiero()` | `SQL STABLE SECURITY INVOKER` | Devuelve un único objeto `JSONB` `{ cuentas, reglas, movimientos }` respetando el 100% de las políticas RLS del usuario autenticado. |
| `coincide_regla_diccionario(texto, patron, es_generica)` | `PL/pgSQL IMMUTABLE` | Evalúa si una regla aplica sobre un movimiento usando fast-path en C (`position(lower(patron) in lower(texto)) > 0`) antes del regex de palabra completa `\y`. |
| `categorizar_movimiento_final()` | Trigger `BEFORE INSERT` | Busca la regla coincidente de mayor longitud (`ORDER BY length(patron) DESC, patron ASC LIMIT 1`). Si no hay coincidencia, asigna `'Ingresos'` si `importe > 0` o `'Sin clasificar'` si `importe <= 0`. |
| `reprocesar_todo_diccionario()` | RPC `SECURITY INVOKER` | Reevalúa todos los movimientos del usuario contra el diccionario actual; solo escribe filas donde `categoria` o `concepto_reducido` hayan cambiado (`IS DISTINCT FROM`). |
| `reprocesar_clasificacion()` | RPC `SECURITY INVOKER` | Reevalúa de forma conservadora únicamente los apuntes marcados como `'Sin clasificar'` (respetando `clasificacion_manual = true`). |
| `reclasificar_movimiento_automatico(uuid)` | RPC `SECURITY INVOKER` | Quita el bloqueo manual de un apunte concreto y le reaplica el diccionario en <1 ms. |

---

## 4. Conceptos transversales

### 4.1 Caché centralizada en memoria (`FinanceDataContext`)
Al iniciar sesión, la app ejecuta una única llamada `obtener_snapshot_financiero()` (~43 ms en Postgres, ~65 KB comprimidos en gzip). A partir de ese instante:
- Cambiar de pestaña, cuenta, mes, año o categoría tarda **0 ms** (sin consultas de red).
- Los datos financieros viven exclusivamente en la memoria de React durante la sesión y se limpian al cerrar sesión (nunca se persisten apuntes en `localStorage`).
- Al realizar mutaciones (importar, crear/editar/borrar reglas o cuentas, reprocesar o restaurar backup), el contexto refresca solo lo necesario (`refreshReglas`, `refreshCuentas` o `refreshAll`).

### 4.2 Motor de clasificación unificado
Cada regla del diccionario tiene un **patrón**, una **categoría**, un **concepto reducido** y un indicador **`es_generica`**:
- **Reglas genéricas (`es_generica = true`)**: coinciden por **subcadena** insensible a mayúsculas (ej. `MERCADONA`, `BIZUM`, `NOMINA`).
- **Reglas personalizadas (`es_generica = false`)**: coinciden por **palabra completa** en los extremos alfanuméricos, evitando falsos positivos (por ejemplo, `APART` no coincide con `APARTAHOTEL`), pero respetando patrones terminados en puntuación como `MUTUA DE PROP.`.
- **Resolución de conflictos**: si varias reglas coinciden en un mismo texto, gana siempre el **patrón más largo** (más específico).

### 4.3 Compensación contable de devoluciones (`Compensar devoluciones`)
Disponible como interruptor compartido en **Análisis Mensual**, **Análisis Anual** y **Estudios de Evolución** (activado por defecto; preferencia guardada en `localStorage`):
- **Activado (neto real)**:
  - Solo los abonos positivos en categoría `Ingresos` (o `Sin clasificar`) cuentan como **Ingresos**.
  - Los abonos positivos clasificados en categorías de gasto (ej. devoluciones de `Amazon`, `Google`, `Nike`, cuotas bonificadas `COND.CUOTA TARJETA`, fianzas de `Renfe`) **restan del gasto** de su categoría/concepto.
  - Las filas y subfilas que quedan compensadas a `0 €` desaparecen automáticamente.
  - Si un mes concreto tiene reembolso neto en una fila de gasto (compra en un mes y devolución al siguiente), se muestra en verde con signo negativo para que las sumas de columna sigan cuadrando al céntimo.
  - **Invariante contable**: `Balance neto = Ingresos - Gastos` es matemáticamente idéntico al extracto bancario tanto con el modo activado como desactivado.
- **Desactivado (bruto bancario)**:
  - Todos los movimientos con `importe >= 0` se muestran en *Ingresos* y todos los `importe < 0` en *Gastos*, sin compensaciones.
- **Estado de Cuentas** siempre conserva el 100% de los movimientos y saldos bancarios reales sin alterar nada.

### 4.4 Normalización de desgloses por origen
En los desgloses expandibles de **Análisis Mensual** y **Análisis Anual**, los apuntes originales del banco se agrupan ignorando diferencias de mayúsculas/minúsculas y espacios duplicados (por ejemplo, `DISNEY PLUS` y `Disney Plus`, o `AMAZON.ES` y `Amazon.es`, se consolidan en una única subfila) sin modificar el texto original guardado en base de datos.

### 4.5 Buscador global (`⌘K`), *drill-down* y reclasificación manual puntual
- Desde cualquier vista se puede pulsar **`Buscar apuntes… ⌘K`** en la barra lateral (o `⌘K` / `Ctrl+K`) para buscar en todo el histórico por comercio, concepto, categoría, nota personal o importe, con filtros por categoría, tipo, cuenta, fechas y apuntes anotados/manuales.
- Haciendo clic en cualquier categoría, concepto, subfila o celda de mes en **Análisis Mensual** y **Análisis Anual** se abre el mismo panel deslizable (`MovementDrawer`) filtrado a los apuntes exactos de esa cifra.
- Cada apunte del panel puede **editarse inline** para añadirle una **nota personal** o **reclasificar manualmente** su categoría/concepto sin crear una regla permanente en el diccionario. Los apuntes reclasificados manualmente se marcan con `clasificacion_manual = true` (badge `Manual`), quedan protegidos ante futuros reprocesados del diccionario y se conservan en los backups JSON; además pueden revertirse en cualquier momento con **Volver a automático**.

### 4.6 Aplicación instalable (PWA)
Configurada con `public/manifest.webmanifest`, iconos `192×192` y `512×512` y Service Worker mínimo (`public/sw.js`), permitiendo instalar **FinanzasPro** en macOS, Windows, iOS o Android a pantalla completa como app independiente.

---

## 5. Guía funcional de cada Dashboard y vista

La aplicación se organiza en una barra lateral de 3 secciones (`Dashboards`, `Clasificación`, `Datos`) con 8 vistas:

---

### 5.1 Análisis Mensual (`Dashboard.tsx`)

**Propósito**: radiografía detallada de ingresos, gastos y liquidez para un mes concreto.

**Controles de cabecera**:
- Fecha de última sincronización de datos (punto verde + fecha del último apunte).
- Interruptor **Compensar devoluciones**.
- **Selector de cuenta** (`Todas las cuentas` o cuenta individual).
- **Selector de periodo** (mes y año disponibles para esa cuenta; auto-selecciona el último mes con datos).

**Bloques de la pantalla**:
1. **4 Tarjetas KPI**:
   - **Ingresos**: total de ingresos del mes (verde).
   - **Gastos**: total de gastos del mes (netos si la compensación está activa).
   - **Balance neto**: `Ingresos − Gastos` del mes (verde si positivo, rojo si negativo) junto con la etiqueta de **tasa de ahorro/déficit (%)**.
   - **Patrimonio** *(o **Saldo · {Alias}** al filtrar por cuenta)*: tarjeta azul suave destacando el saldo bancario actual consolidado.
2. **Distribución de gastos por categoría**:
   - Gráfico **Donut** (Recharts) con paleta de 16 colores de alto contraste y tooltip interactivo.
   - Rejilla lateral con todas las categorías de gasto ordenadas de mayor a menor, importe total, barra de progreso proporcional y porcentaje sobre el gasto mensual.
3. **Desglose detallado (Ingresos y Gastos)**:
   - Tabla agrupada por **Categoría → Concepto reducido**.
   - Columnas: `Concepto`, `% Cat.` (peso dentro de su categoría), `Ops` (número de apuntes) y `Total`.
   - **Expansión bajo demanda**: cuando un concepto reducido agrupa más de un texto bancario original distinto (tras normalizar mayúsculas), muestra una flecha desplegable que revela el sub-desglose por apunte original. Si solo tiene un origen distinto al concepto reducido, lo muestra como subtítulo discreto debajo del nombre.

---

### 5.2 Estado de Cuentas (`Accounts.tsx`)

**Propósito**: control del patrimonio real multi-cuenta, gestión de cuentas bancarias (IBAN) y evolución histórica del saldo.

**Controles y acciones**:
- Botón **Añadir cuenta** (formulario inline con validación de alias e IBAN ISO 7064 MOD 97-10).
- **Banner automático de apuntes huérfanos**: si existen movimientos sin `cuenta_id`, muestra cuántos hay y permite asignarlos masivamente a cualquiera de las cuentas registradas con un clic.

**Bloques de la pantalla**:
1. **Tarjetas de Patrimonio y Cuentas**:
   - **Patrimonio Neto** (tarjeta azul suave protagonista): suma consolidada del último saldo conocido de todas las cuentas registradas (con contador de cuentas activas).
   - **Una tarjeta por cada cuenta**: punto de color identificativo, alias, botones de **editar nombre** y **eliminar** (modal con opción de borrar también sus movimientos o dejarlos sin asignar), último saldo, IBAN formateado y fecha de último apunte sincronizado.
2. **Gráfico "Evolución histórica (24 meses)"**:
   - Gráfico combinado área + líneas (Recharts) día a día durante los últimos 24 meses.
   - Usa **arrastre de saldo** (`serieConArrastre`): los días sin movimientos mantienen el último saldo bancario conocido, dibujando una curva continua real del **Total** (área azul) y de cada cuenta por separado.
3. **Gráfico "Patrimonio por año"**:
   - Gráfico de barras agrupadas comparando el último saldo conocido al cierre de cada año (Total + desglose por cada cuenta).

---

### 5.3 Análisis Anual (`AnnualAnalysis.tsx`)

**Propósito**: matriz contable completa de los 12 meses del año (Enero a Diciembre + Total anual) con capacidad de profundización y generación de informe ejecutivo en PDF.

**Controles de cabecera**:
- **Compensar devoluciones**.
- **Vista reducida / Vista detallada**: alterna entre ver solo las filas de totales por categoría o ver todos los conceptos reducidos dentro de cada categoría.
- **Exportar PDF**: genera y descarga `Analisis_Anual_{año}[_{Cuenta}].pdf` en formato **A4 apaisado** (cargando `jsPDF` dinámicamente solo al pulsar), que incluye:
  - Cabecera con año y alcance (global o cuenta).
  - 3 tarjetas resumen (Ingresos, Gastos, Balance Neto).
  - Gráfico de barras mensual *Ingresos vs Gastos* (Ene–Dic).
  - Tablas completas de Ingresos, Gastos y Balance Neto mensual.
  - Gráfico **Donut** vectorial *Composición de Gastos* con la paleta de 16 colores, filetes blancos separadores, leyenda a 2 columnas con porcentajes y total en el centro.
- **Selector de cuenta** y **Selector de año**.

**Bloques de la pantalla**:
1. **4 Tarjetas KPI** (unificadas con el Análisis Mensual): **Ingresos ({año})**, **Gastos ({año})**, **Balance neto ({año})** (con **tasa de ahorro/déficit %**) y **Patrimonio** *(tarjeta azul suave)*.
2. **Matriz anual interactiva** (con primera columna fija al hacer scroll horizontal, cabecera fija y pie fijo):
   - Bloque **Ingresos** + fila resumen `Total ingresos`.
   - Bloque **Gastos** + fila resumen `Total gastos`.
   - Columna adaptable **`Media/m`**: visible automáticamente en monitores grandes (`>= 1536px`, `2xl`) calculada sobre los meses reales con actividad del año, y oculta en portátiles para no añadir scroll horizontal (disponible como tooltip al pasar sobre cualquier celda `Total`).
   - Clic en cualquier celda de mes o `Total` abre el panel de *drill-down* con los apuntes exactos.
   - Pie fijo oscuro **Balance neto** mes a mes y total anual (verde positivo / rojo negativo).
   - **3 niveles de detalle**: Categoría → Concepto reducido → Desglose por origen bancario normalizado (desplegable al hacer clic en los conceptos con múltiples orígenes; en `Sin clasificar` no se duplica subnivel).
   - Las celdas con reembolso neto mensual en gastos se destacan en verde con signo negativo.

---

### 5.4 Estudios de Evolución (`EvolutionStudies.tsx`)

**Propósito**: analizar cómo evoluciona el gasto (o ingreso) de una categoría concreta comparando año contra año por cada concepto reducido.

**Controles de cabecera**:
- **Compensar devoluciones** (al estar activo, los reembolsos restan del gasto anual en lugar de sumarse en valor absoluto).
- **Selector de cuenta**.
- **Selector de categoría** (lista ordenada alfabéticamente de todas las categorías con datos, excluyendo `Sin clasificar`).

**Bloques de la pantalla**:
1. **Gráfico de barras agrupadas por concepto y año**:
   - En el eje X aparecen los conceptos reducidos de la categoría seleccionada (ordenados por importe acumulado total).
   - Para cada concepto se pintan barras adyacentes por cada año disponible, con etiquetas de valor resumidas encima (`1k`, `450`, etc.) y tooltip detallado.
2. **Tabla comparativa interanual**:
   - Columnas: `Concepto`, una columna por cada año disponible y **`Variación`** (porcentaje de crecimiento o descenso entre el primer y último año con datos para ese concepto, con badge visual: rojo si sube >0,5%, verde si baja >0,5%, neutro si estable).
   - Fila final **Total** con la suma de cada año y la variación global de la categoría.

---

### 5.5 Entrenar Clasificador (`Training.tsx`)

**Propósito**: flujo rápido de aprendizaje para clasificar los apuntes que todavía no coinciden con ninguna regla del diccionario (incluidos ingresos sin regla explícita).

**Funcionamiento**:
- Calcula en memoria los apuntes pendientes evaluando cada movimiento contra todas las reglas activas mediante `coincideAlgunaRegla` (idéntico al motor SQL).
- **Barra de filtros**: búsqueda por texto (`movimiento` y `mas_datos`), rango de fechas (por defecto desde el **día 1 del mes anterior** para centrarse en lo reciente, ampliable o borrable con un clic) e importe mínimo.
- **Acción "Crear regla"** sobre cualquier apunte:
  - Abre un modal precargado con el texto original como referencia, un patrón sugerido, selector editable (`ComboBox`) de **Categoría** y selector editable (`ComboBox`) de **Concepto reducido** (desplegando siempre todos los conceptos ya existentes para esa categoría aunque haya un texto sugerido).
  - Permite marcar la regla como **Regla genérica** (subcadena) o dejarla como **Personalizada** (palabra completa).
  - Al guardar: inserta la regla en `diccionario_categorias`, ejecuta la RPC `reprocesar_todo_diccionario()` en Supabase (~137 ms) y refresca toda la caché en memoria para que todos los dashboards reflejen la nueva clasificación al instante.

---

### 5.6 Diccionario de Reglas (`DictionaryManager.tsx`)

**Propósito**: administración completa del motor de reglas de clasificación.

**Funcionamiento**:
- **Cabecera**: botones **Reprocesar histórico** (reaplica todas las reglas a todos los movimientos en Supabase) y **Nueva regla**.
- **Filtros instantáneos**:
  - Buscador por patrón, categoría o concepto reducido.
  - Filtro por categoría.
  - Filtro por tipo de regla (`Todas`, `Genéricas`, `Personalizadas`).
  - Contador `Mostrando X de Y reglas`.
- **Tabla de reglas**: muestra Patrón, badge de tipo (`Genérica` / `Personalizada`), Categoría asignada, Concepto limpio y acciones de **Editar** y **Eliminar** (con modal de confirmación).
- **Validaciones**: impide patrones vacíos, impide el carácter `%` y bloquea patrones duplicados (insensible a mayúsculas).

---

### 5.7 Importar Apuntes (`ImportDashboard.tsx`)

**Propósito**: carga segura y sin duplicados de extractos bancarios en Excel (`.xlsx`, `.xls`) o `.csv`, con gestión integrada de cuentas.

*(Este módulo se carga de forma diferida con `React.lazy`, sacando los ~364 KB de SheetJS del bundle inicial).*

**Flujo paso a paso**:
1. **Selección o gestión de cuentas**:
   - Muestra las cuentas registradas con su fecha de última actualización, botones de alta rápida, edición de alias y borrado.
   - Si hay movimientos huérfanos sin cuenta, ofrece asignarlos directamente desde aquí.
2. **Carga de archivo (arrastrar/soltar o selector)**:
   - Detecta automáticamente la fila de cabeceras buscando `Fecha`, `Movimiento`/`Concepto`/`Descripción` e `Importe`/`Cantidad` (y opcionalmente `Fecha valor`, `Más datos` y `Saldo`).
   - **Detección automática de IBAN**: escanea las primeras 10 líneas del extracto buscando un IBAN válido:
     - Si coincide con una cuenta registrada, la selecciona automáticamente.
     - Si el usuario tenía otra cuenta seleccionada que no coincide con el IBAN del fichero, bloquea la carga con error claro para evitar mezclar cuentas.
     - Si el IBAN no existe aún, ofrece añadir la cuenta con el IBAN ya prerrellenado.
   - **Protección anti-duplicados por fecha**: consulta la última fecha registrada en Supabase para esa cuenta y omite automáticamente cualquier apunte con fecha igual o anterior, informando cuántos se omitieron.
3. **Previsualización y revisión**:
   - Tabla paginada y ordenable de los movimientos nuevos a importar, con buscador y filtro (`Todos`, `Ingresos`, `Gastos`), más posibilidad de descartar filas individuales antes de guardar.
4. **Guardado en Supabase**:
   - Inserta en lotes en `movimientos_bancarios` (el trigger `categorizar_movimiento_final` los clasifica automáticamente al insertarse) y ejecuta `refreshAll()` para actualizar todos los dashboards.

---

### 5.8 Ajustes y Copia de Seguridad (`SettingsView.tsx`)

**Propósito**: visibilidad del volumen de datos, copias de seguridad portables en JSON y herramientas de mantenimiento.

**Bloques de la pantalla**:
1. **Estado actual**: 3 tarjetas con contadores en tiempo real de **Cuentas**, **Movimientos** y **Reglas** (desglosando genéricas vs. personalizadas).
2. **Copia de seguridad (`.json`)**:
   - **Exportar copia**: descarga instantánea desde memoria de `FinanzasPro-backup-YYYYMMDD-HHMM.json` (versión 1) incluyendo cuentas, reglas y movimientos vinculados por `cuenta_iban`.
   - **Restaurar copia**: valida la estructura del JSON, muestra un modal resumen con los contadores del backup antes de confirmar y reemplaza de forma ordenada cuentas → reglas → movimientos (en lotes de 500) re-vinculando cada movimiento a su cuenta por IBAN.
3. **Zona de mantenimiento** *(acciones destructivas con modal de confirmación)*:
   - **Borrar movimientos** (conservando cuentas y diccionario).
   - **Borrar reglas** (conservando cuentas y movimientos).
   - **Restablecer todo** (elimina movimientos, reglas y cuentas del usuario).

---

## 6. Rendimiento y optimizaciones

| Área | Optimización implementada | Impacto medido |
|---|---|---|
| Arranque y red | RPC única `obtener_snapshot_financiero()` + `FinanceDataContext` | De 4–8 peticiones por pestaña a **1 única petición** (~42,8 ms en Postgres, ~65 KB gzip). |
| Navegación y filtros | Memoización completa en memoria (`useMemo` / `useCallback`) | **0 ms** y **0 peticiones** al cambiar de pestaña, mes, año, cuenta o categoría. |
| Clasificador SQL | Prefiltro C `position(lower(patron) in lower(texto)) > 0` + `IS DISTINCT FROM` | `reprocesar_todo_diccionario()`: de **4.154,7 ms → 136,7 ms** (**30,4× más rápido**). |
| RLS e índices | Políticas `TO authenticated` con `(select auth.uid())` + índice `(user_id, fecha, id)` | **0 alertas `WARN`** en el Performance Advisor de Supabase sobre las tablas de la app. |
| Bundle frontend | `React.lazy` en `ImportDashboard` (`xlsx`) + importación dinámica de `jsPDF` | Bundle JS inicial reducido de **522 kB → 261 kB gzip** (**−50%**). |

---

## 7. Puesta en marcha y despliegue

### Requisitos
- Node.js 18+ y npm.
- Proyecto de Supabase con los scripts de `sql/` aplicados (`setup_rls.sql`, `setup_cuentas.sql`, `setup_clasificacion.sql`, `setup_rendimiento.sql`).

### Variables de entorno (`.env.local` opcional)
```env
VITE_SUPABASE_URL=https://<tu-proyecto>.supabase.co
VITE_SUPABASE_ANON_KEY=<tu-publishable-o-anon-key>
```

### Comandos principales
```bash
npm install      # Instalar dependencias
npm run dev      # Servidor de desarrollo en http://localhost:3000/
npm run build    # Compilación de producción en dist/
npm run preview  # Previsualizar el build de producción
```
