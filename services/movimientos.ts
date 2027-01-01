import { supabase, getMonthName } from './supabase';
import { MovimientoRaw } from '../types';

const PAGE_SIZE = 1000;

export async function fetchTodosPaginado<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
): Promise<T[]> {
  const todos: T[] = [];
  let from = 0;

  for (;;) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const pagina = data ?? [];
    todos.push(...pagina);
    if (pagina.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return todos;
}

export interface PeriodoDisponible {
  anyo: number;
  mes: number;
  mes_nombre: string;
}

export async function fetchMovimientosFiltrados(options: {
  cuentaId?: string | null;
  anyo?: number;
  mes?: number;
  select?: string;
}): Promise<MovimientoRaw[]> {
  const selectCols =
    options.select ??
    'id, fecha, fecha_valor, movimiento, mas_datos, importe, saldo, categoria, concepto_reducido, anyo, mes, mes_nombre, cuenta_id';

  return fetchTodosPaginado<MovimientoRaw>((from, to) => {
    let q = supabase
      .from('movimientos_bancarios')
      .select(selectCols)
      .order('fecha', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to);

    if (options.cuentaId) {
      q = q.eq('cuenta_id', options.cuentaId);
    }
    if (options.anyo !== undefined) {
      q = q.eq('anyo', options.anyo);
    }
    if (options.mes !== undefined) {
      q = q.eq('mes', options.mes);
    }
    return q as any;
  });
}

export async function fetchPeriodosDisponibles(
  cuentaId: string | null = null
): Promise<PeriodoDisponible[]> {
  const rows = await fetchTodosPaginado<{ anyo: number; mes: number }>((from, to) => {
    let q = supabase
      .from('movimientos_bancarios')
      .select('anyo, mes')
      .order('anyo', { ascending: false })
      .order('mes', { ascending: false })
      .range(from, to);

    if (cuentaId) {
      q = q.eq('cuenta_id', cuentaId);
    }
    return q;
  });

  const vistos = new Set<string>();
  const periodos: PeriodoDisponible[] = [];
  for (const r of rows) {
    if (!r.anyo || !r.mes) continue;
    const key = `${r.anyo}-${r.mes}`;
    if (vistos.has(key)) continue;
    vistos.add(key);
    const nombre = getMonthName(r.mes);
    periodos.push({
      anyo: r.anyo,
      mes: r.mes,
      mes_nombre: nombre.charAt(0).toUpperCase() + nombre.slice(1),
    });
  }

  return periodos.sort((a, b) => (a.anyo !== b.anyo ? b.anyo - a.anyo : b.mes - a.mes));
}

export async function fetchAnyosDisponibles(cuentaId: string | null = null): Promise<number[]> {
  const periodos = await fetchPeriodosDisponibles(cuentaId);
  return Array.from(new Set(periodos.map((p) => p.anyo))).sort((a, b) => b - a);
}

export async function fetchUltimaActualizacion(cuentaId: string | null = null): Promise<string | null> {
  let q = supabase
    .from('movimientos_bancarios')
    .select('fecha')
    .order('fecha', { ascending: false })
    .limit(1);

  if (cuentaId) {
    q = q.eq('cuenta_id', cuentaId);
  }

  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return data?.fecha ? String(data.fecha).slice(0, 10) : null;
}
