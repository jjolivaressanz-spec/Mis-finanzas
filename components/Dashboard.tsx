import React, { useState, useEffect } from 'react';
import { formatCurrency, getMonthName, formatPercent } from '../services/supabase';
import { FilterState, ResumenMensual, GastoCategoria } from '../types';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import {
  ArrowUpRight,
  ArrowDownRight,
  Wallet,
  SearchX,
  ChevronRight,
  ChevronDown,
  LayoutDashboard,
  Landmark,
} from 'lucide-react';
import PeriodSelector from './PeriodSelector';
import AccountSelector from './AccountSelector';
import { cargarResumenCuentas } from '../services/cuentas';
import { fetchMovimientosFiltrados, fetchUltimaActualizacion } from '../services/movimientos';

// Paleta sobria y armónica para gráficas financieras
const COLORS = [
  '#2563eb',
  '#0d9488',
  '#6366f1',
  '#d97706',
  '#e11d48',
  '#7c3aed',
  '#0284c7',
  '#475569',
  '#059669',
  '#db2777',
];

interface DashboardProps {
  filter: FilterState;
  setFilter: (filter: FilterState) => void;
  selectedAccountId: string | null;
  onAccountChange: (accountId: string | null) => void;
  onError: (msg: string) => void;
}

interface DetailRow {
  originalName: string;
  count: number;
  total: number;
}

interface ConceptGroup {
  name: string;
  total: number;
  count: number;
  percentage: number;
  hasMultipleOrigins: boolean;
  details: DetailRow[];
}

interface CategoryGroup {
  name: string;
  concepts: ConceptGroup[];
  total: number;
}

interface ProcessedTableData {
  income: CategoryGroup[];
  expenses: CategoryGroup[];
}

interface RenderCategoryGroupProps {
  group: CategoryGroup;
  isIncome: boolean;
  expandedKeys: Set<string>;
  onToggleRow: (category: string, concept: string) => void;
}

const RenderCategoryGroup: React.FC<RenderCategoryGroupProps> = ({
  group,
  isIncome,
  expandedKeys,
  onToggleRow,
}) => {
  const accentText = isIncome
    ? 'text-emerald-700 dark:text-emerald-400'
    : 'text-zinc-900 dark:text-zinc-100';
  const amountColor = isIncome
    ? 'text-emerald-600 dark:text-emerald-400'
    : 'text-zinc-900 dark:text-zinc-100';

  return (
    <React.Fragment>
      {/* Category Header */}
      <tr className="bg-zinc-50/90 dark:bg-zinc-800/40">
        <td colSpan={4} className="px-5 py-2.5 border-b border-zinc-200/70 dark:border-zinc-800">
          <div className="flex justify-between items-center">
            <span className={`text-xs font-semibold ${accentText}`}>{group.name}</span>
            <span className={`text-xs font-semibold tabular-nums ${accentText}`}>
              {formatCurrency(group.total)}
            </span>
          </div>
        </td>
      </tr>

      {/* Concepts */}
      {group.concepts.map((concept) => {
        const rowKey = `${group.name}|${concept.name}`;
        const isExpanded = expandedKeys.has(rowKey);
        const showDropdown = concept.hasMultipleOrigins;

        return (
          <React.Fragment key={rowKey}>
            <tr
              className={`border-b border-zinc-100 dark:border-zinc-800/70 transition-colors ${
                isExpanded
                  ? 'bg-zinc-50/70 dark:bg-zinc-800/30'
                  : 'hover:bg-zinc-50/60 dark:hover:bg-zinc-800/25'
              }`}
            >
              <td className="px-5 py-3">
                <div
                  className={`flex items-center gap-2.5 ${
                    showDropdown ? 'cursor-pointer select-none group' : ''
                  }`}
                  onClick={() => showDropdown && onToggleRow(group.name, concept.name)}
                >
                  {showDropdown ? (
                    <div className="text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 transition-colors">
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </div>
                  ) : (
                    <span className="w-3.5" />
                  )}
                  <div className="min-w-0">
                    <span className="text-[13px] font-medium text-zinc-800 dark:text-zinc-200">
                      {concept.name}
                    </span>
                    {!showDropdown &&
                      concept.details[0] &&
                      concept.name !== concept.details[0].originalName && (
                        <div className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5 truncate max-w-[280px]">
                          {concept.details[0].originalName.toLowerCase()}
                        </div>
                      )}
                  </div>
                </div>
              </td>
              <td className="px-4 py-3 text-right text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {formatPercent(concept.percentage)}
              </td>
              <td className="px-4 py-3 text-center">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 tabular-nums">
                  {concept.count}
                </span>
              </td>
              <td className={`px-5 py-3 text-right text-[13px] tabular-nums font-medium ${amountColor}`}>
                {formatCurrency(concept.total)}
              </td>
            </tr>

            {/* Expanded Details */}
            {isExpanded &&
              concept.details.map((detail, dIdx) => (
                <tr
                  key={`${rowKey}-d-${dIdx}`}
                  className="bg-zinc-50/40 dark:bg-zinc-900/40 border-b border-zinc-100/70 dark:border-zinc-800/50"
                >
                  <td className="px-5 py-2 pl-12">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                      {detail.originalName.toLowerCase()}
                    </span>
                  </td>
                  <td className="px-4 py-2" />
                  <td className="px-4 py-2 text-center">
                    <span className="text-[11px] text-zinc-400 tabular-nums">{detail.count}</span>
                  </td>
                  <td className="px-5 py-2 text-right">
                    <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                      {formatCurrency(detail.total)}
                    </span>
                  </td>
                </tr>
              ))}
          </React.Fragment>
        );
      })}
    </React.Fragment>
  );
};

