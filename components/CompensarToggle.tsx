import React from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { useFinanceData } from '../contexts/FinanceDataContext';

const CompensarToggle: React.FC = () => {
  const { compensarDevoluciones, setCompensarDevoluciones } = useFinanceData();

  return (
    <button
      type="button"
      onClick={() => setCompensarDevoluciones(!compensarDevoluciones)}
      aria-pressed={compensarDevoluciones}
      title={
        compensarDevoluciones
          ? 'Activo: las devoluciones en categorías de gasto restan del gasto en lugar de aparecer como ingresos, y las filas compensadas a 0 € se ocultan.'
          : 'Desactivado: mostrando todos los abonos positivos como ingresos brutos sin compensar.'
      }
      className={`h-9 px-3 rounded-lg border text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors ${
        compensarDevoluciones
          ? 'bg-[#007AFF]/10 border-[#007AFF]/30 text-[#007AFF] dark:bg-[#007AFF]/15 dark:border-[#007AFF]/35 dark:text-[#4DA3FF]'
          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-600 dark:text-zinc-300'
      }`}
    >
      <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
      <span className="hidden sm:inline">Compensar devoluciones</span>
    </button>
  );
};

export default CompensarToggle;
