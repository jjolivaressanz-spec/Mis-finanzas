import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  LabelList,
} from 'recharts';
import { BarChart3, ArrowUp, ArrowDown, ArrowRight, ChevronDown, Tag } from 'lucide-react';
import { formatCurrency } from '../services/supabase';
import { useFinanceData } from '../contexts/FinanceDataContext';
import AccountSelector from './AccountSelector';
import CompensarToggle from './CompensarToggle';
import { esCategoriaIngreso, isZeroAmount, round2 } from '../utils/financeNetting';

interface EvolutionStudiesProps {
  selectedAccountId: string | null;
  onAccountChange: (accountId: string | null) => void;
  onError: (msg: string) => void;
}

interface FilaEvolucion {
  concepto: string;
  totalesPorAnyo: Record<number, number>;
  sumaTotal: number;
  tendencia: number | null;
}

const PALETA_ANYOS = ['#2563eb', '#0d9488', '#6366f1', '#d97706', '#7c3aed', '#e11d48'];
const PALETA_CONCEPTOS = [
  '#2563eb',
  '#0d9488',
  '#6366f1',
  '#d97706',
  '#e11d48',
  '#7c3aed',
  '#0284c7',
  '#475569',
];

const formatBarLabel = (val: any) => {
  const num = Number(val);
  if (!num || num <= 0) return '';
  return num >= 1000 ? `${Math.round(num / 1000)}k` : `${Math.round(num)}`;
};

