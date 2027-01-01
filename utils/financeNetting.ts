import { MovimientoRaw } from '../types';

export const ZERO_EPS = 0.005;

export function isZeroAmount(value: number): boolean {
  return Math.abs(value) < ZERO_EPS;
}

export function round2(value: number): number {
  if (Math.abs(value) < ZERO_EPS) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Categorías consideradas ingresos reales.
 * Cualquier abono positivo en una categoría distinta (ej. Gastos casa, Tiendas,
 * Gastos personales, Recibos) se interpreta como devolución/reembolso cuando
 * el neteo contable está activo.
 */
export function esCategoriaIngreso(categoria: string | null | undefined): boolean {
  const norm = (categoria ?? '').trim().toLowerCase();
  return norm === 'ingresos' || norm === '' || norm === 'sin clasificar';
}

/**
 * Clasifica un movimiento como flujo de ingreso o de gasto y devuelve su aporte:
 * - En `income`: positivo suma ingresos.
 * - En `expense`: positivo suma gasto, negativo resta gasto (reembolso/devolución).
 *
 * Invariante contable: `totalIngresos - totalGastos` coincide exactamente con el
 * balance neto bancario tanto con `compensarDevoluciones` activado como desactivado.
 */
export function clasificarFlujo(
  m: Pick<MovimientoRaw, 'importe' | 'categoria'>,
  compensarDevoluciones: boolean
): { tipo: 'income' | 'expense'; aporte: number } {
  const imp = Number(m.importe) || 0;

  if (!compensarDevoluciones) {
    return imp >= 0
      ? { tipo: 'income', aporte: imp }
      : { tipo: 'expense', aporte: -imp };
  }

  if (imp >= 0 && esCategoriaIngreso(m.categoria)) {
    return { tipo: 'income', aporte: imp };
  }

  // Gasto normal (imp < 0 -> aporte > 0) o reembolso en categoría de gasto (imp > 0 -> aporte < 0)
  return { tipo: 'expense', aporte: -imp };
}

/**
 * Normaliza el texto del apunte bancario para agrupar variantes de mayúsculas/espacios
 * en el desglose sin perder una etiqueta legible para mostrar.
 */
export function normalizarOrigen(movimiento: string | null | undefined): {
  key: string;
  label: string;
} {
  const label = (movimiento ?? '').trim().replace(/\s+/g, ' ');
  return {
    key: label.toLowerCase(),
    label,
  };
}
