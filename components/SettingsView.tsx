import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  Trash2,
  RotateCcw,
  AlertTriangle,
  Loader2,
  Database,
  BookOpen,
  Landmark,
} from 'lucide-react';
import { supabase } from '../services/supabase';
import { fetchTodosPaginado } from '../services/movimientos';
import { listarCuentas } from '../services/cuentas';

interface SettingsViewProps {
  onNotify: (msg: string, type: 'success' | 'error' | 'info') => void;
}

type DestructiveAction = 'movimientos' | 'diccionario' | 'reset';

interface BackupPayload {
  version: number;
  exportedAt: string;
  cuentas: { iban: string; alias: string }[];
  reglas: {
    patron: string;
    categoria: string;
    concepto_reducido: string;
    es_generica?: boolean;
  }[];
  movimientos: {
    fecha: string;
    fecha_valor?: string | null;
    movimiento: string;
    mas_datos?: string | null;
    importe: number;
    saldo?: number | null;
    categoria?: string | null;
    concepto_reducido?: string | null;
    cuenta_iban?: string | null;
  }[];
}

const SettingsView: React.FC<SettingsViewProps> = ({ onNotify }) => {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    cuentas: 0,
    movimientos: 0,
    reglas: 0,
    genericas: 0,
  });

  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null);
  const [confirmAction, setConfirmAction] = useState<DestructiveAction | null>(null);
  const [processingAction, setProcessingAction] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadStats = async () => {
    setLoading(true);
    try {
      const [cuentasRes, movsRes, reglasRes, genRes] = await Promise.all([
        supabase.from('cuentas').select('id', { count: 'exact', head: true }),
        supabase.from('movimientos_bancarios').select('id', { count: 'exact', head: true }),
        supabase.from('diccionario_categorias').select('id', { count: 'exact', head: true }),
        supabase
          .from('diccionario_categorias')
          .select('id', { count: 'exact', head: true })
          .eq('es_generica', true),
      ]);

      setStats({
        cuentas: cuentasRes.count ?? 0,
        movimientos: movsRes.count ?? 0,
        reglas: reglasRes.count ?? 0,
        genericas: genRes.count ?? 0,
      });
    } catch (err: any) {
      onNotify(err.message || 'Error cargando estadísticas', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleExport = async () => {
    setExporting(true);
    try {
      const [cuentas, reglas, movimientos] = await Promise.all([
        listarCuentas(),
        fetchTodosPaginado<any>((from, to) =>
          supabase
            .from('diccionario_categorias')
            .select('patron, categoria, concepto_reducido, es_generica')
            .order('categoria', { ascending: true })
            .range(from, to)
        ),
        fetchTodosPaginado<any>((from, to) =>
          supabase
            .from('movimientos_bancarios')
            .select(
              'fecha, fecha_valor, movimiento, mas_datos, importe, saldo, categoria, concepto_reducido, cuenta_id'
            )
            .order('fecha', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)
        ),
      ]);

      const ibanById = new Map(cuentas.map((c) => [c.id, c.iban]));
      const payload: BackupPayload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        cuentas: cuentas.map((c) => ({ iban: c.iban, alias: c.alias })),
        reglas: reglas.map((r) => ({
          patron: r.patron,
          categoria: r.categoria,
          concepto_reducido: r.concepto_reducido,
          es_generica: Boolean(r.es_generica),
        })),
        movimientos: movimientos.map((m) => ({
          fecha: m.fecha,
          fecha_valor: m.fecha_valor,
          movimiento: m.movimiento,
          mas_datos: m.mas_datos,
          importe: Number(m.importe),
          saldo: m.saldo !== null ? Number(m.saldo) : null,
          categoria: m.categoria,
          concepto_reducido: m.concepto_reducido,
          cuenta_iban: m.cuenta_id ? ibanById.get(m.cuenta_id) ?? null : null,
        })),
      };

      const now = new Date();
      const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
        now.getDate()
      ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(
        now.getMinutes()
      ).padStart(2, '0')}`;

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `FinanzasPro-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      onNotify(
        `Copia de seguridad exportada (${movimientos.length} movimientos, ${reglas.length} reglas, ${cuentas.length} cuentas).`,
        'success'
      );
    } catch (err: any) {
      onNotify(err.message || 'No se pudo exportar la copia de seguridad', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleSelectBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as BackupPayload;
        if (
          !parsed ||
          !Array.isArray(parsed.cuentas) ||
          !Array.isArray(parsed.reglas) ||
          !Array.isArray(parsed.movimientos)
        ) {
          throw new Error('El archivo no parece una copia de seguridad válida de FinanzasPro.');
        }
        setPendingBackup(parsed);
      } catch (err: any) {
        onNotify(err.message || 'Error leyendo el archivo JSON de backup', 'error');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup) return;
    setRestoring(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error('Sesión no activa.');
      const userId = userData.user.id;

      const { error: delMovErr } = await supabase
        .from('movimientos_bancarios')
        .delete()
        .eq('user_id', userId);
      if (delMovErr) throw delMovErr;

      const { error: delRegErr } = await supabase
        .from('diccionario_categorias')
        .delete()
        .eq('user_id', userId);
      if (delRegErr) throw delRegErr;

      const { error: delCueErr } = await supabase.from('cuentas').delete().eq('user_id', userId);
      if (delCueErr) throw delCueErr;

      const idByIban = new Map<string, string>();
      if (pendingBackup.cuentas.length > 0) {
        const { data: insertedCuentas, error: insCueErr } = await supabase
          .from('cuentas')
          .insert(
            pendingBackup.cuentas.map((c) => ({
              user_id: userId,
              iban: c.iban,
              alias: c.alias,
            }))
          )
          .select('id, iban');
        if (insCueErr) throw insCueErr;
        for (const c of insertedCuentas ?? []) {
          idByIban.set(c.iban, c.id);
        }
      }

      for (let i = 0; i < pendingBackup.reglas.length; i += 500) {
        const batch = pendingBackup.reglas.slice(i, i + 500).map((r) => ({
          user_id: userId,
          patron: r.patron,
          categoria: r.categoria,
          concepto_reducido: r.concepto_reducido,
          es_generica: Boolean(r.es_generica),
        }));
        const { error } = await supabase.from('diccionario_categorias').insert(batch);
        if (error) throw error;
      }

      for (let i = 0; i < pendingBackup.movimientos.length; i += 500) {
        const batch = pendingBackup.movimientos.slice(i, i + 500).map((m) => ({
          user_id: userId,
          fecha: m.fecha,
          fecha_valor: m.fecha_valor ?? m.fecha,
          movimiento: m.movimiento,
          mas_datos: m.mas_datos ?? null,
          importe: m.importe,
          saldo: m.saldo ?? 0,
          cuenta_id: m.cuenta_iban ? idByIban.get(m.cuenta_iban) ?? null : null,
        }));
        const { error } = await supabase.from('movimientos_bancarios').insert(batch);
        if (error) throw error;
      }

      onNotify('Copia de seguridad restaurada correctamente.', 'success');
      setPendingBackup(null);
      await loadStats();
    } catch (err: any) {
      onNotify(err.message || 'No se pudo restaurar la copia de seguridad', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const executeDestructiveAction = async () => {
    if (!confirmAction) return;
    setProcessingAction(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error('Sesión no activa.');
      const userId = userData.user.id;

      if (confirmAction === 'movimientos') {
        const { error } = await supabase
          .from('movimientos_bancarios')
          .delete()
          .eq('user_id', userId);
        if (error) throw error;
        onNotify('Todos los movimientos han sido eliminados.', 'success');
      } else if (confirmAction === 'diccionario') {
        const { error } = await supabase
          .from('diccionario_categorias')
          .delete()
          .eq('user_id', userId);
        if (error) throw error;
        onNotify('Todas las reglas del diccionario han sido eliminadas.', 'success');
      } else if (confirmAction === 'reset') {
        const { error: e1 } = await supabase
          .from('movimientos_bancarios')
          .delete()
          .eq('user_id', userId);
        if (e1) throw e1;
        const { error: e2 } = await supabase
          .from('diccionario_categorias')
          .delete()
          .eq('user_id', userId);
        if (e2) throw e2;
        const { error: e3 } = await supabase.from('cuentas').delete().eq('user_id', userId);
        if (e3) throw e3;
        onNotify('Aplicación restablecida a valores iniciales.', 'success');
      }

      setConfirmAction(null);
      await loadStats();
    } catch (err: any) {
      onNotify(err.message || 'Error ejecutando la acción', 'error');
    } finally {
      setProcessingAction(false);
    }
  };

  const actionDetails: Record<
    DestructiveAction,
    { title: string; message: string; buttonLabel: string }
  > = {
    movimientos: {
      title: 'Borrar todos los movimientos',
      message:
        'Se eliminarán todos tus movimientos bancarios importados. Tus cuentas y reglas se mantendrán. Esta acción no se puede deshacer.',
      buttonLabel: 'Borrar movimientos',
    },
    diccionario: {
      title: 'Borrar todas las reglas',
      message:
        'Se eliminarán todas las reglas de clasificación del diccionario. Esta acción no se puede deshacer.',
      buttonLabel: 'Borrar reglas',
    },
    reset: {
      title: 'Restablecer aplicación completa',
      message:
        'Se eliminarán TODOS tus movimientos, reglas del diccionario y cuentas registradas. Esta acción no se puede deshacer.',
      buttonLabel: 'Restablecer todo',
    },
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Cabecera limpia */}
      <div className="pb-2 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          Ajustes y Copia de Seguridad
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Estado de tus datos, exportación o restauración en JSON y mantenimiento.
        </p>
      </div>

      {/* Estado actual */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-zinc-500">Cuentas</p>
            <p className="text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50 mt-1.5">
              {loading ? '—' : stats.cuentas}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
            <Landmark className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-zinc-500">Movimientos</p>
            <p className="text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50 mt-1.5">
              {loading ? '—' : stats.movimientos.toLocaleString('es-ES')}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
            <Database className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-zinc-500">Reglas</p>
            <p className="text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50 mt-1.5">
              {loading ? '—' : stats.reglas}
            </p>
            {!loading && (
              <p className="text-[11px] text-zinc-400 mt-0.5">
                {stats.genericas} genéricas · {stats.reglas - stats.genericas} personalizadas
              </p>
            )}
          </div>
          <div className="p-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
            <BookOpen className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Copia de seguridad */}
      <div className="bg-white dark:bg-zinc-900 p-6 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Copia de seguridad
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
            Exporta un archivo <code>.json</code> con todas tus cuentas, reglas del diccionario y movimientos. Restaurar sustituye todos los datos actuales de tu usuario por los del backup.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="inline-flex items-center gap-2 h-9 px-4 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium rounded-lg disabled:opacity-50 transition-colors"
          >
            {exporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {exporting ? 'Exportando…' : 'Exportar copia (.json)'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleSelectBackupFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={restoring}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 h-9 px-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-medium rounded-lg transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-zinc-500" />
            Restaurar copia…
          </button>
        </div>
      </div>

      {/* Zona de mantenimiento */}
      <div className="bg-white dark:bg-zinc-900 p-6 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-rose-600 dark:text-rose-400">
            Zona de mantenimiento
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Acciones destructivas irreversibles. Exporta una copia de seguridad antes de continuar.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={stats.movimientos === 0}
            onClick={() => setConfirmAction('movimientos')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 rounded-lg text-xs font-medium disabled:opacity-40 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Borrar movimientos
          </button>

          <button
            type="button"
            disabled={stats.reglas === 0}
            onClick={() => setConfirmAction('diccionario')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 rounded-lg text-xs font-medium disabled:opacity-40 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Borrar reglas
          </button>

          <button
            type="button"
            disabled={stats.movimientos === 0 && stats.reglas === 0 && stats.cuentas === 0}
            onClick={() => setConfirmAction('reset')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-medium disabled:opacity-40 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restablecer todo
          </button>
        </div>
      </div>

      {/* Modal confirmar restauración */}
      {pendingBackup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 max-w-md w-full p-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                Restaurar copia de seguridad
              </h3>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300 mb-3 leading-relaxed">
              Se sustituirán <strong>todos tus datos actuales</strong> por el contenido de este backup:
            </p>
            <ul className="text-xs bg-zinc-50 dark:bg-zinc-800/60 rounded-lg p-3 space-y-1 text-zinc-600 dark:text-zinc-300 mb-5 font-mono">
              <li>Cuentas: {pendingBackup.cuentas.length}</li>
              <li>Reglas de diccionario: {pendingBackup.reglas.length}</li>
              <li>Movimientos: {pendingBackup.movimientos.length}</li>
              {pendingBackup.exportedAt && (
                <li>Fecha: {new Date(pendingBackup.exportedAt).toLocaleString('es-ES')}</li>
              )}
            </ul>
            <div className="flex gap-2.5 justify-end">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setPendingBackup(null)}
                className="h-9 px-4 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-lg text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={handleConfirmRestore}
                className="h-9 px-4 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {restoring && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {restoring ? 'Restaurando…' : 'Restaurar ahora'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal confirmar acción destructiva */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 max-w-md w-full p-6 text-center">
            <div className="w-12 h-12 bg-rose-50 dark:bg-rose-950/40 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50 mb-1.5">
              {actionDetails[confirmAction].title}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-5 leading-relaxed">
              {actionDetails[confirmAction].message}
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={processingAction}
                onClick={() => setConfirmAction(null)}
                className="flex-1 h-9 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-lg text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={processingAction}
                onClick={executeDestructiveAction}
                className="flex-1 h-9 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                {processingAction && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {actionDetails[confirmAction].buttonLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SettingsView;
