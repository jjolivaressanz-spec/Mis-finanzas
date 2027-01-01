import React, { useState, useEffect, useMemo } from 'react';
import { supabase, formatCurrency } from '../services/supabase';
import { fetchTodosPaginado } from '../services/movimientos';
import { coincideAlgunaRegla } from '../services/clasificacion';
import { MovimientoRaw, DiccionarioItem } from '../types';
import {
  CheckCircle2,
  Search,
  Tag,
  Loader2,
  X,
  Plus,
  Calendar,
  Filter,
  Euro,
  RefreshCw,
} from 'lucide-react';

interface TrainingProps {
  onNotify: (msg: string, type: 'success' | 'error' | 'info') => void;
}

function primerDiaMesAnteriorISO(): string {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const y = prev.getFullYear();
  const m = String(prev.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

const Training: React.FC<TrainingProps> = ({ onNotify }) => {
  const [items, setItems] = useState<MovimientoRaw[]>([]);
  const [dictionary, setDictionary] = useState<DiccionarioItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState({
    search: '',
    startDate: primerDiaMesAnteriorISO(),
    endDate: '',
    minAmount: '',
  });

  const [selectedItem, setSelectedItem] = useState<MovimientoRaw | null>(null);
  const [formData, setFormData] = useState({
    patron: '',
    categoria: '',
    concepto_reducido: '',
    es_generica: false,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [processingMsg, setProcessingMsg] = useState('');

  const fetchData = async () => {
    setLoading(true);
    try {
      const [dictData, candidateMovs] = await Promise.all([
        fetchTodosPaginado<DiccionarioItem>((from, to) =>
          supabase
            .from('diccionario_categorias')
            .select('id, patron, categoria, concepto_reducido, es_generica')
            .order('concepto_reducido', { ascending: true })
            .range(from, to)
        ),
        fetchTodosPaginado<MovimientoRaw>((from, to) =>
          supabase
            .from('movimientos_bancarios')
            .select('id, fecha, movimiento, mas_datos, importe, categoria, concepto_reducido, anyo, mes')
            .or('categoria.eq.Sin clasificar,importe.gt.0')
            .order('fecha', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to)
        ),
      ]);

      const reglas = dictData.map((r) => ({ ...r, es_generica: Boolean(r.es_generica) }));
      setDictionary(reglas);

      const pendientes = candidateMovs.filter(
        (mov) => !coincideAlgunaRegla(mov.movimiento, reglas)
      );
      setItems(pendientes);
    } catch (err: any) {
      console.error(err);
      onNotify(err.message || 'Error cargando datos del sistema', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredItems = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const minVal = filters.minAmount ? parseFloat(filters.minAmount.replace(',', '.')) : NaN;

    return items.filter((item) => {
      if (q) {
        const inMov = item.movimiento.toLowerCase().includes(q);
        const inDatos = (item.mas_datos ?? '').toLowerCase().includes(q);
        if (!inMov && !inDatos) return false;
      }
      const fechaISO = String(item.fecha).slice(0, 10);
      if (filters.startDate && fechaISO < filters.startDate) return false;
      if (filters.endDate && fechaISO > filters.endDate) return false;
      if (!isNaN(minVal) && Math.abs(Number(item.importe)) < minVal) return false;
      return true;
    });
  }, [items, filters]);

  const openModal = (item: MovimientoRaw) => {
    setSelectedItem(item);
    setFormData({
      patron: item.movimiento.slice(0, 30).trim(),
      categoria: '',
      concepto_reducido: item.movimiento.slice(0, 25).trim(),
      es_generica: false,
    });
  };

  const closeModal = () => {
    setSelectedItem(null);
    setIsSubmitting(false);
    setProcessingMsg('');
  };

  const handleClassify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;

    const patron = formData.patron.trim();
    const categoria = formData.categoria.trim();
    const concepto = formData.concepto_reducido.trim() || categoria;

    if (!patron) {
      onNotify('Escribe un patrón de identificación.', 'error');
      return;
    }
    if (!categoria) {
      onNotify('Escribe o selecciona una categoría.', 'error');
      return;
    }
    if (patron.includes('%')) {
      onNotify('El patrón no debe contener el símbolo %.', 'error');
      return;
    }

    setIsSubmitting(true);
    setProcessingMsg('Guardando nueva regla...');

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        throw new Error('No se pudo obtener el usuario autenticado.');
      }

      const { error: insertError } = await supabase.from('diccionario_categorias').insert([
        {
          patron,
          categoria,
          concepto_reducido: concepto,
          es_generica: formData.es_generica,
          user_id: userData.user.id,
        },
      ]);

      if (insertError) throw insertError;

      setProcessingMsg('Aplicando regla al histórico...');
      const { error: rpcError } = await supabase.rpc('reprocesar_todo_diccionario');
      if (rpcError) throw rpcError;

      onNotify(`Regla creada para "${concepto}". Sistema actualizado.`, 'success');
      closeModal();
      await fetchData();
    } catch (err: any) {
      console.error(err);
      onNotify(err.message || 'Error al guardar la clasificación', 'error');
      setIsSubmitting(false);
    }
  };

  const uniqueCategories = useMemo(
    () =>
      Array.from(new Set<string>(dictionary.map((d) => d.categoria).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'es')
      ),
    [dictionary]
  );

  const suggestedConcepts = useMemo(() => {
    if (!formData.categoria.trim()) return [];
    const catLower = formData.categoria.trim().toLowerCase();
    return Array.from(
      new Set<string>(
        dictionary
          .filter((item) => item.categoria.toLowerCase() === catLower)
          .map((item) => item.concepto_reducido)
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b, 'es'));
  }, [dictionary, formData.categoria]);

  const hasFilters = Boolean(
    filters.search || filters.startDate || filters.endDate || filters.minAmount
  );

  return (
    <div className="space-y-6 pb-8">
      {/* Cabecera limpia */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Entrenar Clasificador
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Define reglas para los movimientos que no coinciden con ninguna regla (incluye ingresos sin regla).
          </p>
        </div>
        <button
          onClick={fetchData}
          disabled={loading}
          className="h-9 px-3.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-700 dark:text-zinc-200 text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-zinc-500 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {/* Main Card */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
        {/* Filters Toolbar */}
        <div className="px-5 py-3.5 border-b border-zinc-200/70 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-zinc-400" />
              <input
                type="text"
                placeholder="Buscar en descripción..."
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                className="w-full h-9 pl-8 pr-7 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg text-[13px] text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
              {filters.search && (
                <button
                  type="button"
                  onClick={() => setFilters({ ...filters, search: '' })}
                  className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 h-9 bg-white dark:bg-zinc-950 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800">
              <Calendar className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="text-xs text-zinc-400">Desde</span>
              <input
                type="date"
                value={filters.startDate}
                onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
                className="bg-transparent border-none text-xs p-0 focus:ring-0 text-zinc-700 dark:text-zinc-200"
              />
              <span className="text-zinc-200 dark:text-zinc-700">|</span>
              <span className="text-xs text-zinc-400">Hasta</span>
              <input
                type="date"
                value={filters.endDate}
                onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
                className="bg-transparent border-none text-xs p-0 focus:ring-0 text-zinc-700 dark:text-zinc-200"
              />
            </div>

            <div className="flex items-center gap-1.5 h-9 bg-white dark:bg-zinc-950 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800">
              <Euro className="w-3.5 h-3.5 text-zinc-400" />
              <input
                type="number"
                step="any"
                placeholder="Importe ≥"
                value={filters.minAmount}
                onChange={(e) => setFilters({ ...filters, minAmount: e.target.value })}
                className="bg-transparent border-none text-xs p-0 focus:ring-0 text-zinc-700 dark:text-zinc-200 w-20"
              />
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={() =>
                  setFilters({ search: '', startDate: '', endDate: '', minAmount: '' })
                }
                className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 font-medium px-2"
              >
                Limpiar
              </button>
            )}
          </div>

          <div className="flex items-center text-xs text-zinc-400 tabular-nums">
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin mr-2" />}
            {hasFilters
              ? `Mostrando ${filteredItems.length} de ${items.length} pendientes`
              : `Pendientes de revisión: ${items.length}`}
          </div>
        </div>

        {items.length === 0 && !loading ? (
          <div className="p-14 text-center">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-500/10 mb-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h4 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Todo clasificado
            </h4>
            <p className="text-xs text-zinc-500 mt-1">
              No hay movimientos pendientes de revisión.
            </p>
          </div>
        ) : filteredItems.length === 0 && !loading ? (
          <div className="p-14 text-center">
            <Filter className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mx-auto mb-3" />
            <h4 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Sin resultados
            </h4>
            <p className="text-xs text-zinc-500 mt-1">
              Ningún movimiento coincide con los filtros actuales. Prueba a limpiar el filtro de fecha.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-zinc-50/70 dark:bg-zinc-900 border-b border-zinc-200/70 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500 font-medium">
                <tr>
                  <th className="px-5 py-3">Fecha</th>
                  <th className="px-5 py-3">Descripción original</th>
                  <th className="px-5 py-3 text-right">Importe</th>
                  <th className="px-5 py-3 text-right w-28">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {filteredItems.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/30 transition-colors"
                  >
                    <td className="px-5 py-3 text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                      {new Date(item.fecha).toLocaleDateString('es-ES')}
                    </td>
                    <td className="px-5 py-3">
                      <div className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100 font-mono">
                        {item.movimiento}
                      </div>
                      {item.mas_datos && (
                        <div className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5 truncate max-w-xl">
                          {item.mas_datos}
                        </div>
                      )}
                    </td>
                    <td
                      className={`px-5 py-3 text-[13px] text-right tabular-nums font-medium whitespace-nowrap ${
                        Number(item.importe) >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(Number(item.importe))}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        onClick={() => openModal(item)}
                        className="inline-flex items-center gap-1.5 h-7 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 hover:bg-zinc-200/80 dark:bg-zinc-800 dark:hover:bg-zinc-700 rounded-md transition-colors"
                      >
                        <Tag className="w-3 h-3" />
                        Clasificar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Classification Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 flex justify-between items-center">
              <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-50">
                Nueva regla de clasificación
              </h3>
              <button
                onClick={closeModal}
                disabled={isSubmitting}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleClassify} className="p-6 space-y-4">
              <div className="bg-zinc-50 dark:bg-zinc-800/50 p-3.5 rounded-xl border border-zinc-200/70 dark:border-zinc-800">
                <span className="font-medium block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                  Movimiento a clasificar
                </span>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 font-mono break-words">
                      {selectedItem.movimiento}
                    </p>
                    {selectedItem.mas_datos && (
                      <p className="text-[11px] text-zinc-500 mt-1">{selectedItem.mas_datos}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-xs tabular-nums font-semibold ${
                        Number(selectedItem.importe) >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(Number(selectedItem.importe))}
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {new Date(selectedItem.fecha).toLocaleDateString('es-ES')}
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Patrón de identificación
                </label>
                <input
                  type="text"
                  required
                  value={formData.patron}
                  onChange={(e) => setFormData({ ...formData, patron: e.target.value })}
                  className="w-full h-9 px-3 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-sm font-mono"
                  placeholder="Ej: NATURGY"
                />
                <p className="text-[11px] text-zinc-500 mt-1">
                  {formData.es_generica
                    ? 'Coincide en cualquier parte del texto (ej. "REPSOL" en "REPSOL ESTACION 4521").'
                    : 'Coincide solo como palabra completa. El patrón más largo tiene prioridad.'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Categoría
                </label>
                <input
                  type="text"
                  required
                  value={formData.categoria}
                  onChange={(e) => setFormData({ ...formData, categoria: e.target.value })}
                  className="w-full h-9 px-3 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-sm"
                  placeholder="Selecciona o escribe una categoría..."
                  list="categorias-sugeridas"
                />
                <datalist id="categorias-sugeridas">
                  {uniqueCategories.length > 0 ? (
                    uniqueCategories.map((cat) => <option key={cat} value={cat} />)
                  ) : (
                    <>
                      <option value="Alimentación" />
                      <option value="Vivienda" />
                      <option value="Recibos" />
                      <option value="Automóvil" />
                      <option value="Ocio" />
                      <option value="Salud" />
                      <option value="Ingresos" />
                    </>
                  )}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Concepto reducido
                </label>
                <input
                  type="text"
                  value={formData.concepto_reducido}
                  onChange={(e) => setFormData({ ...formData, concepto_reducido: e.target.value })}
                  className="w-full h-9 px-3 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-sm"
                  placeholder="Nombre corto (si está vacío, se usará la categoría)"
                  list="conceptos-sugeridos"
                />
                <datalist id="conceptos-sugeridos">
                  {suggestedConcepts.map((concepto) => (
                    <option key={concepto} value={concepto} />
                  ))}
                </datalist>
              </div>

              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/70 dark:border-zinc-800">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.es_generica}
                    onChange={(e) => setFormData({ ...formData, es_generica: e.target.checked })}
                    className="mt-0.5 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-500 w-4 h-4"
                  />
                  <div>
                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 block">
                      Marcar como genérica
                    </span>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug block mt-0.5">
                      Busca el patrón en cualquier parte del texto (solo para patrones inequívocos como &quot;REPSOL&quot;).
                    </span>
                  </div>
                </label>
              </div>

              <div className="pt-2 flex gap-2.5 justify-end">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSubmitting}
                  className="h-9 px-4 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-9 px-4 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {processingMsg || 'Procesando...'}
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      Guardar y aplicar
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Training;
