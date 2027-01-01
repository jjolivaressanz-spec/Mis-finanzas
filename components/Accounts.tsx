import React, { useState, useEffect } from 'react';
import { formatCurrency } from '../services/supabase';
import {
  ComposedChart,
  Area,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
} from 'recharts';
import {
  TrendingUp,
  Plus,
  Trash2,
  Link2,
  Pencil,
  X,
  AlertTriangle,
  BarChart3,
} from 'lucide-react';
import { formatearIBAN } from '../services/iban';
import {
  ResumenCuentas,
  SaldoCuenta,
  actualizarAliasCuenta,
  asignarMovimientosSinCuenta,
  cargarResumenCuentas,
  crearCuenta,
  eliminarCuenta,
  mensajeEsquemaCuentas,
} from '../services/cuentas';

interface AccountsProps {
  onError: (msg: string) => void;
  onNotify?: (msg: string, type: 'success' | 'error' | 'info') => void;
}

const MultiLineTooltip = ({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}) => {
  if (!active || !payload || !payload.length || !label) return null;

  const isYear = /^\d{4}$/.test(String(label));
  const title = isYear
    ? `Cierre ${label}`
    : new Date(label).toLocaleDateString('es-ES', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

  return (
    <div className="bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 rounded-xl shadow-xl min-w-[180px]">
      <p className="text-[11px] text-zinc-400 mb-2 font-medium">{title}</p>
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-zinc-300">
              <span
                className="w-2 h-2 rounded-full shrink-0"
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

const vacio: ResumenCuentas = {
  cuentas: [],
  sinAsignar: { saldo: 0, ultimaFecha: null, numMovimientos: 0 },
  patrimonio: 0,
  evolucion: [],
  evolucionMulti: [],
  patrimonioAnual: [],
};

const Accounts: React.FC<AccountsProps> = ({ onError, onNotify }) => {
  const [loading, setLoading] = useState(true);
  const [resumen, setResumen] = useState<ResumenCuentas>(vacio);
  const [mostrarFormNueva, setMostrarFormNueva] = useState(false);
  const [alias, setAlias] = useState('');
  const [iban, setIban] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [asignando, setAsignando] = useState(false);
  const [cuentaAsignar, setCuentaAsignar] = useState('');

  const [editandoCuenta, setEditandoCuenta] = useState<SaldoCuenta | null>(null);
  const [aliasEditado, setAliasEditado] = useState('');
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);

  const [eliminandoCuenta, setEliminandoCuenta] = useState<SaldoCuenta | null>(null);
  const [procesandoBorrado, setProcesandoBorrado] = useState(false);

  const notify = (msg: string, type: 'success' | 'error' | 'info') => {
    if (onNotify) onNotify(msg, type);
    else if (type === 'error') onError(msg);
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const data = await cargarResumenCuentas();
      setResumen(data);
      setCuentaAsignar((prev) =>
        data.cuentas.some((c) => c.id === prev) ? prev : data.cuentas[0]?.id || ''
      );
    } catch (err: any) {
      console.error(err);
      onError(mensajeEsquemaCuentas(err) || err.message || 'Error cargando cuentas');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCrear = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    try {
      const creada = await crearCuenta(alias, iban);
      setAlias('');
      setIban('');
      setMostrarFormNueva(false);
      notify(`Cuenta "${creada.alias}" añadida correctamente.`, 'success');
      await fetchData();
    } catch (err: any) {
      onError(err.message || 'No se pudo crear la cuenta');
    } finally {
      setGuardando(false);
    }
  };

  const handleGuardarAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editandoCuenta) return;
    setGuardandoEdicion(true);
    try {
      await actualizarAliasCuenta(editandoCuenta.id, aliasEditado);
      notify('Nombre de la cuenta actualizado.', 'success');
      setEditandoCuenta(null);
      await fetchData();
    } catch (err: any) {
      onError(err.message || 'No se pudo actualizar el nombre de la cuenta');
    } finally {
      setGuardandoEdicion(false);
    }
  };

  const handleConfirmarEliminar = async (borrarMovimientos: boolean) => {
    if (!eliminandoCuenta) return;
    setProcesandoBorrado(true);
    try {
      await eliminarCuenta(eliminandoCuenta.id, borrarMovimientos);
      notify(
        borrarMovimientos
          ? `Cuenta "${eliminandoCuenta.alias}" y sus movimientos eliminados.`
          : `Cuenta "${eliminandoCuenta.alias}" eliminada (movimientos conservados sin cuenta).`,
        'success'
      );
      setEliminandoCuenta(null);
      await fetchData();
    } catch (err: any) {
      onError(err.message || 'No se pudo eliminar la cuenta');
    } finally {
      setProcesandoBorrado(false);
    }
  };

  const handleAsignar = async () => {
    if (!cuentaAsignar) return;
    setAsignando(true);
    try {
      const n = await asignarMovimientosSinCuenta(cuentaAsignar);
      if (n === 0) {
        notify('No había movimientos sin cuenta.', 'info');
      } else {
        notify(`${n} movimiento${n === 1 ? '' : 's'} asignado${n === 1 ? '' : 's'} correctamente.`, 'success');
      }
      await fetchData();
    } catch (err: any) {
      onError(err.message || 'No se pudieron asignar los movimientos');
    } finally {
      setAsignando(false);
    }
  };

  const formatYAxis = (val: number) => {
    if (val === 0) return '0';
    return `${(val / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}k`;
  };

  const formatXAxis = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString('es-ES', { month: 'short', year: '2-digit' });
  };

  return (
    <div className="space-y-6">
      {/* Cabecera limpia Mercury / macOS */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Estado de Cuentas
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Patrimonio consolidado y evolución histórica de tesorería de los últimos 24 meses.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMostrarFormNueva((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-[13px] font-medium transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
          Añadir cuenta
        </button>
      </div>

      {/* Formulario colapsable Nueva cuenta */}
      {mostrarFormNueva && (
        <form
          onSubmit={handleCrear}
          className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Nueva cuenta</h3>
            <button
              type="button"
              onClick={() => setMostrarFormNueva(false)}
              className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Nombre / Alias</span>
              <input
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                placeholder="Ej: Cuenta nómina"
                className="mt-1 w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-zinc-100/10"
                required
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">IBAN</span>
              <input
                value={iban}
                onChange={(e) => setIban(e.target.value)}
                placeholder="ES00 0000 0000 0000 0000 0000"
                className="mt-1 w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 text-sm font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-zinc-100/10"
                required
              />
            </label>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={guardando}
                className="w-full md:w-auto h-9 px-4 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-sm font-medium disabled:opacity-50 transition-colors"
              >
                {guardando ? 'Guardando…' : 'Guardar cuenta'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Aviso de movimientos huérfanos */}
      {resumen.sinAsignar.numMovimientos > 0 && (
        <div className="bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-900/50 rounded-xl px-4 py-3.5 flex flex-col md:flex-row md:items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 flex-1">
            <strong>
              {resumen.sinAsignar.numMovimientos} movimiento{resumen.sinAsignar.numMovimientos === 1 ? '' : 's'} sin cuenta asignada
            </strong>
            {resumen.cuentas.length > 0
              ? ' — no se incluyen en el patrimonio consolidado hasta asignarlos.'
              : ' — añade tu primera cuenta para asignarlos.'}
          </p>
          {resumen.cuentas.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={cuentaAsignar}
                onChange={(e) => setCuentaAsignar(e.target.value)}
                className="h-8 rounded-lg border border-amber-300/80 bg-white dark:bg-zinc-900 dark:border-amber-800 px-2.5 text-xs font-medium text-zinc-800 dark:text-zinc-100"
              >
                {resumen.cuentas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.alias}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAsignar}
                disabled={asignando || !cuentaAsignar}
                className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" />
                {asignando ? 'Asignando…' : 'Asignar'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tarjetas de Cuentas + Patrimonio Neto */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* Patrimonio Neto primero — card protagonista oscura sobria */}
        <div className="bg-zinc-900 dark:bg-zinc-900 p-5 rounded-xl border border-zinc-800 text-white flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Patrimonio Neto</span>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
              {resumen.cuentas.length === 0
                ? 'Sin cuentas'
                : `${resumen.cuentas.length} cuenta${resumen.cuentas.length === 1 ? '' : 's'}`}
            </span>
          </div>
          <div className="mt-4">
            <p className="text-3xl font-semibold tracking-tight tabular-nums">
              {loading ? (
                <span className="inline-block h-8 w-36 bg-zinc-800 rounded animate-pulse" />
              ) : (
                formatCurrency(resumen.patrimonio)
              )}
            </p>
            <p className="text-xs text-zinc-400 mt-1.5">Suma consolidada de saldos bancarios</p>
          </div>
        </div>

        {/* Una tarjeta blanca limpia por cuenta con indicador de color discreto */}
        {resumen.cuentas.map((cuenta) => (
          <div
            key={cuenta.id}
            className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex flex-col justify-between group"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: cuenta.color.hex }}
                />
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200 truncate">
                  {cuenta.alias}
                </span>
              </div>
              <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 transition-opacity shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditandoCuenta(cuenta);
                    setAliasEditado(cuenta.alias);
                  }}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                  title="Cambiar nombre"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEliminandoCuenta(cuenta)}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                  title="Eliminar cuenta"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="mt-4">
              <p className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 tabular-nums">
                {loading ? (
                  <span className="inline-block h-7 w-32 bg-zinc-100 dark:bg-zinc-800 rounded animate-pulse" />
                ) : (
                  formatCurrency(cuenta.saldo)
                )}
              </p>
              <p className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 mt-1.5 truncate">
                {formatearIBAN(cuenta.iban)}
              </p>
              <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">
                {cuenta.ultimaFecha
                  ? `Sincronizado · ${new Date(cuenta.ultimaFecha).toLocaleDateString('es-ES', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}`
                  : 'Sin movimientos'}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Gráficos: Evolución 24m + Patrimonio por Año */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-zinc-900 p-6 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex flex-col">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Evolución histórica (24 meses)
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-zinc-900 dark:bg-zinc-100 rounded-full" />
                Total
              </span>
              {resumen.cuentas.map((c) => (
                <span key={c.id} className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color.hex }} />
                  {c.alias}
                </span>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="h-[300px] w-full bg-zinc-100 dark:bg-zinc-800/50 rounded-lg animate-pulse" />
          ) : resumen.evolucionMulti.length === 0 ? (
            <div className="h-[300px] flex flex-col items-center justify-center text-zinc-400 bg-zinc-50/70 dark:bg-zinc-950/30 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800">
              <TrendingUp className="w-8 h-8 mb-2 opacity-30" />
              <p className="text-xs font-medium">Sin movimientos para dibujar la evolución</p>
            </div>
          ) : (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={resumen.evolucionMulti}
                  margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="colorSaldoTotal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.14} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#a1a1aa" opacity={0.18} />
                  <XAxis
                    dataKey="fecha"
                    tickFormatter={formatXAxis}
                    minTickGap={60}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#71717a', fontSize: 11 }}
                    dy={8}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatYAxis}
                    tick={{ fill: '#71717a', fontSize: 11 }}
                    dx={-4}
                  />
                  <RechartsTooltip
                    content={<MultiLineTooltip />}
                    cursor={{ stroke: '#71717a', strokeWidth: 1, strokeDasharray: '3 3' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="Total"
                    name="Total"
                    stroke="#2563eb"
                    strokeWidth={2.2}
                    fillOpacity={1}
                    fill="url(#colorSaldoTotal)"
                    isAnimationActive={false}
                  />
                  {resumen.cuentas.map((c) => (
                    <Line
                      key={c.id}
                      type="monotone"
                      dataKey={c.id}
                      name={c.alias}
                      stroke={c.color.hex}
                      strokeWidth={1.4}
                      strokeOpacity={0.85}
                      dot={false}
                      isAnimationActive={false}
                    />
                  ))}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-zinc-900 p-6 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex flex-col">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Patrimonio por año
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-zinc-800 dark:bg-zinc-200" />
                Total
              </span>
              {resumen.cuentas.map((c) => (
                <span key={c.id} className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: c.color.hex }} />
                  {c.alias}
                </span>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="h-[300px] w-full bg-zinc-100 dark:bg-zinc-800/50 rounded-lg animate-pulse" />
          ) : resumen.patrimonioAnual.length === 0 ? (
            <div className="h-[300px] flex flex-col items-center justify-center text-zinc-400 bg-zinc-50/70 dark:bg-zinc-950/30 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800">
              <BarChart3 className="w-8 h-8 mb-2 opacity-30" />
              <p className="text-xs font-medium">Sin datos anuales disponibles</p>
            </div>
          ) : (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={resumen.patrimonioAnual}
                  margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#a1a1aa" opacity={0.18} />
                  <XAxis
                    dataKey="anyo"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#71717a', fontSize: 12, fontWeight: 500 }}
                    dy={8}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatYAxis}
                    tick={{ fill: '#71717a', fontSize: 11 }}
                    dx={-4}
                  />
                  <RechartsTooltip
                    content={<MultiLineTooltip />}
                    cursor={{ fill: 'rgba(161,161,170,0.08)' }}
                  />
                  <Bar dataKey="Total" name="Total" fill="#27272a" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  {resumen.cuentas.map((c) => (
                    <Bar
                      key={c.id}
                      dataKey={c.id}
                      name={c.alias}
                      fill={c.color.hex}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Modal Editar Alias */}
      {editandoCuenta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 flex justify-between items-center">
              <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-50">
                Cambiar nombre de la cuenta
              </h3>
              <button
                onClick={() => setEditandoCuenta(null)}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGuardarAlias} className="p-6 space-y-4">
              <div>
                <span className="block text-[11px] uppercase tracking-wider font-medium text-zinc-400 mb-1">
                  IBAN
                </span>
                <p className="text-xs font-mono text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800/60 px-3 py-2 rounded-lg border border-zinc-200/70 dark:border-zinc-800">
                  {formatearIBAN(editandoCuenta.iban)}
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Nombre de la cuenta
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={aliasEditado}
                  onChange={(e) => setAliasEditado(e.target.value)}
                  className="w-full h-9 px-3 border border-zinc-200 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                />
              </div>
              <div className="pt-2 flex gap-2.5 justify-end">
                <button
                  type="button"
                  onClick={() => setEditandoCuenta(null)}
                  className="h-9 px-4 border border-zinc-200 dark:border-zinc-700 rounded-lg text-zinc-700 dark:text-zinc-300 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoEdicion || !aliasEditado.trim()}
                  className="h-9 px-4 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 text-white rounded-lg text-xs font-medium disabled:opacity-50"
                >
                  {guardandoEdicion ? 'Guardando…' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Eliminar Cuenta */}
      {eliminandoCuenta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 max-w-md w-full p-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                  Eliminar cuenta
                </h3>
                <p className="text-xs text-zinc-500">
                  {eliminandoCuenta.alias} · {formatearIBAN(eliminandoCuenta.iban)}
                </p>
              </div>
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-300 mb-5">
              Esta cuenta tiene{' '}
              <strong>
                {eliminandoCuenta.numMovimientos} movimiento{eliminandoCuenta.numMovimientos === 1 ? '' : 's'}
              </strong>{' '}
              asociado{eliminandoCuenta.numMovimientos === 1 ? '' : 's'}. Elige cómo deseas eliminarla:
            </p>
            <div className="space-y-2">
              <button
                type="button"
                disabled={procesandoBorrado}
                onClick={() => handleConfirmarEliminar(true)}
                className="w-full h-9 px-4 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold transition-colors"
              >
                {procesandoBorrado
                  ? 'Eliminando…'
                  : `Eliminar cuenta y sus ${eliminandoCuenta.numMovimientos} movimientos`}
              </button>
              {eliminandoCuenta.numMovimientos > 0 && (
                <button
                  type="button"
                  disabled={procesandoBorrado}
                  onClick={() => handleConfirmarEliminar(false)}
                  className="w-full h-9 px-4 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 rounded-lg text-xs font-medium transition-colors"
                >
                  Eliminar solo la cuenta (dejar movimientos sin asignar)
                </button>
              )}
              <button
                type="button"
                disabled={procesandoBorrado}
                onClick={() => setEliminandoCuenta(null)}
                className="w-full h-9 px-4 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 rounded-lg text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Accounts;
