# Mis-finanzas (FinanzasPro)

Aplicación web de contabilidad y análisis financiero personal construida con **React 19, TypeScript, Vite, Tailwind CSS, Recharts y Supabase**, alineada funcional y visualmente con **ContabilidadMac**.

## Características principales

- **4 Dashboards interactivos**: *Análisis Mensual*, *Estado de Cuentas* (multi-cuenta IBAN + evolución 24 meses + patrimonio anual), *Análisis Anual* (matriz Ene–Dic con exportación a PDF) y *Estudios de Evolución* interanuales.
- **Compensación contable de devoluciones**: interruptor sincronizado en los análisis para descontar reembolsos de sus categorías de gasto y ocultar filas compensadas a `0 €`, manteniendo siempre el balance neto exacto.
- **Motor de clasificación inteligente**: reglas genéricas (subcadena) y personalizadas (palabra completa), bandeja de entrenamiento rápido y reprocesado histórico optimizado en PostgreSQL.
- **Importación Excel/CSV segura**: detección automática de IBAN, corte anti-duplicados por fecha y gestión integrada de cuentas.
- **Copias de seguridad JSON**: exportación instantánea y restauración completa de cuentas, reglas y movimientos.
- **Rendimiento instantáneo**: hidratación en una única RPC de Supabase (`obtener_snapshot_financiero()`), caché en memoria por sesión y code-splitting de librerías pesadas (`xlsx`, `jsPDF`).

## Documentación completa

Consulta el inventario detallado de archivos, esquema de Supabase, arquitectura y explicación funcional de cada dashboard en:

- **[docs/DOCUMENTACION.md](./docs/DOCUMENTACION.md)**

## Ejecución local

```bash
npm install
npm run dev
```

La aplicación arranca por defecto en `http://localhost:3000/`. Para compilar a producción:

```bash
npm run build
```
