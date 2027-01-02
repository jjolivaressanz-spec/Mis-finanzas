import React, { useMemo, useState } from 'react';
import {
  Pin,
  Search,
  StickyNote,
  Pencil,
  RotateCcw,
  Save,
  X,
  Loader2,
  PinOff,
  Landmark,
} from 'lucide-react';
import { useFinanceData } from '../contexts/FinanceDataContext';
import { formatCurrency, supabase } from '../services/supabase';
import { MovimientoRaw } from '../types';
import ComboBox from './ComboBox';

interface ManualEntriesProps {
  onNotify: (msg: string, type: 'success' | 'error' | 'info') => void;
}

const ManualEntries: React.FC<ManualEntriesProps> = ({ onNotify }) => {
  const {
    movimientos,
    cuentas,
    reglas,
    allCategories,
    loading,
    updateMovimientoLocal,
  } = useFinanceData();

  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'manual' | 'notes'>('all');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Modal de edición
  const [editingMov, setEditingMov] = useState<MovimientoRaw | null>(null);
  const [editCategoria, setEditCategoria] = useState('');
  const [editConcepto, setEditConcepto] = useState('');
  const [editNota, setEditNota] = useState('');
  const [saving, setSaving] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const cuentaById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of cuentas) map.set(c.id, c.alias);
    return map;
  }, [cuentas]);

  // Apuntes manuales o con nota, ordenados del más reciente al más antiguo
  const specialEntries = useMemo(() => {
    const list: MovimientoRaw[] = [];
    for (let i = movimientos.length - 1; i >= 0; i--) {
      const m = movimientos[i];
      if (m.clasificacion_manual || Boolean(m.nota && m.nota.trim())) {
        list.push(m);
      }
    }
    return list;
  }, [movimientos]);

  const totalManual = useMemo(
    () => specialEntries.filter((m) => m.clasificacion_manual).length,
    [specialEntries]
  );
  const totalNotes = useMemo(
    () => specialEntries.filter((m) => Boolean(m.nota && m.nota.trim())).length,
    [specialEntries]
  );

  const categoriesInList = useMemo(
    () =>
      Array.from(
        new Set<string>(specialEntries.map((m) => m.categoria || 'Sin clasificar'))
      ).sort((a, b) => a.localeCompare(b, 'es')),
    [specialEntries]
  );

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

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const qNum = q.replace(',', '.');

    return specialEntries.filter((m) => {
      if (typeFilter === 'manual' && !m.clasificacion_manual) return false;
      if (typeFilter === 'notes' && !(m.nota && m.nota.trim())) return false;
      if (categoryFilter && (m.categoria || 'Sin clasificar') !== categoryFilter) return false;

      if (q) {
        const inMov = m.movimiento.toLowerCase().includes(q);
        const inDatos = (m.mas_datos ?? '').toLowerCase().includes(q);
        const inCat = (m.categoria ?? '').toLowerCase().includes(q);
        const inConc = (m.concepto_reducido ?? '').toLowerCase().includes(q);
        const inNota = (m.nota ?? '').toLowerCase().includes(q);
        const impStr = Math.abs(m.importe).toFixed(2);
        const inImp = qNum.length >= 2 && impStr.includes(qNum);
        if (!inMov && !inDatos && !inCat && !inConc && !inNota && !inImp) return false;
      }
      return true;
    });
  }, [specialEntries, searchTerm, typeFilter, categoryFilter]);

  const openEditModal = (m: MovimientoRaw) => {
    setEditingMov(m);
    setEditCategoria(m.categoria || '');
    setEditConcepto(m.concepto_reducido || m.movimiento || '');
    setEditNota(m.nota || '');
  };

  const closeEditModal = () => {
    setEditingMov(null);
    setSaving(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMov) return;

    const nuevaCat = editCategoria.trim() || 'Sin clasificar';
    const nuevoConc = editConcepto.trim() || editingMov.movimiento;
    const nuevaNota = editNota.trim() || null;

    const cambioClasif =
      nuevaCat !== (editingMov.categoria || 'Sin clasificar') ||
      nuevoConc !== (editingMov.concepto_reducido || editingMov.movimiento);

    const nuevaManual = cambioClasif ? true : Boolean(editingMov.clasificacion_manual);

    setSaving(true);
    try {
      const { error } = await supabase
        .from('movimientos_bancarios')
        .update({
          categoria: nuevaCat,
          concepto_reducido: nuevoConc,
          nota: nuevaNota,
          clasificacion_manual: nuevaManual,
        })
        .eq('id', editingMov.id);

      if (error) throw error;

      updateMovimientoLocal(editingMov.id, {
        categoria: nuevaCat,
        concepto_reducido: nuevoConc,
        nota: nuevaNota,
        clasificacion_manual: nuevaManual,
      });

      onNotify(
        cambioClasif
          ? 'Apunte actualizado (clasificación manual protegida).'
          : 'Nota actualizada.',
        'success'
      );
      closeEditModal();
    } catch (err: any) {
      onNotify(err.message || 'No se pudo guardar el apunte', 'error');
      setSaving(false);
    }
  };

  const handleRestoreAutomatic = async (m: MovimientoRaw) => {
    setRestoringId(m.id);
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

      if (editingMov?.id === m.id) closeEditModal();
      onNotify(`Devuelto a clasificación automática (${categoriaAuto}).`, 'info');
    } catch (err: any) {
      onNotify(err.message || 'No se pudo restaurar la clasificación automática', 'error');
    } finally {
      setRestoringId(null);
    }
  };

  const hasFilters = Boolean(searchTerm || typeFilter !== 'all' || categoryFilter);

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Apuntes Manuales
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Revisa tus excepciones puntuales protegidas del diccionario y los movimientos con nota personal.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-[#007AFF]/10 text-[#007AFF] dark:text-[#4DA3FF] tabular-nums">
            <Pin className="w-3 h-3" />
            {totalManual} {totalManual === 1 ? 'manual' : 'manuales'}
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-700 dark:text-amber-400 tabular-nums">
            <StickyNote className="w-3 h-3" />
            {totalNotes} con nota
          </span>
        </div>
      </div>

      {/* Tarjeta principal */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
        {/* Barra de filtros */}
        <div className="px-5 py-3.5 border-b border-zinc-200/70 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-zinc-400" />
            <input
              type="text"
              placeholder="Buscar apunte, categoría, nota..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-9 pl-8 pr-7 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg text-[13px] text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex items-center p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200/70 dark:border-zinc-700/60">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'manual', label: 'Reclasificados' },
                { id: 'notes', label: 'Con nota' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`h-8 px-3 rounded-md text-xs font-medium transition-colors ${
                  typeFilter === opt.id
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                    : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {categoriesInList.length > 1 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 px-3 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg text-xs text-zinc-700 dark:text-zinc-200"
            >
              <option value="">Todas las categorías</option>
              {categoriesInList.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setTypeFilter('all');
                setCategoryFilter('');
              }}
              className="text-xs font-medium text-[#007AFF] hover:underline px-1.5"
            >
              Limpiar
            </button>
          )}

          <span className="ml-auto text-xs text-zinc-400 tabular-nums">
            Mostrando {filtered.length} de {specialEntries.length}
          </span>
        </div>

        {/* Contenido */}
        {loading && movimientos.length === 0 ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-zinc-100 dark:bg-zinc-800/60 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <PinOff className="w-9 h-9 text-zinc-300 dark:text-zinc-700 mb-3" />
            <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              {specialEntries.length === 0
                ? 'Sin apuntes manuales ni notas'
                : 'Sin resultados para estos filtros'}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mt-1 leading-relaxed">
              {specialEntries.length === 0
                ? 'Para reclasificar un movimiento concreto o añadirle una nota personal, haz clic en cualquier cifra desde Análisis Mensual/Anual o abre el buscador (⌘K) y pulsa el icono del lápiz.'
                : 'Prueba con otro texto de búsqueda o limpia los filtros activos.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-zinc-50/70 dark:bg-zinc-900 text-zinc-400 dark:text-zinc-500 text-[11px] uppercase tracking-wider font-medium border-b border-zinc-200/70 dark:border-zinc-800">
                <tr>
                  <th className="px-5 py-3 w-28">Fecha</th>
                  <th className="px-4 py-3">Apunte original</th>
                  <th className="px-4 py-3 w-52">Asignación</th>
                  <th className="px-4 py-3 w-60">Nota</th>
                  <th className="px-4 py-3 text-right w-32">Importe</th>
                  <th className="px-5 py-3 text-right w-28">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {filtered.map((m) => {
                  const isPositive = m.importe >= 0;
                  const cuentaAlias = m.cuenta_id ? cuentaById.get(m.cuenta_id) : null;
                  const isRestoring = restoringId === m.id;

                  return (
                    <tr
                      key={m.id}
                      className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                    >
                      <td className="px-5 py-3 text-xs tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap align-top">
                        {new Date(m.fecha).toLocaleDateString('es-ES', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                        {cuentas.length > 1 && cuentaAlias && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-zinc-400">
                            <Landmark className="w-2.5 h-2.5" />
                            <span className="truncate max-w-[90px]">{cuentaAlias}</span>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        <p className="text-[13px] font-medium text-zinc-800 dark:text-zinc-100">
                          {m.movimiento}
                        </p>
                        {m.mas_datos && (
                          <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5 line-clamp-1">
                            {m.mas_datos}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                            {m.categoria || 'Sin clasificar'}
                          </span>
                          {m.clasificacion_manual && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#007AFF]/10 text-[#007AFF] dark:text-[#4DA3FF]">
                              <Pin className="w-2.5 h-2.5" />
                              Manual
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5 truncate max-w-[200px]">
                          {m.concepto_reducido || m.movimiento}
                        </p>
                      </td>

                      <td className="px-4 py-3 align-top">
                        {m.nota && m.nota.trim() ? (
                          <div className="inline-flex items-start gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 text-[11px] text-amber-900 dark:text-amber-200 max-w-[230px]">
                            <StickyNote className="w-3 h-3 text-amber-500 shrink-0 mt-0.5" />
                            <span className="break-words">{m.nota}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-zinc-300 dark:text-zinc-700">—</span>
                        )}
                      </td>

                      <td
                        className={`px-4 py-3 text-right text-[13px] font-semibold tabular-nums whitespace-nowrap align-top ${
                          isPositive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        {isPositive ? '+' : ''}
                        {formatCurrency(m.importe)}
                      </td>

                      <td className="px-5 py-3 text-right whitespace-nowrap align-top">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(m)}
                            title="Editar categoría, concepto o nota"
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-[#007AFF] hover:bg-[#007AFF]/10 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {m.clasificacion_manual && (
                            <button
                              type="button"
                              disabled={isRestoring}
                              onClick={() => handleRestoreAutomatic(m)}
                              title="Volver a clasificación automática del diccionario"
                              className="p-1.5 rounded-lg text-[#007AFF] hover:bg-[#007AFF]/10 disabled:opacity-50 transition-colors"
                            >
                              {isRestoring ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de edición */}
      {editingMov && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 max-w-lg w-full">
            <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 flex justify-between items-center">
              <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-50">
                Editar apunte puntual
              </h3>
              <button
                type="button"
                onClick={closeEditModal}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/70 dark:border-zinc-800 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 break-words">
                    {editingMov.movimiento}
                  </p>
                  {editingMov.mas_datos && (
                    <p className="text-[11px] text-zinc-400 mt-0.5 break-words">
                      {editingMov.mas_datos}
                    </p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <p
                    className={`text-xs font-semibold tabular-nums ${
                      editingMov.importe >= 0 ? 'text-emerald-600' : 'text-zinc-800 dark:text-zinc-100'
                    }`}
                  >
                    {editingMov.importe >= 0 ? '+' : ''}
                    {formatCurrency(editingMov.importe)}
                  </p>
                  <p className="text-[10px] text-zinc-400 mt-0.5">
                    {new Date(editingMov.fecha).toLocaleDateString('es-ES')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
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
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Concepto reducido
                  </label>
                  <ComboBox
                    value={editConcepto}
                    onChange={setEditConcepto}
                    options={conceptsForEditCategory}
                    placeholder="Nombre corto"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Nota personal (opcional)
                </label>
                <input
                  type="text"
                  value={editNota}
                  onChange={(e) => setEditNota(e.target.value)}
                  placeholder="Ej: Regalo cumpleaños, factura fontanero..."
                  className="w-full h-9 px-3 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/25 focus:border-[#007AFF]"
                />
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                {editingMov.clasificacion_manual ? (
                  <button
                    type="button"
                    disabled={saving || restoringId === editingMov.id}
                    onClick={() => handleRestoreAutomatic(editingMov)}
                    className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Volver a automático
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeEditModal}
                    className="h-9 px-4 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-9 px-4 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    Guardar
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ManualEntries;
