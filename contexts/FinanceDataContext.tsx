import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, getMonthName } from '../services/supabase';
import { Cuenta, ResumenCuentas, listarCuentas, resumirMovimientos } from '../services/cuentas';
import { fetchTodosPaginado, PeriodoDisponible } from '../services/movimientos';
import { DiccionarioItem, MovimientoRaw } from '../types';
import { useAuth } from './AuthContext';

interface SnapshotResponse {
  cuentas: Cuenta[];
  reglas: DiccionarioItem[];
  movimientos: MovimientoRaw[];
}

interface FinanceDataContextType {
  cuentas: Cuenta[];
  reglas: DiccionarioItem[];
  movimientos: MovimientoRaw[];
  resumenCuentas: ResumenCuentas;
  allCategories: string[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  compensarDevoluciones: boolean;
  setCompensarDevoluciones: (val: boolean) => void;
  refreshAll: () => Promise<void>;
  refreshCuentas: () => Promise<void>;
  refreshReglas: () => Promise<void>;
  updateMovimientoLocal: (
    id: string,
    patch: Partial<Pick<MovimientoRaw, 'categoria' | 'concepto_reducido' | 'nota' | 'clasificacion_manual'>>
  ) => void;
  getPeriodosDisponibles: (cuentaId: string | null) => PeriodoDisponible[];
  getAnyosDisponibles: (cuentaId: string | null) => number[];
  getUltimaActualizacion: (cuentaId: string | null) => string | null;
}

const emptyResumen: ResumenCuentas = {
  cuentas: [],
  sinAsignar: { saldo: 0, ultimaFecha: null, numMovimientos: 0 },
  patrimonio: 0,
  evolucion: [],
  evolucionMulti: [],
  patrimonioAnual: [],
};

const FinanceDataContext = createContext<FinanceDataContextType>({
  cuentas: [],
  reglas: [],
  movimientos: [],
  resumenCuentas: emptyResumen,
  allCategories: [],
  loading: true,
  refreshing: false,
  error: null,
  compensarDevoluciones: true,
  setCompensarDevoluciones: () => {},
  refreshAll: async () => {},
  refreshCuentas: async () => {},
  refreshReglas: async () => {},
  updateMovimientoLocal: () => {},
  getPeriodosDisponibles: () => [],
  getAnyosDisponibles: () => [],
  getUltimaActualizacion: () => null,
});

export const useFinanceData = () => useContext(FinanceDataContext);

function normalizeMovimientos(raw: any[]): MovimientoRaw[] {
  return (raw ?? []).map((m) => ({
    id: String(m.id),
    fecha: String(m.fecha),
    fecha_valor: m.fecha_valor ?? null,
    movimiento: String(m.movimiento ?? ''),
    mas_datos: m.mas_datos ?? null,
    importe: Number(m.importe) || 0,
    saldo: m.saldo !== null && m.saldo !== undefined ? Number(m.saldo) : 0,
    categoria: String(m.categoria ?? 'Sin clasificar'),
    concepto_reducido: m.concepto_reducido ?? null,
    nota: m.nota ?? null,
    clasificacion_manual: Boolean(m.clasificacion_manual),
    anyo: Number(m.anyo) || Number(String(m.fecha).slice(0, 4)),
    mes: Number(m.mes) || Number(String(m.fecha).slice(5, 7)),
    cuenta_id: m.cuenta_id ?? null,
  }));
}

function normalizeReglas(raw: any[]): DiccionarioItem[] {
  return (raw ?? []).map((r) => ({
    id: String(r.id),
    patron: String(r.patron ?? ''),
    categoria: String(r.categoria ?? ''),
    concepto_reducido: String(r.concepto_reducido ?? ''),
    es_generica: Boolean(r.es_generica),
    user_id: r.user_id,
  }));
}

export const FinanceDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [reglas, setReglas] = useState<DiccionarioItem[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoRaw[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [compensarDevoluciones, setCompensarDevolucionesState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('mis_finanzas_compensar_devoluciones');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const setCompensarDevoluciones = useCallback((val: boolean) => {
    setCompensarDevolucionesState(val);
    try {
      localStorage.setItem('mis_finanzas_compensar_devoluciones', String(val));
    } catch {
      // ignorar si localStorage no está disponible
    }
  }, []);
  const hasLoadedOnce = useRef(false);

  const loadSnapshot = useCallback(async (isInitial: boolean) => {
    if (isInitial) setLoading(true);
    else setRefreshing(true);
    setError(null);

    try {
      // Un único round-trip HTTP comprimido con todo el estado del usuario
      const { data, error: rpcError } = await supabase.rpc('obtener_snapshot_financiero');

      if (!rpcError && data) {
        const snap = data as SnapshotResponse;
        setCuentas((snap.cuentas ?? []) as Cuenta[]);
        setReglas(normalizeReglas(snap.reglas));
        setMovimientos(normalizeMovimientos(snap.movimientos));
        hasLoadedOnce.current = true;
        return;
      }

      // Fallback transparente si la RPC aún no estuviera disponible
      const [cuentasRes, reglasRes, movsRes] = await Promise.all([
        listarCuentas().catch(() => [] as Cuenta[]),
        fetchTodosPaginado<DiccionarioItem>((from, to) =>
          supabase
            .from('diccionario_categorias')
            .select('id, patron, categoria, concepto_reducido, es_generica, user_id')
            .order('categoria', { ascending: true })
            .order('patron', { ascending: true })
            .range(from, to)
        ),
        fetchTodosPaginado<MovimientoRaw>((from, to) =>
          supabase
            .from('movimientos_bancarios')
            .select(
              'id, fecha, fecha_valor, movimiento, mas_datos, importe, saldo, categoria, concepto_reducido, nota, clasificacion_manual, anyo, mes, cuenta_id'
            )
            .order('fecha', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)
        ),
      ]);

      setCuentas(cuentasRes);
      setReglas(normalizeReglas(reglasRes));
      setMovimientos(normalizeMovimientos(movsRes));
      hasLoadedOnce.current = true;
    } catch (err: any) {
      console.error('Error cargando snapshot financiero:', err);
      setError(err.message || 'Error al cargar los datos financieros');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setCuentas([]);
      setReglas([]);
      setMovimientos([]);
      setLoading(false);
      setRefreshing(false);
      setError(null);
      hasLoadedOnce.current = false;
      return;
    }

    loadSnapshot(!hasLoadedOnce.current);
  }, [user, loadSnapshot]);

  const refreshAll = useCallback(async () => {
    if (!user) return;
    await loadSnapshot(false);
  }, [user, loadSnapshot]);

  const refreshCuentas = useCallback(async () => {
    if (!user) return;
    try {
      const lista = await listarCuentas();
      setCuentas(lista);
    } catch (err) {
      console.error('Error actualizando cuentas:', err);
    }
  }, [user]);

  const refreshReglas = useCallback(async () => {
    if (!user) return;
    try {
      const data = await fetchTodosPaginado<DiccionarioItem>((from, to) =>
        supabase
          .from('diccionario_categorias')
          .select('id, patron, categoria, concepto_reducido, es_generica, user_id')
          .order('categoria', { ascending: true })
          .order('patron', { ascending: true })
          .range(from, to)
      );
      setReglas(normalizeReglas(data));
    } catch (err) {
      console.error('Error actualizando reglas:', err);
    }
  }, [user]);

  const updateMovimientoLocal = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<MovimientoRaw, 'categoria' | 'concepto_reducido' | 'nota' | 'clasificacion_manual'>
      >
    ) => {
      setMovimientos((prev) =>
        prev.map((m) => (m.id === id ? { ...m, ...patch } : m))
      );
    },
    []
  );

  const resumenCuentas = useMemo<ResumenCuentas>(() => {
    const movsSaldo = movimientos.map((m) => ({
      id: m.id,
      fecha: m.fecha,
      saldo: Number(m.saldo ?? 0),
      cuenta_id: m.cuenta_id ?? null,
    }));
    return resumirMovimientos(cuentas, movsSaldo);
  }, [cuentas, movimientos]);

  const allCategories = useMemo(() => {
    const set = new Set<string>();
    for (const r of reglas) {
      if (r.categoria && r.categoria !== 'Sin clasificar') set.add(r.categoria);
    }
    for (const m of movimientos) {
      if (m.categoria && m.categoria !== 'Sin clasificar') set.add(m.categoria);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [reglas, movimientos]);

  const getPeriodosDisponibles = useCallback(
    (cuentaId: string | null): PeriodoDisponible[] => {
      const vistos = new Set<string>();
      const periodos: PeriodoDisponible[] = [];
      for (const m of movimientos) {
        if (cuentaId && m.cuenta_id !== cuentaId) continue;
        if (!m.anyo || !m.mes) continue;
        const key = `${m.anyo}-${m.mes}`;
        if (vistos.has(key)) continue;
        vistos.add(key);
        const nombre = getMonthName(m.mes);
        periodos.push({
          anyo: m.anyo,
          mes: m.mes,
          mes_nombre: nombre.charAt(0).toUpperCase() + nombre.slice(1),
        });
      }
      return periodos.sort((a, b) => (a.anyo !== b.anyo ? b.anyo - a.anyo : b.mes - a.mes));
    },
    [movimientos]
  );

  const getAnyosDisponibles = useCallback(
    (cuentaId: string | null): number[] => {
      const set = new Set<number>();
      for (const m of movimientos) {
        if (cuentaId && m.cuenta_id !== cuentaId) continue;
        if (m.anyo) set.add(m.anyo);
      }
      return Array.from(set).sort((a, b) => b - a);
    },
    [movimientos]
  );

  const getUltimaActualizacion = useCallback(
    (cuentaId: string | null): string | null => {
      // movimientos viene ordenado ASC por fecha; recorremos desde el final en O(1) típico
      for (let i = movimientos.length - 1; i >= 0; i--) {
        const m = movimientos[i];
        if (!cuentaId || m.cuenta_id === cuentaId) {
          return String(m.fecha).slice(0, 10);
        }
      }
      return null;
    },
    [movimientos]
  );

  const value = useMemo<FinanceDataContextType>(
    () => ({
      cuentas,
      reglas,
      movimientos,
      resumenCuentas,
      allCategories,
      loading,
      refreshing,
      error,
      compensarDevoluciones,
      setCompensarDevoluciones,
      refreshAll,
      refreshCuentas,
      refreshReglas,
      updateMovimientoLocal,
      getPeriodosDisponibles,
      getAnyosDisponibles,
      getUltimaActualizacion,
    }),
    [
      cuentas,
      reglas,
      movimientos,
      resumenCuentas,
      allCategories,
      loading,
      refreshing,
      error,
      compensarDevoluciones,
      setCompensarDevoluciones,
      refreshAll,
      refreshCuentas,
      refreshReglas,
      updateMovimientoLocal,
      getPeriodosDisponibles,
      getAnyosDisponibles,
      getUltimaActualizacion,
    ]
  );

  return <FinanceDataContext.Provider value={value}>{children}</FinanceDataContext.Provider>;
};
