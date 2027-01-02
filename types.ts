// Definiciones de tipos basadas en el esquema de base de datos

export interface ResumenMensual {
  ingresos: number;
  gastos: number;
  balance_neto: number;
  anyo: number;
  mes: number;
}

export interface GastoCategoria {
  categoria: string;
  total_gastado: number;
}

export interface EvolucionSaldo {
  fecha: string;
  saldo: number;
  movimiento?: string;
}

export interface MovimientoDetalle {
  anyo: number;
  mes_nombre: string;
  mes: number;
  categoria: string;
  concepto_reducido: string;
  tipo: 'Gasto' | 'Ingreso';
  total_absoluto: number;
  balance_neto: number;
  num_operaciones: number;
  porcentaje_sobre_categoria: number;
}

export interface MovimientoRaw {
  id: string;
  fecha: string;
  fecha_valor?: string | null;
  movimiento: string;
  mas_datos?: string | null;
  importe: number;
  saldo?: number | null;
  categoria: string;
  concepto_reducido?: string | null;
  nota?: string | null;
  clasificacion_manual?: boolean;
  anyo: number;
  mes: number;
  mes_nombre?: string | null;
  cuenta_id?: string | null;
}

export interface DiccionarioItem {
  id: string;
  patron: string;
  categoria: string;
  concepto_reducido: string;
  es_generica: boolean;
  user_id?: string;
}

export interface FilterState {
  year: number;
  month: number;
}

export type ViewState =
  | 'dashboard'
  | 'accounts'
  | 'analysis'
  | 'evolution'
  | 'training'
  | 'dictionary'
  | 'manual'
  | 'import'
  | 'settings';

export interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}
