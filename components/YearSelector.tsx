import React, { useEffect, useMemo } from 'react';
import { Calendar, ChevronDown, Loader2 } from 'lucide-react';
import { useFinanceData } from '../contexts/FinanceDataContext';

interface YearSelectorProps {
  selectedYear: number;
  selectedAccountId?: string | null;
  onChange: (year: number) => void;
  className?: string;
}

const YearSelector: React.FC<YearSelectorProps> = ({
  selectedYear,
  selectedAccountId = null,
  onChange,
  className = '',
}) => {
  const { loading, getAnyosDisponibles } = useFinanceData();

  const years = useMemo(() => {
    const list = getAnyosDisponibles(selectedAccountId);
    return list.length > 0 ? list : [new Date().getFullYear()];
  }, [getAnyosDisponibles, selectedAccountId]);

  useEffect(() => {
    if (years.length > 0 && !years.includes(selectedYear)) {
      onChange(years[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [years]);

  if (loading && years.length === 0) {
    return (
      <div
        className={`flex items-center gap-2 h-9 px-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg opacity-70 cursor-wait ${className}`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400" />
        <div className="h-3.5 w-10 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse" />
      </div>
    );
  }

  return (
    <div className={`relative inline-block text-left ${className}`}>
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
          <Calendar className="h-3.5 w-3.5 text-zinc-400" />
        </div>
        <select
          value={selectedYear}
          onChange={(e) => onChange(Number(e.target.value))}
          className="appearance-none block w-full h-9 pl-8 pr-8 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-zinc-100/10 transition-colors cursor-pointer min-w-[92px]"
        >
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
        <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
          <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
        </div>
      </div>
    </div>
  );
};

export default YearSelector;
