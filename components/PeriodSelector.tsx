import React, { useEffect, useMemo } from 'react';
import { Calendar, ChevronDown, Loader2 } from 'lucide-react';
import { useFinanceData } from '../contexts/FinanceDataContext';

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
  const { loading, getPeriodosDisponibles } = useFinanceData();

  const periods = useMemo(
    () => getPeriodosDisponibles(selectedAccountId),
    [getPeriodosDisponibles, selectedAccountId]
  );

  useEffect(() => {
    if (periods.length === 0) return;
    const exists = periods.some((p) => p.anyo === selectedYear && p.mes === selectedMonth);
    if (!exists) {
      onChange(periods[0].anyo, periods[0].mes);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periods]);

  const availableYears = useMemo(
    () => Array.from(new Set<number>(periods.map((p) => p.anyo))).sort((a, b) => b - a),
    [periods]
  );

  const availableMonths = useMemo(
    () => periods.filter((p) => p.anyo === selectedYear).sort((a, b) => b.mes - a.mes),
    [periods, selectedYear]
  );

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

  if (loading && periods.length === 0) {
    return (
      <div
        className={`flex items-center gap-2 h-9 px-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg opacity-70 cursor-wait ${className}`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400" />
        <div className="h-3.5 w-20 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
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
