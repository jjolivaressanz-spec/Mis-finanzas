import React, { useState, useEffect, useMemo } from 'react';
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
import CompensarToggle from './CompensarToggle';
import { MovementDrawerFilter } from './MovementDrawer';
import { useFinanceData } from '../contexts/FinanceDataContext';
import {
  ZERO_EPS,
  clasificarFlujo,
  isZeroAmount,
  normalizarOrigen,
  round2,
} from '../utils/financeNetting';
import { CATEGORY_CHART_HEX } from '../utils/chartColors';

const COLORS = CATEGORY_CHART_HEX;

interface DashboardProps {
  filter: FilterState;
  setFilter: (filter: FilterState) => void;
  selectedAccountId: string | null;
  onAccountChange: (accountId: string | null) => void;
  onInspectMovements: (filter: MovementDrawerFilter) => void;
  onError: (msg: string) => void;
}

interface DetailRow {
  originKey: string;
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

interface RenderCategoryGroupProps {
  group: CategoryGroup;
  isIncome: boolean;
  expandedKeys: Set<string>;
  onToggleRow: (category: string, concept: string) => void;
  onInspect: (opts: {
    flowType: 'income' | 'expense';
    category: string;
    concept?: string;
    originKey?: string;
    originLabel?: string;
  }) => void;
}

const RenderCategoryGroup: React.FC<RenderCategoryGroupProps> = ({
  group,
  isIncome,
  expandedKeys,
  onToggleRow,
  onInspect,
}) => {
  const flowType: 'income' | 'expense' = isIncome ? 'income' : 'expense';
  const accentText = isIncome
    ? 'text-emerald-700 dark:text-emerald-400'
    : 'text-zinc-900 dark:text-zinc-100';
  const amountColor = isIncome
    ? 'text-emerald-600 dark:text-emerald-400'
    : 'text-zinc-900 dark:text-zinc-100';

  return (
    <React.Fragment>
      <tr
        onClick={() => onInspect({ flowType, category: group.name })}
        title={`Ver apuntes de ${group.name}`}
        className="bg-zinc-50/90 dark:bg-zinc-800/40 hover:bg-[#007AFF]/6 dark:hover:bg-[#007AFF]/10 cursor-pointer transition-colors"
      >
        <td colSpan={4} className="px-5 py-2.5 border-b border-zinc-200/70 dark:border-zinc-800">
          <div className="flex justify-between items-center">
            <span className={`text-xs font-semibold ${accentText}`}>{group.name}</span>
            <span
              className={`text-xs font-semibold tabular-nums ${
                !isIncome && group.total < -ZERO_EPS
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : accentText
              }`}
            >
              {formatCurrency(group.total)}
            </span>
          </div>
        </td>
      </tr>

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
                  className="flex items-center gap-2.5 cursor-pointer select-none group"
                  onClick={() =>
                    showDropdown
                      ? onToggleRow(group.name, concept.name)
                      : onInspect({ flowType, category: group.name, concept: concept.name })
                  }
                  title={
                    showDropdown
                      ? 'Expandir orígenes del concepto'
                      : `Ver apuntes de ${concept.name}`
                  }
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
                    <span className="text-[13px] font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-[#007AFF] dark:group-hover:text-[#4DA3FF] transition-colors">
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
                {concept.total < -ZERO_EPS ? '—' : formatPercent(concept.percentage)}
              </td>
              <td className="px-4 py-3 text-center">
                <button
                  type="button"
                  onClick={() =>
                    onInspect({ flowType, category: group.name, concept: concept.name })
                  }
                  title={`Ver los ${concept.count} apuntes de ${concept.name}`}
                  className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-zinc-100 hover:bg-[#007AFF]/12 dark:bg-zinc-800 dark:hover:bg-[#007AFF]/20 text-zinc-600 hover:text-[#007AFF] dark:text-zinc-400 dark:hover:text-[#4DA3FF] tabular-nums transition-colors cursor-pointer"
                >
                  {concept.count}
                </button>
              </td>
              <td
                onClick={() =>
                  onInspect({ flowType, category: group.name, concept: concept.name })
                }
                title={`Ver apuntes de ${concept.name}`}
                className={`px-5 py-3 text-right text-[13px] tabular-nums font-medium cursor-pointer hover:underline decoration-[#007AFF]/50 underline-offset-2 ${
                  !isIncome && concept.total < -ZERO_EPS
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : amountColor
                }`}
              >
                {formatCurrency(concept.total)}
              </td>
            </tr>

            {isExpanded &&
              concept.details.map((detail, dIdx) => (
                <tr
                  key={`${rowKey}-d-${dIdx}`}
                  onClick={() =>
                    onInspect({
                      flowType,
                      category: group.name,
                      concept: concept.name,
                      originKey: detail.originKey,
                      originLabel: detail.originalName,
                    })
                  }
                  title={`Ver apuntes de "${detail.originalName}"`}
                  className="bg-zinc-50/40 dark:bg-zinc-900/40 hover:bg-[#007AFF]/6 dark:hover:bg-[#007AFF]/10 cursor-pointer border-b border-zinc-100/70 dark:border-zinc-800/50 transition-colors"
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
                    <span
                      className={`text-xs tabular-nums ${
                        !isIncome && detail.total < -ZERO_EPS
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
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
  onInspectMovements,
  onError,
}) => {
  const {
    movimientos,
    resumenCuentas,
    loading,
    error,
    compensarDevoluciones,
    getUltimaActualizacion,
  } = useFinanceData();
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (error) onError(error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  useEffect(() => {
    setExpandedKeys(new Set());
  }, [filter, selectedAccountId, compensarDevoluciones]);

  const { resumen, gastosCategoria, tableData } = useMemo(() => {
    const rawMovs = movimientos.filter(
      (m) =>
        m.anyo === filter.year &&
        m.mes === filter.month &&
        (!selectedAccountId || m.cuenta_id === selectedAccountId)
    );

    let ingresos = 0;
    let gastos = 0;
    const mapaGastos = new Map<string, number>();
    const incomeItems: Array<{ row: (typeof rawMovs)[number]; aporte: number }> = [];
    const expenseItems: Array<{ row: (typeof rawMovs)[number]; aporte: number }> = [];

    for (const m of rawMovs) {
      const { tipo, aporte } = clasificarFlujo(m, compensarDevoluciones);
      if (tipo === 'income') {
        ingresos += aporte;
        incomeItems.push({ row: m, aporte });
      } else {
        gastos += aporte;
        expenseItems.push({ row: m, aporte });
        const cat = m.categoria || 'Sin clasificar';
        mapaGastos.set(cat, (mapaGastos.get(cat) ?? 0) + aporte);
      }
    }

    ingresos = round2(ingresos);
    gastos = round2(gastos);

    const resumenCalc: ResumenMensual | null =
      rawMovs.length > 0
        ? {
            ingresos,
            gastos,
            balance_neto: round2(ingresos - gastos),
            anyo: filter.year,
            mes: filter.month,
          }
        : null;

    const catArr: GastoCategoria[] = Array.from(mapaGastos.entries())
      .map(([categoria, total_gastado]) => ({
        categoria,
        total_gastado: round2(total_gastado),
      }))
      .filter((c) => c.total_gastado > ZERO_EPS)
      .sort((a, b) => b.total_gastado - a.total_gastado);

    const buildGroups = (
      items: Array<{ row: (typeof rawMovs)[number]; aporte: number }>
    ): CategoryGroup[] => {
      const categories: Record<
        string,
        Record<
          string,
          {
            total: number;
            count: number;
            breakdown: Record<string, { label: string; total: number; count: number }>;
          }
        >
      > = {};

      for (const { row, aporte } of items) {
        const cat = row.categoria || 'Sin clasificar';
        const concept = row.concepto_reducido || row.movimiento || 'Varios';
        const { key: originKey, label: cleanOrigin } = normalizarOrigen(row.movimiento);

        if (!categories[cat]) categories[cat] = {};
        if (!categories[cat][concept]) {
          categories[cat][concept] = { total: 0, count: 0, breakdown: {} };
        }
        categories[cat][concept].total += aporte;
        categories[cat][concept].count += 1;

        if (!categories[cat][concept].breakdown[originKey]) {
          categories[cat][concept].breakdown[originKey] = {
            label: cleanOrigin,
            total: 0,
            count: 0,
          };
        }
        categories[cat][concept].breakdown[originKey].total += aporte;
        categories[cat][concept].breakdown[originKey].count += 1;
      }

      return Object.keys(categories)
        .map((catName) => {
          const conceptsObj = categories[catName];
          const rawConcepts = Object.keys(conceptsObj)
            .map((conName) => {
              const cData = conceptsObj[conName];
              const total = round2(cData.total);
              const details: DetailRow[] = Object.entries(cData.breakdown)
                .map(([originKey, entry]) => ({
                  originKey,
                  originalName: entry.label,
                  count: entry.count,
                  total: round2(entry.total),
                }))
                .filter((d) => !compensarDevoluciones || !isZeroAmount(d.total))
                .sort((a, b) => b.total - a.total);

              return {
                name: conName,
                total,
                count: cData.count,
                hasMultipleOrigins: details.length > 1,
                details,
              };
            })
            .filter((c) => !compensarDevoluciones || !isZeroAmount(c.total))
            .sort((a, b) => b.total - a.total);

          const catTotal = round2(rawConcepts.reduce((sum, c) => sum + c.total, 0));
          const positiveCatTotal = rawConcepts.reduce(
            (sum, c) => (c.total > ZERO_EPS ? sum + c.total : sum),
            0
          );
          const conceptsArr: ConceptGroup[] = rawConcepts.map((c) => ({
            ...c,
            percentage:
              positiveCatTotal > ZERO_EPS && c.total > ZERO_EPS
                ? (c.total / positiveCatTotal) * 100
                : 0,
          }));

          return { name: catName, concepts: conceptsArr, total: catTotal };
        })
        .filter((g) => g.concepts.length > 0)
        .sort((a, b) => b.total - a.total);
    };

    return {
      resumen: resumenCalc,
      gastosCategoria: catArr,
      tableData: {
        income: buildGroups(incomeItems),
        expenses: buildGroups(expenseItems),
      },
    };
  }, [movimientos, filter.year, filter.month, selectedAccountId, compensarDevoluciones]);

  const lastUpdate = useMemo(
    () => getUltimaActualizacion(selectedAccountId),
    [getUltimaActualizacion, selectedAccountId]
  );

  const { patrimonio, patrimonioLabel } = useMemo(() => {
    if (selectedAccountId) {
      const cuenta = resumenCuentas.cuentas.find((c) => c.id === selectedAccountId);
      return {
        patrimonio: cuenta ? cuenta.saldo : null,
        patrimonioLabel: cuenta ? `Saldo · ${cuenta.alias}` : 'Saldo Cuenta',
      };
    }
    return {
      patrimonio: resumenCuentas.patrimonio,
      patrimonioLabel: 'Patrimonio',
    };
  }, [resumenCuentas, selectedAccountId]);

  const toggleRow = (category: string, concept: string) => {
    const key = `${category}|${concept}`;
    const newExpanded = new Set(expandedKeys);
    if (newExpanded.has(key)) newExpanded.delete(key);
    else newExpanded.add(key);
    setExpandedKeys(newExpanded);
  };

  const handleInspect = (opts: {
    flowType: 'income' | 'expense';
    category: string;
    concept?: string;
    originKey?: string;
    originLabel?: string;
  }) => {
    const monthLabel = getMonthName(filter.month);
    const monthCap = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);
    const title = opts.originLabel
      ? opts.originLabel
      : opts.concept
      ? `${opts.category} · ${opts.concept}`
      : opts.category;
    onInspectMovements({
      mode: 'drilldown',
      title,
      subtitle: `${monthCap} ${filter.year}`,
      accountId: selectedAccountId,
      year: filter.year,
      month: filter.month,
      category: opts.category,
      concept: opts.concept,
      originKey: opts.originKey,
      flowType: opts.flowType,
      compensarDevoluciones,
    });
  };

  const totalExpenses = gastosCategoria.reduce((sum, item) => sum + Math.abs(item.total_gastado), 0);
  const savingsRate =
    resumen && resumen.ingresos > ZERO_EPS
      ? ((resumen.ingresos - resumen.gastos) / resumen.ingresos) * 100
      : null;

  if (loading && movimientos.length === 0) {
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
          <CompensarToggle />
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
                {formatCurrency(resumen?.gastos || 0)}
              </p>
            </div>

            <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Balance neto
                </span>
                <span className="p-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 shrink-0">
                  <Wallet className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2 flex-wrap">
                <p
                  className={`text-2xl font-semibold tracking-tight tabular-nums ${
                    (resumen?.balance_neto || 0) >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatCurrency(resumen?.balance_neto || 0)}
                </p>
                {savingsRate !== null && (
                  <span
                    className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-medium tabular-nums ${
                      savingsRate >= 0
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                    }`}
                    title="Tasa de ahorro mensual: (Ingresos − Gastos) / Ingresos"
                  >
                    {savingsRate >= 0 ? 'Ahorro' : 'Déficit'}{' '}
                    {Math.abs(savingsRate).toLocaleString('es-ES', {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    })}
                    %
                  </span>
                )}
              </div>
            </div>

            <div className="bg-[#007AFF]/10 dark:bg-[#007AFF]/15 p-5 rounded-xl border border-[#007AFF]/30 dark:border-[#007AFF]/35 shadow-[0_1px_2px_rgba(0,122,255,0.06)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#007AFF] dark:text-[#4DA3FF] truncate">
                  {patrimonioLabel}
                </span>
                <span className="p-1.5 rounded-md bg-[#007AFF]/15 dark:bg-[#007AFF]/20 text-[#007AFF] dark:text-[#4DA3FF] shrink-0">
                  <Landmark className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-2xl font-semibold tracking-tight tabular-nums text-[#0062CC] dark:text-[#66B2FF] mt-3">
                {patrimonio === null ? '—' : formatCurrency(patrimonio)}
              </p>
            </div>
          </div>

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
                        isAnimationActive={false}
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
                        onInspect={handleInspect}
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
                        onInspect={handleInspect}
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
