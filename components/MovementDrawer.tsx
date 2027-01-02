import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Search,
  Calendar,
  ArrowUpRight,
  ArrowDownRight,
  SlidersHorizontal,
  Landmark,
  FileSearch,
  Pencil,
  StickyNote,
  Save,
  RotateCcw,
  Loader2,
  Pin,
} from 'lucide-react';
import { useFinanceData } from '../contexts/FinanceDataContext';
import { formatCurrency, supabase } from '../services/supabase';
import { clasificarFlujo, normalizarOrigen, round2 } from '../utils/financeNetting';
import { MovimientoRaw } from '../types';
import ComboBox from './ComboBox';

export interface MovementDrawerFilter {
  title: string;
  subtitle?: string;
  mode: 'search' | 'drilldown';
  accountId?: string | null;
  year?: number;
  month?: number; // 1..12
  category?: string;
  concept?: string;
  originKey?: string;
  flowType?: 'income' | 'expense';
  compensarDevoluciones?: boolean;
}

interface MovementDrawerProps {
  filter: MovementDrawerFilter | null;
  onClose: () => void;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info') => void;
}

const PAGE_STEP = 80;

const MovementDrawer: React.FC<MovementDrawerProps> = ({ filter, onClose, onNotify }) => {
  const {
    movimientos,
    cuentas,
    reglas,
    allCategories,
    compensarDevoluciones: globalCompensar,
    updateMovimientoLocal,
  } = useFinanceData();

  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [onlyAnnotated, setOnlyAnnotated] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showExtraFilters, setShowExtraFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  // Estado del editor inline de un apunte puntual
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategoria, setEditCategoria] = useState('');
  const [editConcepto, setEditConcepto] = useState('');
  const [editNota, setEditNota] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [restoringAuto, setRestoringAuto] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const isSearchMode = filter?.mode === 'search';
  const useCompensar = filter?.compensarDevoluciones ?? globalCompensar;

  useEffect(() => {
    if (!filter) return;
    setQuery('');
    setCatFilter('');
    setAccountFilter(filter.accountId ?? '');
    setTypeFilter('all');
    setOnlyAnnotated(false);
    setStartDate('');
    setEndDate('');
    setShowExtraFilters(false);
    setVisibleCount(PAGE_STEP);
    setEditingId(null);

    if (filter.mode === 'search') {
      const timer = setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => clearTimeout(timer);
    }
  }, [filter]);

  useEffect(() => {
    if (!filter) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (editingId) setEditingId(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filter, editingId, onClose]);

  const cuentaById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of cuentas) map.set(c.id, c.alias);
    return map;
  }, [cuentas]);

  const conceptsForEditCategory = useMemo(() => {
    if (!editCategoria.trim()) return [];
    const catLower = editCategoria.trim().toLowerCase();
    const set = new Set<string>();
    for (const r of reglas) {
      if (r.categoria.toLowerCase() === catLower && r.concepto_reducido) {
        set.add(r.concepto_reducido);
      }
    }
    for (const m of movimientos) {
      if ((m.categoria ?? '').toLowerCase() === catLower && m.concepto_reducido) {
        set.add(m.concepto_reducido);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [reglas, movimientos, editCategoria]);

  const startEditing = (m: MovimientoRaw) => {
    setEditingId(m.id);
    setEditCategoria(m.categoria || '');
    setEditConcepto(m.concepto_reducido || m.movimiento || '');
    setEditNota(m.nota || '');
  };

  const cancelEditing = () => {
    setEditingId(null);
    setSavingEdit(false);
    setRestoringAuto(false);
  };

  const handleSaveEdit = async (m: MovimientoRaw) => {
    const nuevaCat = editCategoria.trim() || 'Sin clasificar';
    const nuevoConc = editConcepto.trim() || m.movimiento;
    const nuevaNota = editNota.trim() || null;

    const cambioClasificacion =
      nuevaCat !== (m.categoria || 'Sin clasificar') ||
      nuevoConc !== (m.concepto_reducido || m.movimiento);

    const nuevaManual = cambioClasificacion ? true : Boolean(m.clasificacion_manual);

    setSavingEdit(true);
    try {
      const { error } = await supabase
        .from('movimientos_bancarios')
        .update({
          categoria: nuevaCat,
          concepto_reducido: nuevoConc,
          nota: nuevaNota,
          clasificacion_manual: nuevaManual,
        })
        .eq('id', m.id);

      if (error) throw error;

      updateMovimientoLocal(m.id, {
        categoria: nuevaCat,
        concepto_reducido: nuevoConc,
        nota: nuevaNota,
        clasificacion_manual: nuevaManual,
      });

      setEditingId(null);
      onNotify?.(
        cambioClasificacion
          ? 'Movimiento reclasificado manualmente (protegido frente al diccionario).'
          : 'Nota actualizada.',
        'success'
      );
    } catch (err: any) {
      onNotify?.(err.message || 'No se pudo guardar el cambio', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRestoreAutomatic = async (m: MovimientoRaw) => {
    setRestoringAuto(true);
    try {
      const { data, error } = await supabase.rpc('reclasificar_movimiento_automatico', {
        p_movimiento_id: m.id,
      });
      if (error) throw error;

      const updated = Array.isArray(data) ? data[0] : data;
      const categoriaAuto = updated?.categoria ?? m.categoria;
      const conceptoAuto = updated?.concepto_reducido ?? m.movimiento;

      updateMovimientoLocal(m.id, {
        categoria: categoriaAuto,
        concepto_reducido: conceptoAuto,
        clasificacion_manual: false,
      });

      setEditingId(null);
      onNotify?.(`Restaurado a clasificación automática (${categoriaAuto}).`, 'info');
    } catch (err: any) {
      onNotify?.(err.message || 'No se pudo restaurar la clasificación automática', 'error');
    } finally {
      setRestoringAuto(false);
    }
  };

  const baseMatches = useMemo(() => {
    if (!filter) return [];
    const results: typeof movimientos = [];

    // Recorremos de más reciente a más antiguo (movimientos está ordenado ASC por fecha)
    for (let i = movimientos.length - 1; i >= 0; i--) {
      const m = movimientos[i];

      if (filter.mode === 'drilldown') {
        if (filter.accountId && m.cuenta_id !== filter.accountId) continue;
        if (filter.year !== undefined && m.anyo !== filter.year) continue;
        if (filter.month !== undefined && m.mes !== filter.month) continue;

        if (filter.flowType) {
          const { tipo } = clasificarFlujo(m, useCompensar);
          if (tipo !== filter.flowType) continue;
        }

        if (filter.category !== undefined) {
          const cat = m.categoria || 'Sin clasificar';
          if (cat !== filter.category) continue;
        }

        if (filter.concept !== undefined) {
          const concept = m.concepto_reducido || m.movimiento || 'Varios';
          if (concept !== filter.concept) continue;
        }

        if (filter.originKey !== undefined) {
          const { key } = normalizarOrigen(m.movimiento);
          if (key !== filter.originKey) continue;
        }
      }

      results.push(m);
    }

    return results;
  }, [filter, movimientos, useCompensar]);

  const filteredMatches = useMemo(() => {
    if (!filter) return [];
    const q = query.trim().toLowerCase();
    const qNumeric = q.replace(',', '.');

    return baseMatches.filter((m) => {
      if (isSearchMode) {
        if (accountFilter && m.cuenta_id !== accountFilter) return false;
        if (catFilter && (m.categoria || 'Sin clasificar') !== catFilter) return false;
        if (typeFilter === 'income' && m.importe < 0) return false;
        if (typeFilter === 'expense' && m.importe >= 0) return false;
        if (onlyAnnotated && !m.nota && !m.clasificacion_manual) return false;
        const fechaISO = String(m.fecha).slice(0, 10);
        if (startDate && fechaISO < startDate) return false;
        if (endDate && fechaISO > endDate) return false;
      }

      if (q) {
        const inMov = m.movimiento.toLowerCase().includes(q);
        const inDatos = (m.mas_datos ?? '').toLowerCase().includes(q);
        const inConc = (m.concepto_reducido ?? '').toLowerCase().includes(q);
        const inCat = (m.categoria ?? '').toLowerCase().includes(q);
        const inNota = (m.nota ?? '').toLowerCase().includes(q);
        const impStr = Math.abs(m.importe).toFixed(2);
        const inImp =
          qNumeric.length >= 2 &&
          /^\d+(\.\d*)?$/.test(qNumeric) &&
          (impStr.includes(qNumeric) || String(Math.abs(m.importe)).includes(qNumeric));

        if (!inMov && !inDatos && !inConc && !inCat && !inNota && !inImp) return false;
      }

      return true;
    });
  }, [
    filter,
    baseMatches,
    isSearchMode,
    accountFilter,
    catFilter,
    typeFilter,
    onlyAnnotated,
    startDate,
    endDate,
    query,
  ]);

  const summary = useMemo(() => {
    let ingresos = 0;
    let gastos = 0;
    let drillTotal = 0;

    for (const m of filteredMatches) {
      if (filter?.mode === 'drilldown' && filter.flowType) {
        const { aporte } = clasificarFlujo(m, useCompensar);
        drillTotal += aporte;
      }
      if (m.importe >= 0) ingresos += m.importe;
      else gastos += Math.abs(m.importe);
    }

    return {
      ingresos: round2(ingresos),
      gastos: round2(gastos),
      neto: round2(ingresos - gastos),
      drillTotal: round2(drillTotal),
    };
  }, [filteredMatches, filter, useCompensar]);

  if (!filter) return null;

  const visibleItems = filteredMatches.slice(0, visibleCount);
  const remaining = filteredMatches.length - visibleItems.length;
  const hasSearchExtras = Boolean(
    accountFilter || catFilter || typeFilter !== 'all' || onlyAnnotated || startDate || endDate
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-zinc-950/45 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={filter.title}
    >
      <div
        className="w-full max-w-xl h-full bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-zinc-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50 truncate">
              {filter.title}
            </h2>
            {filter.subtitle && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                {filter.subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
            aria-label="Cerrar panel"
            title="Cerrar (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barra de resumen */}
        <div className="px-5 py-3 bg-zinc-50/80 dark:bg-zinc-950/40 border-b border-zinc-200/70 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            <strong className="text-zinc-800 dark:text-zinc-200">
              {filteredMatches.length.toLocaleString('es-ES')}
            </strong>{' '}
            {filteredMatches.length === 1 ? 'apunte' : 'apuntes'}
          </span>

          {filter.mode === 'drilldown' && filter.flowType ? (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-zinc-400 uppercase tracking-wider">Total</span>
              <span
                className={`text-sm font-semibold tabular-nums ${
                  filter.flowType === 'income' || summary.drillTotal < 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-zinc-900 dark:text-zinc-50'
                }`}
              >
                {formatCurrency(summary.drillTotal)}
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
              {summary.ingresos > 0 && (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                  <ArrowUpRight className="w-3 h-3" />
                  {formatCurrency(summary.ingresos)}
                </span>
              )}
              {summary.gastos > 0 && (
                <span className="inline-flex items-center gap-1 text-zinc-700 dark:text-zinc-300 font-medium">
                  <ArrowDownRight className="w-3 h-3 text-rose-500" />
                  {formatCurrency(summary.gastos)}
                </span>
              )}
              <span
                className={`font-semibold ${
                  summary.neto >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                Neto {formatCurrency(summary.neto)}
              </span>
            </div>
          )}
        </div>

        {/* Buscador y filtros */}
        {(isSearchMode || baseMatches.length > 5) && (
          <div className="px-5 py-3 border-b border-zinc-200/70 dark:border-zinc-800 space-y-2.5 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setVisibleCount(PAGE_STEP);
                  }}
                  placeholder={
                    isSearchMode
                      ? 'Buscar comercio, concepto, categoría, nota o importe...'
                      : 'Filtrar dentro de estos apuntes...'
                  }
                  className="w-full h-9 pl-8 pr-8 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/25 focus:border-[#007AFF]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-600"
                    aria-label="Limpiar búsqueda"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {isSearchMode && (
                <button
                  type="button"
                  onClick={() => setShowExtraFilters((v) => !v)}
                  className={`h-9 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors shrink-0 ${
                    showExtraFilters || hasSearchExtras
                      ? 'bg-[#007AFF]/10 border-[#007AFF]/30 text-[#007AFF] dark:text-[#4DA3FF]'
                      : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-zinc-300'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Filtros
                </button>
              )}
            </div>

            {isSearchMode && showExtraFilters && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <select
                  value={catFilter}
                  onChange={(e) => {
                    setCatFilter(e.target.value);
                    setVisibleCount(PAGE_STEP);
                  }}
                  className="h-8 px-2.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-200"
                >
                  <option value="">Todas las categorías</option>
                  {allCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value="Sin clasificar">Sin clasificar</option>
                </select>

                <div className="flex items-center gap-1 bg-zinc-100/80 dark:bg-zinc-800/70 p-0.5 rounded-lg">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'expense', label: 'Gastos' },
                      { id: 'income', label: 'Ingresos' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTypeFilter(opt.id);
                        setVisibleCount(PAGE_STEP);
                      }}
                      className={`flex-1 h-7 rounded-md text-[11px] font-medium transition-colors ${
                        typeFilter === opt.id
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                          : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {cuentas.length > 1 && (
                  <select
                    value={accountFilter}
                    onChange={(e) => {
                      setAccountFilter(e.target.value);
                      setVisibleCount(PAGE_STEP);
                    }}
                    className="h-8 px-2.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-200 sm:col-span-2"
                  >
                    <option value="">Todas las cuentas</option>
                    {cuentas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.alias}
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex items-center gap-1.5 h-8 bg-white dark:bg-zinc-950 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800">
                  <Calendar className="w-3 h-3 text-zinc-400 shrink-0" />
                  <span className="text-[11px] text-zinc-400">Desde</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="bg-transparent border-none text-[11px] p-0 focus:ring-0 text-zinc-700 dark:text-zinc-200 w-full"
                  />
                </div>

                <div className="flex items-center gap-1.5 h-8 bg-white dark:bg-zinc-950 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800">
                  <Calendar className="w-3 h-3 text-zinc-400 shrink-0" />
                  <span className="text-[11px] text-zinc-400">Hasta</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="bg-transparent border-none text-[11px] p-0 focus:ring-0 text-zinc-700 dark:text-zinc-200 w-full"
                  />
                </div>

                <div className="sm:col-span-2 flex items-center justify-between pt-0.5">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={onlyAnnotated}
                      onChange={(e) => {
                        setOnlyAnnotated(e.target.checked);
                        setVisibleCount(PAGE_STEP);
                      }}
                      className="rounded border-zinc-300 text-[#007AFF] focus:ring-[#007AFF]/30"
                    />
                    Solo apuntes con nota o reclasificados manualmente
                  </label>
                  {hasSearchExtras && (
                    <button
                      type="button"
                      onClick={() => {
                        setCatFilter('');
                        setAccountFilter('');
                        setTypeFilter('all');
                        setOnlyAnnotated(false);
                        setStartDate('');
                        setEndDate('');
                      }}
                      className="text-[11px] font-medium text-[#007AFF] hover:underline"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Lista de apuntes */}
        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/70">
          {visibleItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 px-6 text-center text-zinc-400">
              <FileSearch className="w-9 h-9 mb-2.5 opacity-35" />
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                No se encontraron apuntes
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                Prueba con otro término de búsqueda o amplía los filtros.
              </p>
            </div>
          ) : (
            <>
              {visibleItems.map((m) => {
                const isPositive = m.importe >= 0;
                const cuentaAlias = m.cuenta_id ? cuentaById.get(m.cuenta_id) : null;
                const isEditing = editingId === m.id;

                return (
                  <div
                    key={m.id}
                    className={`px-5 py-3 transition-colors ${
                      isEditing
                        ? 'bg-[#007AFF]/[0.04] dark:bg-[#007AFF]/[0.08]'
                        : 'hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 group'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                          <span className="tabular-nums font-medium text-zinc-500 dark:text-zinc-400">
                            {new Date(m.fecha).toLocaleDateString('es-ES', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                          {cuentas.length > 1 && cuentaAlias && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-[10px]">
                              <Landmark className="w-2.5 h-2.5" />
                              {cuentaAlias}
                            </span>
                          )}
                        </div>

                        <p className="text-[13px] font-medium text-zinc-800 dark:text-zinc-100 mt-0.5 break-words">
                          {m.movimiento}
                        </p>

                        {m.mas_datos && (
                          <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5 break-words">
                            {m.mas_datos}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                            {m.categoria || 'Sin clasificar'}
                          </span>
                          {m.clasificacion_manual && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#007AFF]/10 text-[#007AFF] dark:text-[#4DA3FF]"
                              title="Reclasificado manualmente (no se sobrescribe al reprocesar el diccionario)"
                            >
                              <Pin className="w-2.5 h-2.5" />
                              Manual
                            </span>
                          )}
                          {m.concepto_reducido && m.concepto_reducido !== m.movimiento && (
                            <span className="text-[10px] text-zinc-400 dark:text-zinc-500 truncate max-w-[200px]">
                              · {m.concepto_reducido}
                            </span>
                          )}
                        </div>

                        {m.nota && !isEditing && (
                          <div className="mt-2 inline-flex items-start gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 text-[11px] text-amber-900 dark:text-amber-200 max-w-full">
                            <StickyNote className="w-3 h-3 text-amber-500 shrink-0 mt-0.5" />
                            <span className="break-words">{m.nota}</span>
                          </div>
                        )}
                      </div>

                      <div className="text-right shrink-0 flex flex-col items-end">
                        <div className="flex items-center gap-1.5">
                          <p
                            className={`text-[13px] font-semibold tabular-nums ${
                              isPositive
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-zinc-900 dark:text-zinc-100'
                            }`}
                          >
                            {isPositive ? '+' : ''}
                            {formatCurrency(m.importe)}
                          </p>
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => startEditing(m)}
                              title="Reclasificar este apunte o añadir nota"
                              className="p-1 rounded-md text-zinc-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:text-[#007AFF] hover:bg-[#007AFF]/10 transition-all"
                              aria-label="Editar apunte"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        {m.saldo !== null && m.saldo !== undefined && (
                          <p className="text-[10px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 mt-1">
                            Saldo {formatCurrency(m.saldo)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Editor inline puntual */}
                    {isEditing && (
                      <div className="mt-3 pt-3 border-t border-[#007AFF]/20 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                              Categoría
                            </label>
                            <ComboBox
                              value={editCategoria}
                              onChange={setEditCategoria}
                              options={allCategories}
                              placeholder="Selecciona o escribe categoría"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                              Concepto reducido
                            </label>
                            <ComboBox
                              value={editConcepto}
                              onChange={setEditConcepto}
                              options={conceptsForEditCategory}
                              placeholder="Ej: Regalo, Amazon, Bizum..."
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                            Nota personal (opcional)
                          </label>
                          <input
                            type="text"
                            value={editNota}
                            onChange={(e) => setEditNota(e.target.value)}
                            placeholder="Ej: Regalo cumpleaños, factura fontanero..."
                            className="w-full h-9 px-3 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/25 focus:border-[#007AFF]"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div>
                            {m.clasificacion_manual && (
                              <button
                                type="button"
                                disabled={savingEdit || restoringAuto}
                                onClick={() => handleRestoreAutomatic(m)}
                                className="h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                                title="Quitar reclasificación manual y volver a aplicar las reglas del diccionario"
                              >
                                {restoringAuto ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <RotateCcw className="w-3 h-3" />
                                )}
                                Volver a automático
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-2 ml-auto">
                            <button
                              type="button"
                              disabled={savingEdit || restoringAuto}
                              onClick={cancelEditing}
                              className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={savingEdit || restoringAuto}
                              onClick={() => handleSaveEdit(m)}
                              className="h-8 px-3.5 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                            >
                              {savingEdit ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Save className="w-3 h-3" />
                              )}
                              Guardar
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {remaining > 0 && (
                <div className="p-4 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((n) => n + PAGE_STEP)}
                    className="h-8 px-4 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors"
                  >
                    Mostrar {Math.min(remaining, PAGE_STEP)} más ({remaining} restantes)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default MovementDrawer;
