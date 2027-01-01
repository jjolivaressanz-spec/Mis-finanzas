import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../services/supabase';
import { fetchTodosPaginado } from '../services/movimientos';
import { DiccionarioItem } from '../types';
import {
  Search,
  Edit3,
  Trash2,
  X,
  Save,
  Loader2,
  AlertTriangle,
  RefreshCw,
  Plus,
} from 'lucide-react';

interface DictionaryManagerProps {
  onNotify: (msg: string, type: 'success' | 'error' | 'info') => void;
}

interface RuleFormState {
  id: string | null;
  patron: string;
  categoria: string;
  concepto_reducido: string;
  es_generica: boolean;
}

const emptyForm: RuleFormState = {
  id: null,
  patron: '',
  categoria: '',
  concepto_reducido: '',
  es_generica: false,
};

const DictionaryManager: React.FC<DictionaryManagerProps> = ({ onNotify }) => {
  const [rules, setRules] = useState<DiccionarioItem[]>([]);
  const [allCategories, setAllCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [originFilter, setOriginFilter] = useState<'' | 'genericas' | 'personalizadas'>('');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [form, setForm] = useState<RuleFormState>(emptyForm);
  const [isSaving, setIsSaving] = useState(false);

  const [deletingRule, setDeletingRule] = useState<DiccionarioItem | null>(null);
  const [isReprocessing, setIsReprocessing] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [rulesData, movCatsData] = await Promise.all([
        fetchTodosPaginado<DiccionarioItem>((from, to) =>
          supabase
            .from('diccionario_categorias')
            .select('id, patron, categoria, concepto_reducido, es_generica, user_id')
            .order('categoria', { ascending: true })
            .order('patron', { ascending: true })
            .range(from, to)
        ),
        fetchTodosPaginado<{ categoria: string | null }>((from, to) =>
          supabase
            .from('movimientos_bancarios')
            .select('categoria')
            .not('categoria', 'is', null)
            .range(from, to)
        ),
      ]);

      const normalizedRules = rulesData.map((r) => ({
        ...r,
        es_generica: Boolean(r.es_generica),
      }));
      setRules(normalizedRules);

      const catsFromRules = normalizedRules.map((r) => r.categoria).filter(Boolean);
      const catsFromMovs = movCatsData
        .map((m) => m.categoria)
        .filter((c): c is string => Boolean(c));
      const uniqueCats = Array.from(new Set<string>([...catsFromRules, ...catsFromMovs]))
        .filter((c) => c !== 'Sin clasificar')
        .sort((a, b) => a.localeCompare(b, 'es'));

      setAllCategories(uniqueCats);
    } catch (err: any) {
      console.error(err);
      onNotify(err.message || 'Error al cargar datos del diccionario', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ruleCategories = useMemo(
    () =>
      Array.from(new Set<string>(rules.map((r) => r.categoria).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'es')
      ),
    [rules]
  );

  const filteredRules = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rules.filter((r) => {
      const matchSearch =
        !q ||
        r.patron.toLowerCase().includes(q) ||
        r.categoria.toLowerCase().includes(q) ||
        (r.concepto_reducido ?? '').toLowerCase().includes(q);
      const matchCat = !categoryFilter || r.categoria === categoryFilter;
      const matchOrigin =
        !originFilter ||
        (originFilter === 'genericas' && r.es_generica) ||
        (originFilter === 'personalizadas' && !r.es_generica);
      return matchSearch && matchCat && matchOrigin;
    });
  }, [rules, searchTerm, categoryFilter, originFilter]);

  const suggestedConcepts = useMemo(() => {
    if (!form.categoria.trim()) return [];
    const catLower = form.categoria.trim().toLowerCase();
    return Array.from(
      new Set<string>(
        rules
          .filter((r) => r.categoria.toLowerCase() === catLower)
          .map((r) => r.concepto_reducido)
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b, 'es'));
  }, [rules, form.categoria]);

  const openCreateModal = () => {
    setForm(emptyForm);
    setFormModalOpen(true);
  };

  const openEditModal = (rule: DiccionarioItem) => {
    setForm({
      id: rule.id,
      patron: rule.patron,
      categoria: rule.categoria,
      concepto_reducido: rule.concepto_reducido,
      es_generica: Boolean(rule.es_generica),
    });
    setFormModalOpen(true);
  };

  const closeFormModal = () => {
    setFormModalOpen(false);
    setForm(emptyForm);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const patron = form.patron.trim();
    const categoria = form.categoria.trim();
    const concepto = form.concepto_reducido.trim() || categoria;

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

    const duplicate = rules.find(
      (r) => r.patron.toLowerCase() === patron.toLowerCase() && r.id !== form.id
    );
    if (duplicate) {
      onNotify(`Ya existe una regla para el patrón "${duplicate.patron}".`, 'error');
      return;
    }

    setIsSaving(true);
    try {
      if (form.id) {
        const { error } = await supabase
          .from('diccionario_categorias')
          .update({
            patron,
            categoria,
            concepto_reducido: concepto,
            es_generica: form.es_generica,
          })
          .eq('id', form.id);

        if (error) throw error;
        onNotify('Regla actualizada correctamente', 'success');
      } else {
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (userError || !userData.user) {
          throw new Error('No se pudo obtener el usuario autenticado.');
        }

        const { error } = await supabase.from('diccionario_categorias').insert([
          {
            patron,
            categoria,
            concepto_reducido: concepto,
            es_generica: form.es_generica,
            user_id: userData.user.id,
          },
        ]);

        if (error) throw error;
        onNotify('Regla añadida correctamente', 'success');
      }

      closeFormModal();
      await fetchData();
    } catch (err: any) {
      onNotify(err.message || 'Error al guardar la regla', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRule = async () => {
    if (!deletingRule) return;
    try {
      const { error } = await supabase
        .from('diccionario_categorias')
        .delete()
        .eq('id', deletingRule.id);

      if (error) throw error;
      onNotify('Regla eliminada', 'success');
      setDeletingRule(null);
      await fetchData();
    } catch (err: any) {
      onNotify(err.message || 'Error al eliminar la regla', 'error');
    }
  };

  const handleReprocess = async () => {
    setIsReprocessing(true);
    try {
      const { error } = await supabase.rpc('reprocesar_todo_diccionario');
      if (error) throw error;
      onNotify(
        `Reglas aplicadas a todos los movimientos (${rules.length} regla${
          rules.length === 1 ? '' : 's'
        }).`,
        'success'
      );
    } catch (err: any) {
      onNotify(err.message || 'Error al reprocesar el sistema', 'error');
    } finally {
      setIsReprocessing(false);
    }
  };

  const hasActiveFilters = Boolean(searchTerm || categoryFilter || originFilter);

  return (
    <div className="space-y-6">
      {/* Cabecera limpia */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Diccionario de Reglas
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Edita patrones, ajusta categorías y controla reglas genéricas o por palabra completa.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleReprocess}
            disabled={isReprocessing}
            className="h-9 px-3.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-700 dark:text-zinc-200 text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
          >
            {isReprocessing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-zinc-500" />
            )}
            Reprocesar histórico
          </button>
          <button
            onClick={openCreateModal}
            className="h-9 px-3.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nueva regla
          </button>
        </div>
      </div>

      {/* Main Container */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
        {/* Toolbar */}
        <div className="px-5 py-3.5 border-b border-zinc-200/70 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="flex flex-wrap gap-2.5 items-center flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-zinc-400" />
              <input
                type="text"
                placeholder="Buscar patrón, categoría o concepto..."
                className="w-full h-9 pl-8 pr-7 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 text-[13px] text-zinc-900 dark:text-zinc-100"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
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

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 px-3 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg text-[13px] text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
            >
              <option value="">Todas las categorías</option>
              {ruleCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={originFilter}
              onChange={(e) =>
                setOriginFilter(e.target.value as '' | 'genericas' | 'personalizadas')
              }
              className="h-9 px-3 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg text-[13px] text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
            >
              <option value="">Todos los orígenes</option>
              <option value="genericas">Genéricas</option>
              <option value="personalizadas">Personalizadas</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setCategoryFilter('');
                  setOriginFilter('');
                }}
                className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 font-medium px-2"
              >
                Limpiar
              </button>
            )}
          </div>

          <span className="text-xs text-zinc-400 tabular-nums whitespace-nowrap">
            {filteredRules.length} de {rules.length} reglas
          </span>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-16 flex flex-col items-center justify-center text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin mb-3" />
              <p className="text-xs">Cargando reglas...</p>
            </div>
          ) : filteredRules.length === 0 ? (
            <div className="p-16 text-center text-zinc-400">
              <Search className="w-8 h-8 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No se encontraron reglas con ese criterio.</p>
            </div>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="bg-zinc-50/70 dark:bg-zinc-900 border-b border-zinc-200/70 dark:border-zinc-800 text-[11px] uppercase tracking-wider font-medium text-zinc-400 dark:text-zinc-500">
                  <th className="px-5 py-3">Patrón</th>
                  <th className="px-5 py-3">Categoría</th>
                  <th className="px-5 py-3">Concepto limpio</th>
                  <th className="px-5 py-3 text-right w-24">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {filteredRules.map((rule) => (
                  <tr
                    key={rule.id}
                    className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/30 transition-colors group"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <code className="text-xs font-mono text-zinc-900 dark:text-zinc-100 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded font-medium">
                          {rule.patron}
                        </code>
                        {rule.es_generica && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full border border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400">
                            Genérica
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <span className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">
                        {rule.categoria}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span className="text-[13px] text-zinc-500 dark:text-zinc-400">
                        {rule.concepto_reducido}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => openEditModal(rule)}
                          className="p-1.5 text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-md transition-colors"
                          title="Editar regla"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeletingRule(rule)}
                          className="p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors"
                          title="Eliminar regla"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      {formModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 flex justify-between items-center">
              <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-50">
                {form.id ? 'Editar regla' : 'Nueva regla'}
              </h3>
              <button
                onClick={closeFormModal}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRule} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Patrón de identificación
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={form.patron}
                  onChange={(e) => setForm({ ...form, patron: e.target.value })}
                  className="w-full h-9 px-3 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-sm font-mono"
                  placeholder="Ej: REPSOL o MERCADONA"
                />
                <p className="text-[11px] text-zinc-500 mt-1.5">
                  {form.es_generica
                    ? 'Coincide en cualquier parte del texto sin distinguir mayúsculas (ej. "REPSOL" en "REPSOL ESTACION 4521").'
                    : 'Coincide solo como palabra completa (ej. "APART" no coincide con "APARTAHOTEL"). El patrón más largo tiene prioridad.'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Categoría
                </label>
                <input
                  type="text"
                  required
                  value={form.categoria}
                  onChange={(e) => setForm({ ...form, categoria: e.target.value })}
                  className="w-full h-9 px-3 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-sm"
                  list="dict-category-list"
                  placeholder="Escribe o selecciona una categoría..."
                />
                <datalist id="dict-category-list">
                  {allCategories.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Concepto reducido
                </label>
                <input
                  type="text"
                  value={form.concepto_reducido}
                  onChange={(e) => setForm({ ...form, concepto_reducido: e.target.value })}
                  className="w-full h-9 px-3 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-sm"
                  placeholder="Nombre corto (si se deja vacío, se usará la categoría)"
                  list="dict-concept-list"
                />
                <datalist id="dict-concept-list">
                  {suggestedConcepts.map((concept) => (
                    <option key={concept} value={concept} />
                  ))}
                </datalist>
              </div>

              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/70 dark:border-zinc-800">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.es_generica}
                    onChange={(e) => setForm({ ...form, es_generica: e.target.checked })}
                    className="mt-0.5 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-500 w-4 h-4"
                  />
                  <div>
                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 block">
                      Marcar como genérica
                    </span>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug block mt-0.5">
                      Busca el patrón en cualquier parte del texto (úsalo solo con patrones inequívocos como &quot;REPSOL&quot;).
                    </span>
                  </div>
                </label>
              </div>

              <div className="pt-2 flex gap-2.5 justify-end">
                <button
                  type="button"
                  onClick={closeFormModal}
                  className="h-9 px-4 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="h-9 px-4 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {form.id ? 'Guardar cambios' : 'Crear regla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Modal */}
      {deletingRule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 max-w-sm w-full p-6 text-center">
            <div className="w-12 h-12 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50 mb-1.5">
              ¿Eliminar regla?
            </h3>
            <p className="text-zinc-500 dark:text-zinc-400 text-xs leading-relaxed mb-5">
              Se eliminará la regla <strong className="text-zinc-800 dark:text-zinc-200">&quot;{deletingRule.patron}&quot;</strong>. Al reprocesar el histórico, los apuntes sin otra coincidencia volverán a quedar sin clasificar.
            </p>
            <div className="flex gap-2.5">
              <button
                onClick={() => setDeletingRule(null)}
                className="flex-1 h-9 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-lg text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800"
              >
                Cancelar
              </button>
              <button
                onClick={handleDeleteRule}
                className="flex-1 h-9 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DictionaryManager;
