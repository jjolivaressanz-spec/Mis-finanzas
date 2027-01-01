import React, { useState, useEffect } from 'react';
import { Calendar, ChevronDown, Loader2, AlertCircle } from 'lucide-react';
import { fetchPeriodosDisponibles, PeriodoDisponible } from '../services/movimientos';

interface PeriodSelectorProps {
  selectedYear: number;
  selectedMonth: number;
  selectedAccountId?: string | null;
  onChange: (year: number, month: number) => void;
  className?: string;
}

const PeriodSelector: React.FC<PeriodSelectorProps> = ({
  selectedYear,
  selectedMonth,
  selectedAccountId = null,
  onChange,
  className = '',
}) => {
  const [periods, setPeriods] = useState<PeriodoDisponible[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const fetchPeriods = async () => {
      setLoading(true);
      setError(false);
      try {
        const periodData = await fetchPeriodosDisponibles(selectedAccountId);
        if (!active) return;

        setPeriods(periodData);
        if (periodData.length > 0) {
          const exists = periodData.some(
            (p) => p.anyo === selectedYear && p.mes === selectedMonth
          );
          if (!exists) {
            onChange(periodData[0].anyo, periodData[0].mes);
          }
        }
      } catch (err) {
        console.error('Error fetching periods:', err);
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchPeriods();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAccountId]);

  const availableYears = Array.from(new Set(periods.map((p) => p.anyo))).sort(
    (a: number, b: number) => b - a
  );

  const availableMonths = periods
    .filter((p) => p.anyo === selectedYear)
    .sort((a, b) => b.mes - a.mes);

  const handleYearChange = (newYear: number) => {
    const monthsForNewYear = periods.filter((p) => p.anyo === newYear);
    const sameMonthExists = monthsForNewYear.find((p) => p.mes === selectedMonth);

    if (sameMonthExists) {
      onChange(newYear, selectedMonth);
    } else if (monthsForNewYear.length > 0) {
      const latestMonth = [...monthsForNewYear].sort((a, b) => b.mes - a.mes)[0];
      onChange(newYear, latestMonth.mes);
    } else {
      onChange(newYear, 1);
    }
  };

  if (loading) {
    return (
      <div
        className={`flex items-center gap-2 h-9 px-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg opacity-70 cursor-wait ${className}`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400" />
        <div className="h-3.5 w-20 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
      </div>
    );
  }

  if (error && periods.length === 0) {
    return (
      <div
        className="text-rose-600 text-xs flex items-center gap-1 bg-rose-50 dark:bg-rose-950/30 px-2.5 h-9 rounded-lg border border-rose-200 dark:border-rose-900"
        title="Error cargando periodos"
      >
        <AlertCircle className="w-3.5 h-3.5" />
        <span>Error</span>
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
          <Calendar className="h-3.5 w-3.5 text-zinc-400" />
        </div>
        <select
          value={selectedMonth}
          onChange={(e) => onChange(selectedYear, Number(e.target.value))}
          className="appearance-none block w-full h-9 pl-8 pr-8 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-zinc-100/10 transition-colors cursor-pointer min-w-[125px]"
        >
          {availableMonths.map((p) => (
            <option key={p.mes} value={p.mes}>
              {p.mes_nombre}
            </option>
          ))}
          {availableMonths.length === 0 && <option disabled>Sin datos</option>}
        </select>
        <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
          <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
        </div>
      </div>

      <div className="relative">
        <select
          value={selectedYear}
          onChange={(e) => handleYearChange(Number(e.target.value))}
          className="appearance-none block w-full h-9 pl-3 pr-8 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-zinc-100/10 transition-colors cursor-pointer min-w-[84px]"
        >
          {availableYears.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
          {availableYears.length === 0 && <option value={selectedYear}>{selectedYear}</option>}
        </select>
        <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
          <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
        </div>
      </div>
    </div>
  );
};

export default PeriodSelector;