const CustomTooltip = ({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}) => {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 rounded-xl shadow-xl min-w-[170px]">
      <p className="text-xs font-semibold text-white mb-2">{label}</p>
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-zinc-300">
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-semibold text-white tabular-nums">
              {formatCurrency(entry.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

const VariacionBadge: React.FC<{ tendencia: number | null }> = ({ tendencia }) => {
  if (tendencia === null) {
    return <span className="text-xs text-zinc-400">—</span>;
  }
  const sube = tendencia > 0.5;
  const baja = tendencia < -0.5;
  const styleClass = sube
    ? 'text-rose-600 dark:text-rose-400 bg-rose-500/10'
    : baja
    ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
    : 'text-zinc-500 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-800';

  return (
    <span
      className={`inline-flex items-center justify-end gap-1 px-2 py-0.5 rounded-md text-xs tabular-nums font-medium ${styleClass}`}
    >
      {sube ? (
        <ArrowUp className="w-3 h-3" />
      ) : baja ? (
        <ArrowDown className="w-3 h-3" />
      ) : (
        <ArrowRight className="w-3 h-3" />
      )}
      {Math.abs(tendencia).toFixed(1)}%
    </span>
  );
};

const EvolutionStudies: React.FC<EvolutionStudiesProps> = ({
  selectedAccountId,
  onAccountChange,
  onError,
}) => {
  const {
    movimientos: todosMovimientos,
    loading,
    error,
    compensarDevoluciones,
  } = useFinanceData();
  const [categoriaSeleccionada, setCategoriaSeleccionada] = useState<string>('');

  useEffect(() => {
    if (error) onError(error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  const movimientos = useMemo(
    () =>
      selectedAccountId
        ? todosMovimientos.filter((m) => m.cuenta_id === selectedAccountId)
        : todosMovimientos,
    [todosMovimientos, selectedAccountId]
  );

  const categoriasDisponibles = useMemo(() => {
    const set = new Set<string>();
    for (const m of movimientos) {
      if (m.categoria && m.categoria.trim() && m.categoria !== 'Sin clasificar') {
        set.add(m.categoria);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [movimientos]);

  useEffect(() => {
    if (categoriasDisponibles.length === 0) {
      setCategoriaSeleccionada('');
    } else if (!categoriaSeleccionada || !categoriasDisponibles.includes(categoriaSeleccionada)) {
      setCategoriaSeleccionada(categoriasDisponibles[0]);
    }
  }, [categoriasDisponibles, categoriaSeleccionada]);

  const { anyosDisponibles, filas, totalPorAnyo, chartData, variacionTotal } = useMemo(() => {
    const filtrados = movimientos.filter((m) => m.categoria === categoriaSeleccionada);
    const anyosSet = new Set<number>();
    const mapa = new Map<string, Record<number, number>>();
    const catEsIngreso = esCategoriaIngreso(categoriaSeleccionada);

    for (const m of filtrados) {
      if (!m.anyo) continue;
      anyosSet.add(m.anyo);
      const concepto = (m.concepto_reducido || m.movimiento || 'Varios').trim();
      const imp = Number(m.importe) || 0;
      const val = compensarDevoluciones
        ? catEsIngreso
          ? imp
          : -imp
        : Math.abs(imp);
      const actual = mapa.get(concepto) ?? {};
      actual[m.anyo] = (actual[m.anyo] ?? 0) + val;
      mapa.set(concepto, actual);
    }

    const anyos = Array.from(anyosSet).sort((a, b) => a - b);

    const filasCalc: FilaEvolucion[] = Array.from(mapa.entries())
      .map(([concepto, rawPorAnyo]) => {
        const totalesPorAnyo: Record<number, number> = {};
        for (const [yStr, v] of Object.entries(rawPorAnyo)) {
          totalesPorAnyo[Number(yStr)] = round2(v);
        }
        const entries = Object.entries(totalesPorAnyo)
          .map(([y, v]) => [Number(y), v] as [number, number])
          .sort((a, b) => a[0] - b[0]);

        let tendencia: number | null = null;
        if (entries.length >= 2) {
          const primero = entries[0][1];
          const ultimo = entries[entries.length - 1][1];
          if (primero > 0) tendencia = ((ultimo - primero) / primero) * 100;
        }
        const sumaTotal = round2(entries.reduce((acc, [, v]) => acc + v, 0));
        return { concepto, totalesPorAnyo, sumaTotal, tendencia };
      })
      .filter(
        (f) =>
          !compensarDevoluciones ||
          Object.values(f.totalesPorAnyo).some((v) => !isZeroAmount(v))
      )
      .sort((a, b) => b.sumaTotal - a.sumaTotal);

    const totales: Record<number, number> = {};
    for (const fila of filasCalc) {
      for (const [yStr, val] of Object.entries(fila.totalesPorAnyo)) {
        const y = Number(yStr);
        totales[y] = round2((totales[y] ?? 0) + val);
      }
    }

    const chart = filasCalc.map((f) => {
      const point: Record<string, string | number> = { concepto: f.concepto };
      for (const y of anyos) {
        if (f.totalesPorAnyo[y] !== undefined) {
          point[String(y)] = Math.max(0, round2(f.totalesPorAnyo[y]));
        }
      }
      return point;
    });

    let varTot: number | null = null;
    if (anyos.length >= 2) {
      const t1 = totales[anyos[0]] ?? 0;
      const t2 = totales[anyos[anyos.length - 1]] ?? 0;
      if (t1 > 0) varTot = ((t2 - t1) / t1) * 100;
    }

    return {
      anyosDisponibles: anyos,
      filas: filasCalc,
      totalPorAnyo: totales,
      chartData: chart,
      variacionTotal: varTot,
    };
  }, [movimientos, categoriaSeleccionada, compensarDevoluciones]);

  const formatYAxis = (val: number) => {
    if (val >= 1000) return `${Math.round(val / 1000)}k€`;
    return `${Math.round(val)}€`;
  };

  return (
    <div className="space-y-6">
      {/* Cabecera limpia */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-2 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Estudios de Evolución
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Compara cómo evoluciona cada categoría a lo largo de los años por concepto.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CompensarToggle />
          <AccountSelector selectedAccountId={selectedAccountId} onChange={onAccountChange} />
          {categoriasDisponibles.length > 0 && (
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
                <Tag className="h-3.5 w-3.5 text-zinc-400" />
              </div>
              <select
                value={categoriaSeleccionada}
                onChange={(e) => setCategoriaSeleccionada(e.target.value)}
                aria-label="Seleccionar categoría"
                className="appearance-none block w-full h-9 pl-8 pr-8 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 cursor-pointer min-w-[180px]"
              >
                {categoriasDisponibles.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
              </div>
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <div className="space-y-5">
          <div className="bg-white dark:bg-zinc-900 p-6 rounded-xl border border-zinc-200/80 dark:border-zinc-800 h-[340px] animate-pulse" />
          <div className="bg-white dark:bg-zinc-900 p-6 rounded-xl border border-zinc-200/80 dark:border-zinc-800 h-[240px] animate-pulse" />
        </div>
      ) : filas.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-16 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
          <BarChart3 className="w-10 h-10 text-zinc-300 dark:text-zinc-700 mb-3" />
          <h3 className="text-base font-semibold text-zinc-800 dark:text-zinc-200">Sin datos</h3>
          <p className="text-sm text-zinc-500 text-center max-w-sm mt-1">
            Importa y clasifica movimientos para analizar su evolución anual por categoría.
          </p>
        </div>
      ) : (
        <>
          <div className="bg-white dark:bg-zinc-900 p-6 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Evolución anual por concepto ·{' '}
                <span className="text-zinc-500 dark:text-zinc-400 font-normal">
                  {categoriaSeleccionada}
                </span>
              </h3>
              <div className="flex flex-wrap items-center gap-3.5">
                {anyosDisponibles.map((anyo, idx) => (
                  <div
                    key={anyo}
                    className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-xs"
                      style={{ backgroundColor: PALETA_ANYOS[idx % PALETA_ANYOS.length] }}
                    />
                    <span>{anyo}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 20, right: 12, left: -4, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#a1a1aa" opacity={0.18} />
                  <XAxis
                    dataKey="concepto"
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    angle={chartData.length > 7 ? -20 : 0}
                    textAnchor={chartData.length > 7 ? 'end' : 'middle'}
                    height={chartData.length > 7 ? 56 : 36}
                    tick={{ fill: '#71717a', fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatYAxis}
                    tick={{ fill: '#71717a', fontSize: 11 }}
                  />
                  <RechartsTooltip
                    content={<CustomTooltip />}
                    cursor={{ fill: 'rgba(161,161,170,0.08)' }}
                  />
                  {anyosDisponibles.map((anyo, idx) => (
                    <Bar
                      key={anyo}
                      dataKey={String(anyo)}
                      name={String(anyo)}
                      fill={PALETA_ANYOS[idx % PALETA_ANYOS.length]}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={34}
                    >
                      <LabelList
                        dataKey={String(anyo)}
                        position="top"
                        formatter={formatBarLabel}
                        style={{ fill: '#71717a', fontSize: 10, fontWeight: 500 }}
                      />
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200/80 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 text-[11px] uppercase tracking-wider font-semibold">
                    <th className="px-5 py-3.5">Concepto</th>
                    {anyosDisponibles.map((anyo) => (
                      <th key={anyo} className="px-5 py-3.5 text-right tabular-nums">
                        {anyo}
                      </th>
                    ))}
                    <th className="px-5 py-3.5 text-right">Variación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {filas.map((fila, idx) => (
                    <tr
                      key={fila.concepto}
                      className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/30 transition-colors"
                    >
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: PALETA_CONCEPTOS[idx % PALETA_CONCEPTOS.length],
                            }}
                          />
                          <span className="text-[13px] font-medium text-zinc-800 dark:text-zinc-200">
                            {fila.concepto}
                          </span>
                        </div>
                      </td>
                      {anyosDisponibles.map((anyo) => {
                        const total = fila.totalesPorAnyo[anyo];
                        return (
                          <td
                            key={anyo}
                            className="px-5 py-3 text-right text-[13px] tabular-nums text-zinc-700 dark:text-zinc-300"
                          >
                            {total !== undefined ? (
                              formatCurrency(total)
                            ) : (
                              <span className="text-zinc-300 dark:text-zinc-700">—</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-5 py-3 text-right">
                        <VariacionBadge tendencia={fila.tendencia} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-zinc-50 dark:bg-zinc-800/60 border-t border-zinc-200 dark:border-zinc-700 font-semibold">
                    <td className="px-5 py-3.5 text-xs text-zinc-900 dark:text-white uppercase tracking-wider">
                      Total
                    </td>
                    {anyosDisponibles.map((anyo) => (
                      <td
                        key={anyo}
                        className="px-5 py-3.5 text-right text-[13px] tabular-nums text-zinc-900 dark:text-white"
                      >
                        {formatCurrency(totalPorAnyo[anyo] ?? 0)}
                      </td>
                    ))}
                    <td className="px-5 py-3.5 text-right">
                      <VariacionBadge tendencia={variacionTotal} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default EvolutionStudies;
