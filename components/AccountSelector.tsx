import React, { useEffect, useState } from 'react';
import { Landmark, ChevronDown } from 'lucide-react';
import { Cuenta, listarCuentas } from '../services/cuentas';

interface AccountSelectorProps {
  selectedAccountId: string | null;
  onChange: (accountId: string | null) => void;
  cuentas?: Cuenta[];
  className?: string;
}

const AccountSelector: React.FC<AccountSelectorProps> = ({
  selectedAccountId,
  onChange,
  cuentas: cuentasProp,
  className = '',
}) => {
  const [cuentasLocal, setCuentasLocal] = useState<Cuenta[]>([]);

  useEffect(() => {
    if (cuentasProp) return;
    listarCuentas()
      .then(setCuentasLocal)
      .catch((err) => console.error('Error cargando cuentas:', err));
  }, [cuentasProp]);

  const cuentas = cuentasProp ?? cuentasLocal;
  if (cuentas.length === 0) return null;

  return (
    <div className={`relative ${className}`}>
      <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
        <Landmark className="h-3.5 w-3.5 text-zinc-400" />
      </div>
      <select
        value={selectedAccountId ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        aria-label="Filtrar por cuenta"
        className="appearance-none block w-full h-9 pl-8 pr-8 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-zinc-100/10 transition-colors cursor-pointer min-w-[160px]"
      >
        <option value="">Todas las cuentas</option>
        {cuentas.map((c) => (
          <option key={c.id} value={c.id}>
            {c.alias}
          </option>
        ))}
      </select>
      <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
        <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
      </div>
    </div>
  );
};

export default AccountSelector;