const Dashboard: React.FC<DashboardProps> = ({
  filter,
  setFilter,
  selectedAccountId,
  onAccountChange,
  onError,
}) => {
  const [loading, setLoading] = useState(true);
  const [resumen, setResumen] = useState<ResumenMensual | null>(null);
  const [gastosCategoria, setGastosCategoria] = useState<GastoCategoria[]>([]);
  const [tableData, setTableData] = useState<ProcessedTableData>({ income: [], expenses: [] });
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const [patrimonio, setPatrimonio] = useState<number | null>(null);
  const [patrimonioLabel, setPatrimonioLabel] = useState<string>('Patrimonio');

  const fetchData = async () => {
    setLoading(true);
    setExpandedKeys(new Set());
    try {
      const [rawMovs, ultimaFecha, resumenCuentas] = await Promise.all([
        fetchMovimientosFiltrados({
          cuentaId: selectedAccountId,
          anyo: filter.year,
          mes: filter.month,
          select: 'id, categoria, concepto_reducido, movimiento, importe',
        }),
        fetchUltimaActualizacion(selectedAccountId),
        cargarResumenCuentas().catch((err) => {
          console.error(err);
          return null;
        }),
      ]);

      let ingresos = 0;
      let gastos = 0;
      const mapaGastos = new Map<string, number>();

      for (const m of rawMovs) {
        const imp = Number(m.importe) || 0;
        if (imp >= 0) {
          ingresos += imp;
        } else {
          const absImp = Math.abs(imp);
          gastos += absImp;
          const cat = m.categoria || 'Sin clasificar';
          mapaGastos.set(cat, (mapaGastos.get(cat) ?? 0) + absImp);
        }
      }

      if (rawMovs.length > 0) {
        setResumen({
          ingresos,
          gastos,
          balance_neto: ingresos - gastos,
          anyo: filter.year,
          mes: filter.month,
        });
      } else {
        setResumen(null);
      }

      const catArr: GastoCategoria[] = Array.from(mapaGastos.entries())
        .map(([categoria, total_gastado]) => ({ categoria, total_gastado }))
        .sort((a, b) => b.total_gastado - a.total_gastado);
      setGastosCategoria(catArr);

      processTableData(rawMovs);
      setLastUpdate(ultimaFecha);

      if (resumenCuentas) {
        if (selectedAccountId) {
          const cuenta = resumenCuentas.cuentas.find((c) => c.id === selectedAccountId);
          setPatrimonio(cuenta ? cuenta.saldo : null);
          setPatrimonioLabel(cuenta ? `Saldo · ${cuenta.alias}` : 'Saldo Cuenta');
        } else {
          setPatrimonio(resumenCuentas.patrimonio);
          setPatrimonioLabel('Patrimonio');
        }
      } else {
        setPatrimonio(null);
        setPatrimonioLabel('Patrimonio');
      }
    } catch (err: any) {
      console.error(err);
      onError(err.message || 'Error cargando datos del dashboard');
    } finally {
      setLoading(false);
    }
  };

  const processTableData = (rows: any[]) => {
    const buildGroups = (filteredRows: any[]): CategoryGroup[] => {
      const categories: Record<
        string,
        Record<
          string,
          { total: number; count: number; breakdown: Record<string, { total: number; count: number }> }
        >
      > = {};

      filteredRows.forEach((row) => {
        const cat = row.categoria || 'Sin clasificar';
        const concept = row.concepto_reducido || row.movimiento || 'Varios';
        const origin = row.movimiento;
        const amount = Math.abs(Number(row.importe) || 0);

        if (!categories[cat]) categories[cat] = {};
        if (!categories[cat][concept]) {
          categories[cat][concept] = { total: 0, count: 0, breakdown: {} };
        }

        categories[cat][concept].total += amount;
        categories[cat][concept].count += 1;

        if (!categories[cat][concept].breakdown[origin]) {
          categories[cat][concept].breakdown[origin] = { total: 0, count: 0 };
        }
        categories[cat][concept].breakdown[origin].total += amount;
        categories[cat][concept].breakdown[origin].count += 1;
      });

      return Object.keys(categories)
        .map((catName) => {
          const conceptsObj = categories[catName];
          const rawConcepts = Object.keys(conceptsObj)
            .map((conName) => {
              const cData = conceptsObj[conName];
              const details: DetailRow[] = Object.keys(cData.breakdown)
                .map((origin) => ({
                  originalName: origin,
                  count: cData.breakdown[origin].count,
                  total: cData.breakdown[origin].total,
                }))
                .sort((a, b) => b.total - a.total);

              return {
                name: conName,
                total: cData.total,
                count: cData.count,
                hasMultipleOrigins: details.length > 1,
                details,
              };
            })
            .sort((a, b) => b.total - a.total);

          const catTotal = rawConcepts.reduce((sum, c) => sum + c.total, 0);
          const conceptsArr: ConceptGroup[] = rawConcepts.map((c) => ({
            ...c,
            percentage: catTotal > 0 ? (c.total / catTotal) * 100 : 0,
          }));

          return {
            name: catName,
            concepts: conceptsArr,
            total: catTotal,
          };
        })
        .sort((a, b) => b.total - a.total);
    };

    const incomeRows = rows.filter((r) => Number(r.importe) >= 0);
    const expenseRows = rows.filter((r) => Number(r.importe) < 0);

    setTableData({
      income: buildGroups(incomeRows),
      expenses: buildGroups(expenseRows),
    });
  };

  const toggleRow = (category: string, concept: string) => {
    const key = `${category}|${concept}`;
    const newExpanded = new Set(expandedKeys);
    if (newExpanded.has(key)) newExpanded.delete(key);
    else newExpanded.add(key);
    setExpandedKeys(newExpanded);
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, selectedAccountId]);

  const totalExpenses = gastosCategoria.reduce((sum, item) => sum + Math.abs(item.total_gastado), 0);

  if (loading && !resumen && gastosCategoria.length === 0) {
    return (
      <div className="space-y-6 w-full">
        <div className="h-14 bg-zinc-200/70 dark:bg-zinc-800/70 rounded-xl w-full animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 h-28 animate-pulse"
            />
          ))}
        </div>
        <div className="bg-white dark:bg-zinc-900 p-6 rounded-xl border border-zinc-200/80 dark:border-zinc-800 h-[340px] animate-pulse" />
      </div>
    );
  }

  const isEmpty =
    !resumen &&
    gastosCategoria.length === 0 &&
    tableData.income.length === 0 &&
    tableData.expenses.length === 0;

  return (
    <div className="space-y-6">
      {/* Header limpio estilo macOS / Mercury */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-2 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Análisis Mensual
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-500 dark:text-zinc-400">
            <span className="capitalize">
              {getMonthName(filter.month)} {filter.year}
            </span>
            {lastUpdate && (
              <>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span className="text-xs inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Actualizado el{' '}
                  {new Date(lastUpdate).toLocaleDateString('es-ES', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AccountSelector selectedAccountId={selectedAccountId} onChange={onAccountChange} />
          <PeriodSelector
            selectedYear={filter.year}
            selectedMonth={filter.month}
            selectedAccountId={selectedAccountId}
            onChange={(y, m) => setFilter({ year: y, month: m })}
          />
        </div>
      </div>

      {isEmpty && !loading ? (
        <div className="flex flex-col items-center justify-center p-16 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
          <LayoutDashboard className="w-10 h-10 text-zinc-300 dark:text-zinc-700 mb-3" />
          <h3 className="text-base font-semibold text-zinc-800 dark:text-zinc-200">
            Sin movimientos en este periodo
          </h3>
          <p className="text-sm text-zinc-500 text-center max-w-sm mt-1">
            No hay apuntes registrados para {getMonthName(filter.month)} de {filter.year}. Selecciona otro mes o cambia de cuenta.
          </p>
        </div>
      ) : (
        <>
          {/* KPI Cards sobrias */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Ingresos</span>
                <span className="p-1.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-2xl font-semibold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400 mt-3">
                {formatCurrency(resumen?.ingresos || 0)}
              </p>
            </div>

            <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Gastos</span>
                <span className="p-1.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400">
                  <ArrowDownRight className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-2xl font-semibold tracking-tight tabular-nums text-zinc-900 dark:text-zinc-50 mt-3">
                {formatCurrency(Math.abs(resumen?.gastos || 0))}
              </p>
            </div>

            <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Balance neto
                </span>
                <span className="p-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                  <Wallet className="w-3.5 h-3.5" />
                </span>
              </div>
              <p
                className={`text-2xl font-semibold tracking-tight tabular-nums mt-3 ${
                  (resumen?.balance_neto || 0) >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatCurrency(resumen?.balance_neto || 0)}
              </p>
            </div>

            <div className="bg-zinc-900 dark:bg-zinc-900 p-5 rounded-xl border border-zinc-800 text-white">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-400 truncate">{patrimonioLabel}</span>
                <span className="p-1.5 rounded-md bg-zinc-800 text-zinc-300 shrink-0">
                  <Landmark className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-2xl font-semibold tracking-tight tabular-nums text-white mt-3">
                {patrimonio === null ? '—' : formatCurrency(patrimonio)}
              </p>
            </div>
          </div>

          {/* Donut de gastos */}
          {gastosCategoria.length > 0 && (
            <div className="bg-white dark:bg-zinc-900 p-6 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-5">
                Distribución de gastos por categoría
              </h3>

              <div className="flex flex-col lg:flex-row items-center gap-8">
                <div className="w-full lg:w-[280px] h-[250px] shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={gastosCategoria}
                        cx="50%"
                        cy="50%"
                        innerRadius={72}
                        outerRadius={102}
                        paddingAngle={3}
                        dataKey="total_gastado"
                        nameKey="categoria"
                        stroke="none"
                      >
                        {gastosCategoria.map((_entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        formatter={(value: number) => formatCurrency(Math.abs(value))}
                        contentStyle={{
                          backgroundColor: '#18181b',
                          border: '1px solid #27272a',
                          borderRadius: '10px',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                        itemStyle={{ color: '#fff' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="w-full flex-1 grid grid-cols-1 md:grid-cols-2 gap-3">
                  {gastosCategoria.map((cat, idx) => {
                    const percentage =
                      totalExpenses > 0 ? (Math.abs(cat.total_gastado) / totalExpenses) * 100 : 0;
                    return (
                      <div
                        key={cat.categoria}
                        className="flex items-center gap-3 p-3 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors border border-zinc-100 dark:border-zinc-800/80"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-center mb-1.5 gap-2">
                            <span className="font-medium text-zinc-800 dark:text-zinc-200 text-xs truncate">
                              {cat.categoria}
                            </span>
                            <span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100 text-xs shrink-0">
                              {formatCurrency(Math.abs(cat.total_gastado))}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <div className="flex-1 h-1 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${percentage}%`,
                                  backgroundColor: COLORS[idx % COLORS.length],
                                }}
                              />
                            </div>
                            <span className="text-[11px] tabular-nums text-zinc-400 w-10 text-right">
                              {formatPercent(percentage)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Tabla de desglose */}
          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-zinc-800">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Desglose detallado
              </h3>
            </div>
            <div className="overflow-x-auto">
              {tableData.income.length === 0 && tableData.expenses.length === 0 ? (
                <div className="p-10 text-center text-zinc-400">
                  <SearchX className="w-7 h-7 mx-auto mb-2 opacity-40" />
                  <p className="text-xs">No hay datos disponibles para el desglose.</p>
                </div>
              ) : (
                <table className="w-full text-left">
                  <thead className="bg-zinc-50/70 dark:bg-zinc-900 text-zinc-400 dark:text-zinc-500 text-[11px] uppercase tracking-wider font-medium border-b border-zinc-200/70 dark:border-zinc-800">
                    <tr>
                      <th className="px-5 py-3">Concepto</th>
                      <th className="px-4 py-3 text-right w-24">% Cat.</th>
                      <th className="px-4 py-3 text-center w-20">Ops</th>
                      <th className="px-5 py-3 text-right w-36">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tableData.income.length > 0 && (
                      <tr className="bg-emerald-500/5 border-b border-zinc-200/70 dark:border-zinc-800">
                        <td
                          colSpan={4}
                          className="px-5 py-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider"
                        >
                          Ingresos
                        </td>
                      </tr>
                    )}
                    {tableData.income.map((group) => (
                      <RenderCategoryGroup
                        key={`income-${group.name}`}
                        group={group}
                        isIncome={true}
                        expandedKeys={expandedKeys}
                        onToggleRow={toggleRow}
                      />
                    ))}
                    {tableData.expenses.length > 0 && (
                      <tr className="bg-rose-500/5 border-b border-zinc-200/70 dark:border-zinc-800">
                        <td
                          colSpan={4}
                          className="px-5 py-2 text-[11px] font-semibold text-rose-700 dark:text-rose-400 uppercase tracking-wider"
                        >
                          Gastos
                        </td>
                      </tr>
                    )}
                    {tableData.expenses.map((group) => (
                      <RenderCategoryGroup
                        key={`expense-${group.name}`}
                        group={group}
                        isIncome={false}
                        expandedKeys={expandedKeys}
                        onToggleRow={toggleRow}
                      />
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default Dashboard;
