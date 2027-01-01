import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  Upload,
  FileText,
  AlertCircle,
  Search,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Info,
  Trash2,
  Database,
  Loader2,
  Pencil,
  CheckCircle2,
  Circle,
  AlertTriangle,
  Link2,
  Plus,
  X,
} from 'lucide-react';
import { getMonthName, formatCurrency, supabase } from '../services/supabase';
import { extraerIBAN, formatearIBAN, normalizarIBAN } from '../services/iban';
import {
  Cuenta,
  actualizarAliasCuenta,
  asignarMovimientosSinCuenta,
  contarMovimientosCuenta,
  contarMovimientosSinCuenta,
  crearCuenta,
  eliminarCuenta,
  listarCuentas,
  mensajeEsquemaCuentas,
  ultimaFechaCuenta,
} from '../services/cuentas';

interface ParsedMovement {
  fecha: string;
  fecha_valor: string;
  anyo: number;
  mes: number;
  mes_nombre: string;
  movimiento: string;
  mas_datos: string | null;
  importe: number;
  saldo: number;
  concepto_reducido: string;
  categoria: string;
}

interface ImportDashboardProps {
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

const ImportDashboard: React.FC<ImportDashboardProps> = ({ onNotify }) => {
  const [fileData, setFileData] = useState<ParsedMovement[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all');

  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [sortField, setSortField] = useState<keyof ParsedMovement>('fecha');
  const [sortAscending, setSortAscending] = useState(false);
  const [lastUpdateLimit, setLastUpdateLimit] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [cuentaId, setCuentaId] = useState('');
  const [cuentaDelFichero, setCuentaDelFichero] = useState<string | null>(null);
  const [huerfanosCount, setHuerfanosCount] = useState(0);
  const [cuentaHuerfanos, setCuentaHuerfanos] = useState('');
  const [asignandoHuerfanos, setAsignandoHuerfanos] = useState(false);

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [ibanPrefijado, setIbanPrefijado] = useState<string | null>(null);

  const [mostrarFormCuenta, setMostrarFormCuenta] = useState(false);
  const [aliasNueva, setAliasNueva] = useState('');
  const [ibanNueva, setIbanNueva] = useState('');
  const [creandoCuenta, setCreandoCuenta] = useState(false);

  const [editandoCuenta, setEditandoCuenta] = useState<Cuenta | null>(null);
  const [aliasEditado, setAliasEditado] = useState('');
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);

  const [eliminandoCuenta, setEliminandoCuenta] = useState<{
    cuenta: Cuenta;
    numMovs: number;
  } | null>(null);
  const [borrandoCuenta, setBorrandoCuenta] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const recargarCuentas = async () => {
    const [lista, huerfanos] = await Promise.all([
      listarCuentas(),
      contarMovimientosSinCuenta().catch(() => 0),
    ]);
    setCuentas(lista);
    setHuerfanosCount(huerfanos);
    setCuentaHuerfanos((prev) =>
      lista.some((c) => c.id === prev) ? prev : lista[0]?.id || ''
    );
    setCuentaId((prev) => (lista.some((c) => c.id === prev) ? prev : ''));
    return lista;
  };

  React.useEffect(() => {
    recargarCuentas().catch((err) => {
      onNotify(mensajeEsquemaCuentas(err) || 'No se pudieron cargar las cuentas', 'error');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (!cuentaId) {
      setLastUpdateLimit(null);
      return;
    }
    ultimaFechaCuenta(cuentaId)
      .then(setLastUpdateLimit)
      .catch((err) => console.error(err));
  }, [cuentaId]);

  const parseExcelDate = (val: any): string => {
    if (val === undefined || val === null || val === '') return '';

    if (val instanceof Date) {
      try {
        const year = val.getFullYear();
        const month = String(val.getMonth() + 1).padStart(2, '0');
        const day = String(val.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
      } catch {
        // Fallback
      }
    }

    if (typeof val === 'number') {
      try {
        const date = new Date(Math.round((val - 25569) * 86400 * 1000));
        return date.toISOString().split('T')[0];
      } catch {
        // Fallback
      }
    }

    if (typeof val === 'string') {
      const cleaned = val.trim();
      const parts = cleaned.split(/[/-]/);
      if (parts.length === 3) {
        if (parts[0].length === 4) {
          return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
        }
        let day = parts[0];
        let month = parts[1];
        let year = parts[2];
        if (day.length === 1) day = '0' + day;
        if (month.length === 1) month = '0' + month;
        if (year.length === 2) year = '20' + year;
        return `${year}-${month}-${day}`;
      }
    }

    return String(val);
  };

  const parseExcelAmount = (val: any): number => {
    if (val === undefined || val === null || val === '') return 0;
    if (typeof val === 'number') return val;

    if (typeof val === 'string') {
      let str = val.trim();
      if (str.includes('.') && str.includes(',')) {
        str = str.replace(/\./g, '').replace(/,/g, '.');
      } else if (str.includes(',')) {
        str = str.replace(/,/g, '.');
      }
      const num = parseFloat(str);
      return isNaN(num) ? 0 : num;
    }

    return 0;
  };

  const handleFile = (file: File) => {
    if (!file) return;
    setBannerError(null);
    setIbanPrefijado(null);

    const name = file.name;
    const extension = name.split('.').pop()?.toLowerCase();

    if (extension !== 'xlsx' && extension !== 'xls' && extension !== 'csv') {
      const msg = 'Formato no soportado. Por favor, sube un archivo Excel (.xlsx, .xls) o CSV.';
      setBannerError(msg);
      onNotify(msg, 'error');
      return;
    }

    const reader = new FileReader();

    reader.onload = async (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'binary', cellDates: true });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][];

        if (rawRows.length === 0) throw new Error('El archivo está vacío.');

        let headerIndex = -1;
        for (let i = 0; i < rawRows.length; i++) {
          const row = rawRows[i];
          if (row && row.length >= 3) {
            const rowStr = row.map((cell) => String(cell ?? '').toLowerCase().trim());
            const hasFecha = rowStr.some((c) => c.includes('fecha') && !c.includes('valor'));
            const hasMov = rowStr.some(
              (c) => c.includes('movimiento') || c.includes('concepto') || c.includes('descrip')
            );
            const hasImp = rowStr.some((c) => c.includes('importe') || c.includes('cantidad'));

            if (hasFecha && hasMov && hasImp) {
              headerIndex = i;
              break;
            }
          }
        }

        if (headerIndex === -1) {
          throw new Error(
            'No se pudo encontrar la fila de cabeceras. Asegúrate de incluir "Fecha", "Movimiento" (o Concepto) e "Importe".'
          );
        }

        const headers = rawRows[headerIndex].map((h) => String(h ?? '').trim().toLowerCase());
        const colFecha = headers.findIndex((h) => h.includes('fecha') && !h.includes('valor'));
        const colFechaValor = headers.findIndex(
          (h) => h.includes('fecha valor') || (h.includes('fecha') && h.includes('valor'))
        );
        const colMov = headers.findIndex(
          (h) => h.includes('movimiento') || h.includes('concepto') || h.includes('descrip')
        );
        const colMasDatos = headers.findIndex(
          (h) => h.includes('más datos') || h.includes('mas datos') || h.includes('información')
        );
        const colImporte = headers.findIndex(
          (h) => h.includes('importe') || h.includes('cantidad') || (h.includes('valor') && !h.includes('fecha'))
        );
        const colSaldo = headers.findIndex((h) => h.includes('saldo') || h.includes('balance'));

        if (colFecha === -1 || colMov === -1 || colImporte === -1) {
          throw new Error('Faltan columnas esenciales: "Fecha", "Movimiento" o "Importe".');
        }

        const ibanArchivo = extraerIBAN(
          rawRows.slice(0, 10).map((row) => (row || []).map((cell) => String(cell ?? '')).join(' '))
        );
        let cuentaDestino = cuentaId;

        if (ibanArchivo) {
          const ibanNorm = normalizarIBAN(ibanArchivo);
          const coincide = cuentas.find((c) => c.iban === ibanNorm);
          const seleccionada = cuentas.find((c) => c.id === cuentaId);

          if (seleccionada && seleccionada.iban !== ibanNorm) {
            if (coincide) {
              throw new Error(
                `El archivo pertenece a "${coincide.alias}" (${formatearIBAN(
                  coincide.iban
                )}), no a la cuenta seleccionada ("${seleccionada.alias}").`
              );
            }
            setIbanPrefijado(formatearIBAN(ibanNorm));
            throw new Error(
              `El IBAN del archivo (${formatearIBAN(ibanNorm)}) no coincide con la cuenta seleccionada y no está registrado.`
            );
          }

          if (!coincide) {
            setIbanPrefijado(formatearIBAN(ibanNorm));
            throw new Error(
              `El archivo es de la cuenta ${formatearIBAN(ibanNorm)}, que no está registrada. Añádela primero.`
            );
          }
          cuentaDestino = coincide.id;
          setCuentaId(coincide.id);
        } else if (!cuentaDestino) {
          throw new Error(
            'No se detectó un IBAN en el archivo y no tienes ninguna cuenta seleccionada. Selecciona o añade una cuenta antes de importar.'
          );
        }

        const limite = await ultimaFechaCuenta(cuentaDestino);
        let ignoredCount = 0;
        const movements: ParsedMovement[] = [];
        const limitDate = limite ? limite.split('T')[0] : '';

        for (let i = headerIndex + 1; i < rawRows.length; i++) {
          const row = rawRows[i];
          if (!row || row.length === 0) continue;

          const rawFecha = row[colFecha];
          const rawMov = row[colMov];
          const rawImporte = row[colImporte];

          if (!rawFecha || !rawMov || rawImporte === undefined || rawImporte === '') continue;

          const formattedFecha = parseExcelDate(rawFecha);
          if (!formattedFecha || !formattedFecha.includes('-')) continue;

          if (limitDate && formattedFecha <= limitDate) {
            ignoredCount++;
            continue;
          }

          const formattedFechaValor =
            colFechaValor !== -1 ? parseExcelDate(row[colFechaValor]) || formattedFecha : formattedFecha;
          const cleanedImporte = parseExcelAmount(rawImporte);
          const cleanedSaldo = colSaldo !== -1 ? parseExcelAmount(row[colSaldo]) : 0;

          const dateParts = formattedFecha.split('-');
          const anyo = parseInt(dateParts[0], 10);
          const mes = parseInt(dateParts[1], 10);
          const mes_nombre = getMonthName(mes).charAt(0).toUpperCase() + getMonthName(mes).slice(1);

          movements.push({
            fecha: formattedFecha,
            fecha_valor: formattedFechaValor,
            anyo,
            mes,
            mes_nombre,
            movimiento: String(rawMov).trim(),
            mas_datos: colMasDatos !== -1 && row[colMasDatos] ? String(row[colMasDatos]).trim() : null,
            importe: cleanedImporte,
            saldo: cleanedSaldo,
            concepto_reducido: String(rawMov).trim(),
            categoria: 'Sin clasificar',
          });
        }

        if (movements.length === 0) {
          if (ignoredCount > 0) {
            throw new Error(
              `Todos los registros (${ignoredCount}) se omitieron por ser iguales o anteriores a la última actualización (${new Date(
                limitDate
              ).toLocaleDateString('es-ES')}).`
            );
          }
          throw new Error('No se encontraron registros de movimientos válidos.');
        }

        setFileName(name);
        setFileData(movements);
        setCuentaDelFichero(cuentaDestino);
        setCurrentPage(1);

        let successMsg = `Se cargaron ${movements.length} movimientos nuevos.`;
        if (ignoredCount > 0) {
          successMsg += ` Se omitieron ${ignoredCount} apuntes iguales o anteriores al ${new Date(
            limitDate
          ).toLocaleDateString('es-ES')}.`;
        }
        onNotify(successMsg, 'success');
      } catch (err: any) {
        console.error(err);
        const msg = err.message || 'Error al procesar el archivo.';
        setBannerError(msg);
        onNotify(msg, 'error');
      }
    };

    reader.onerror = () => onNotify('Error al leer el archivo físico.', 'error');
    reader.readAsBinaryString(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => setIsDragOver(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files.length > 0) handleFile(e.dataTransfer.files[0]);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) handleFile(e.target.files[0]);
  };

  const handleCrearCuenta = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreandoCuenta(true);
    try {
      const cuenta = await crearCuenta(aliasNueva, ibanNueva);
      setCuentas((prev) => [...prev, cuenta]);
      setCuentaId(cuenta.id);
      setCuentaHuerfanos((prev) => prev || cuenta.id);
      setAliasNueva('');
      setIbanNueva('');
      setIbanPrefijado(null);
      setBannerError(null);
      setMostrarFormCuenta(false);
      onNotify(`Cuenta "${cuenta.alias}" añadida.`, 'success');
    } catch (err: any) {
      onNotify(err.message || 'No se pudo crear la cuenta', 'error');
    } finally {
      setCreandoCuenta(false);
    }
  };

  const handleGuardarAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editandoCuenta) return;
    setGuardandoEdicion(true);
    try {
      const actualizada = await actualizarAliasCuenta(editandoCuenta.id, aliasEditado);
      setCuentas((prev) => prev.map((c) => (c.id === actualizada.id ? actualizada : c)));
      setEditandoCuenta(null);
      onNotify('Nombre de cuenta actualizado.', 'success');
    } catch (err: any) {
      onNotify(err.message || 'No se pudo actualizar la cuenta', 'error');
    } finally {
      setGuardandoEdicion(false);
    }
  };

  const abrirConfirmarEliminar = async (cuenta: Cuenta) => {
    try {
      const numMovs = await contarMovimientosCuenta(cuenta.id);
      setEliminandoCuenta({ cuenta, numMovs });
    } catch (err: any) {
      onNotify(err.message || 'Error consultando movimientos de la cuenta', 'error');
    }
  };

  const confirmarEliminarCuenta = async (borrarMovs: boolean) => {
    if (!eliminandoCuenta) return;
    setBorrandoCuenta(true);
    try {
      await eliminarCuenta(eliminandoCuenta.cuenta.id, borrarMovs);
      if (cuentaId === eliminandoCuenta.cuenta.id) setCuentaId('');
      setEliminandoCuenta(null);
      onNotify('Cuenta eliminada correctamente.', 'success');
      await recargarCuentas();
    } catch (err: any) {
      onNotify(err.message || 'No se pudo eliminar la cuenta', 'error');
    } finally {
      setBorrandoCuenta(false);
    }
  };

  const handleAsignarHuerfanos = async () => {
    if (!cuentaHuerfanos) return;
    setAsignandoHuerfanos(true);
    try {
      const n = await asignarMovimientosSinCuenta(cuentaHuerfanos);
      onNotify(`${n} apunte${n === 1 ? '' : 's'} asignado${n === 1 ? '' : 's'} correctamente.`, 'success');
      await recargarCuentas();
    } catch (err: any) {
      onNotify(err.message || 'No se pudieron asignar los apuntes', 'error');
    } finally {
      setAsignandoHuerfanos(false);
    }
  };

  const clearImport = () => {
    setFileData([]);
    setFileName('');
    setCuentaDelFichero(null);
    setSearchTerm('');
    setFilterType('all');
    setCurrentPage(1);
    setBannerError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    onNotify('Carga limpiada.', 'info');
  };

  const handleSaveToDatabase = async () => {
    if (fileData.length === 0 || !cuentaDelFichero) return;

    setIsSaving(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData?.user) {
        throw new Error('No se pudo identificar al usuario activo.');
      }

      const rowsToInsert = fileData.map((item) => ({
        fecha: item.fecha,
        fecha_valor: item.fecha_valor,
        movimiento: item.movimiento,
        mas_datos: item.mas_datos,
        importe: item.importe,
        saldo: item.saldo,
        user_id: userData.user.id,
        cuenta_id: cuentaDelFichero,
      }));

      const { error } = await supabase.from('movimientos_bancarios').insert(rowsToInsert);
      if (error) throw error;

      onNotify(`Se han importado ${fileData.length} apuntes correctamente.`, 'success');

      const cuentaGuardada = cuentaDelFichero;
      setFileData([]);
      setFileName('');
      setCuentaDelFichero(null);
      setSearchTerm('');
      setFilterType('all');
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (cuentaGuardada) {
        const limite = await ultimaFechaCuenta(cuentaGuardada);
        setLastUpdateLimit(limite);
      }
    } catch (err: any) {
      console.error('Error inserting to DB:', err);
      onNotify(err.message || err.details || 'Error al insertar en la base de datos.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const requestSort = (field: keyof ParsedMovement) => {
    let isAsc = true;
    if (sortField === field) isAsc = !sortAscending;
    setSortField(field);
    setSortAscending(isAsc);
    setCurrentPage(1);
  };

  const filteredData = fileData.filter((item) => {
    const matchesSearch =
      item.movimiento.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.mas_datos && item.mas_datos.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesFilter =
      filterType === 'all' ||
      (filterType === 'income' && item.importe >= 0) ||
      (filterType === 'expense' && item.importe < 0);
    return matchesSearch && matchesFilter;
  });

  const sortedData = [...filteredData].sort((a, b) => {
    const valA = a[sortField];
    const valB = b[sortField];
    if (valA === null) return 1;
    if (valB === null) return -1;
    if (typeof valA === 'string' && typeof valB === 'string') {
      return sortAscending ? valA.localeCompare(valB) : valB.localeCompare(valA);
    }
    return sortAscending ? (valA as number) - (valB as number) : (valB as number) - (valA as number);
  });

  const totalRecords = sortedData.length;
  const totalPages = Math.ceil(totalRecords / rowsPerPage) || 1;
  const indexOfLastRow = currentPage * rowsPerPage;
  const indexOfFirstRow = indexOfLastRow - rowsPerPage;
  const currentRows = sortedData.slice(indexOfFirstRow, indexOfLastRow);

  const summaryIncome = fileData
    .filter((item) => item.importe >= 0)
    .reduce((sum, item) => sum + item.importe, 0);
  const summaryExpense = fileData
    .filter((item) => item.importe < 0)
    .reduce((sum, item) => sum + Math.abs(item.importe), 0);

  const getMinMaxDates = () => {
    if (fileData.length === 0) return { min: '', max: '' };
    const dates = fileData.map((item) => new Date(item.fecha).getTime()).sort((a, b) => a - b);
    return {
      min: new Date(dates[0]).toLocaleDateString('es-ES'),
      max: new Date(dates[dates.length - 1]).toLocaleDateString('es-ES'),
    };
  };
  const dateRange = getMinMaxDates();

  const cuentaSeleccionadaObj = cuentas.find((c) => c.id === (cuentaDelFichero || cuentaId));

  return (
    <div className="space-y-6">
      {/* Cabecera limpia */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Importar Apuntes
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {cuentaSeleccionadaObj && lastUpdateLimit
              ? `${cuentaSeleccionadaObj.alias}: última actualización ${new Date(
                  lastUpdateLimit
                ).toLocaleDateString('es-ES', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })} — los apuntes anteriores o iguales se omitirán.`
              : 'Carga y previsualiza extractos bancarios (.xlsx, .xls o .csv) antes de guardarlos.'}
          </p>
        </div>

        {fileName && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={clearImport}
              disabled={isSaving}
              className="h-9 px-3.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 text-zinc-700 dark:text-zinc-200 text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5 text-zinc-500" />
              Limpiar
            </button>
            <button
              onClick={handleSaveToDatabase}
              disabled={isSaving}
              className="h-9 px-4 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Guardando…
                </>
              ) : (
                <>
                  <Database className="w-3.5 h-3.5" />
                  Guardar {fileData.length} apuntes
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Sección Cuentas */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl p-5 border border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Cuentas</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Selecciona la cuenta destino o deja que el extracto la identifique automáticamente por IBAN.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setIbanNueva('');
              setAliasNueva('');
              setMostrarFormCuenta((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-zinc-100 hover:bg-zinc-200/80 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-medium transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Añadir cuenta
          </button>
        </div>

        {cuentas.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Todavía no has añadido ninguna cuenta. Añade la primera para empezar a importar.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {cuentas.map((cuenta) => {
              const selected = (cuentaDelFichero || cuentaId) === cuenta.id;
              return (
                <div
                  key={cuenta.id}
                  onClick={() => {
                    if (fileData.length === 0) setCuentaId(selected ? '' : cuenta.id);
                  }}
                  className={`flex items-center gap-3 px-3.5 py-3 rounded-lg border transition-colors ${
                    fileData.length === 0 ? 'cursor-pointer' : 'cursor-default opacity-80'
                  } ${
                    selected
                      ? 'border-zinc-900 dark:border-zinc-200 bg-zinc-50 dark:bg-zinc-800/70'
                      : 'border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  {selected ? (
                    <CheckCircle2 className="w-4 h-4 text-zinc-900 dark:text-zinc-100 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-zinc-300 dark:text-zinc-600 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {cuenta.alias}
                    </p>
                    <p className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate">
                      {formatearIBAN(cuenta.iban)}
                    </p>
                  </div>
                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEditandoCuenta(cuenta);
                        setAliasEditado(cuenta.alias);
                      }}
                      className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-zinc-700"
                      title="Cambiar nombre"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => abrirConfirmarEliminar(cuenta)}
                      className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      title="Eliminar cuenta"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {huerfanosCount > 0 && cuentas.length > 0 && (
          <div className="bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-900/50 rounded-lg px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <p className="text-xs text-amber-900 dark:text-amber-200 flex-1">
              <strong>{huerfanosCount}</strong> apuntes sin cuenta asignada.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              {cuentas.length > 1 && (
                <select
                  value={cuentaHuerfanos}
                  onChange={(e) => setCuentaHuerfanos(e.target.value)}
                  className="h-8 rounded-lg border border-amber-300/80 bg-white dark:bg-zinc-900 dark:border-amber-800 px-2.5 text-xs text-zinc-800 dark:text-zinc-100"
                >
                  {cuentas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.alias}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={asignandoHuerfanos || !cuentaHuerfanos}
                onClick={handleAsignarHuerfanos}
                className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" />
                {asignandoHuerfanos
                  ? 'Asignando…'
                  : cuentas.length === 1
                  ? `Asignar a "${cuentas[0].alias}"`
                  : 'Asignar'}
              </button>
            </div>
          </div>
        )}

        {mostrarFormCuenta && (
          <form
            onSubmit={handleCrearCuenta}
            className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-3 border-t border-zinc-100 dark:border-zinc-800"
          >
            <input
              value={aliasNueva}
              onChange={(e) => setAliasNueva(e.target.value)}
              placeholder="Nombre (ej. Cuenta nómina)"
              className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 text-sm text-zinc-900 dark:text-zinc-100"
              required
            />
            <input
              value={ibanNueva}
              onChange={(e) => setIbanNueva(e.target.value)}
              placeholder="IBAN (ej. ES34 2100 ...)"
              className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 text-sm font-mono text-zinc-900 dark:text-zinc-100"
              required
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={creandoCuenta}
                className="flex-1 h-9 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 text-white text-xs font-medium rounded-lg px-4 disabled:opacity-50"
              >
                {creandoCuenta ? 'Guardando…' : 'Guardar cuenta'}
              </button>
              <button
                type="button"
                onClick={() => setMostrarFormCuenta(false)}
                className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-800 text-xs"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Banner de error persistente */}
      {bannerError && (
        <div className="bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <p className="text-xs sm:text-sm flex-1">{bannerError}</p>
          {ibanPrefijado && (
            <button
              type="button"
              onClick={() => {
                setIbanNueva(ibanPrefijado);
                setMostrarFormCuenta(true);
              }}
              className="h-8 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 text-white text-xs font-medium shrink-0"
            >
              Añadir cuenta con este IBAN
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setBannerError(null);
              setIbanPrefijado(null);
            }}
            className="text-rose-400 hover:text-rose-600 self-start sm:self-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {fileData.length === 0 ? (
        <div className="space-y-5">
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`bg-white dark:bg-zinc-900 rounded-xl p-12 border border-dashed transition-all flex flex-col items-center justify-center text-center cursor-pointer min-h-[280px] ${
              isDragOver
                ? 'border-zinc-900 dark:border-zinc-200 bg-zinc-50 dark:bg-zinc-800/40'
                : 'border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileInputChange}
              accept=".xlsx,.xls,.csv"
              className="hidden"
            />
            <div className="w-12 h-12 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center mb-4">
              <Upload className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Arrastra tu extracto bancario aquí
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mt-1.5 mb-5">
              Compatible con archivos <span className="font-mono">.xlsx</span>,{' '}
              <span className="font-mono">.xls</span> y <span className="font-mono">.csv</span>.
            </p>
            <button
              type="button"
              className="h-9 px-4 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              Examinar archivos
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
              <p className="font-semibold text-zinc-800 dark:text-zinc-200 mb-1">1. Fechas</p>
              Admite formato español <code>DD/MM/AAAA</code>, ISO <code>AAAA-MM-DD</code> y fechas nativas de Excel.
            </div>
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
              <p className="font-semibold text-zinc-800 dark:text-zinc-200 mb-1">2. Movimiento y detalles</p>
              Detecta columnas de Movimiento, Concepto o Descripción más información adicional si existe.
            </div>
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
              <p className="font-semibold text-zinc-800 dark:text-zinc-200 mb-1">3. Importe, Saldo e IBAN</p>
              Identifica el IBAN en cabecera, evita duplicados por fecha y normaliza importes automáticamente.
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
              <p className="text-xs text-zinc-500">Registros</p>
              <p className="text-xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50 mt-1">
                {fileData.length}
              </p>
              <p className="text-[11px] text-zinc-400 truncate mt-0.5" title={fileName}>
                {fileName}
              </p>
            </div>
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
              <p className="text-xs text-zinc-500">Ingresos</p>
              <p className="text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {formatCurrency(summaryIncome)}
              </p>
            </div>
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
              <p className="text-xs text-zinc-500">Gastos</p>
              <p className="text-xl font-semibold tabular-nums text-rose-600 dark:text-rose-400 mt-1">
                {formatCurrency(summaryExpense)}
              </p>
            </div>
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
              <p className="text-xs text-zinc-500">Periodo</p>
              <p className="text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100 mt-1.5">
                {dateRange.min} – {dateRange.max}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-zinc-800 flex flex-col md:flex-row gap-3 items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  Previsualización — {fileName}
                  {cuentaSeleccionadaObj ? ` · ${cuentaSeleccionadaObj.alias}` : ''}
                </h3>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 w-full md:w-auto items-center">
                <div className="relative w-full sm:w-56">
                  <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-zinc-400" />
                  <input
                    type="text"
                    placeholder="Buscar movimiento..."
                    className="w-full h-9 pl-8 pr-3 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg text-xs text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setCurrentPage(1);
                    }}
                  />
                </div>

                <div className="flex bg-zinc-100 dark:bg-zinc-800 p-0.5 rounded-lg shrink-0">
                  {(['all', 'income', 'expense'] as const).map((type) => (
                    <button
                      key={type}
                      onClick={() => {
                        setFilterType(type);
                        setCurrentPage(1);
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                        filterType === type
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                          : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300'
                      }`}
                    >
                      {type === 'all' ? 'Todos' : type === 'income' ? 'Ingresos' : 'Gastos'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-zinc-50/80 dark:bg-zinc-800/30 border-b border-zinc-200/70 dark:border-zinc-800 px-5 py-2 flex items-center gap-2 text-xs text-zinc-500">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>
                Al guardar, Supabase clasificará automáticamente cada movimiento usando tu diccionario de reglas.
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-zinc-50/70 dark:bg-zinc-900 text-zinc-400 dark:text-zinc-500 text-[11px] uppercase tracking-wider font-medium border-b border-zinc-200/70 dark:border-zinc-800">
                  <tr>
                    <th onClick={() => requestSort('fecha')} className="px-5 py-3 cursor-pointer select-none">
                      <span className="inline-flex items-center gap-1">
                        Fecha <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th onClick={() => requestSort('fecha_valor')} className="px-5 py-3 cursor-pointer select-none">
                      <span className="inline-flex items-center gap-1">
                        F. Valor <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th onClick={() => requestSort('movimiento')} className="px-5 py-3 cursor-pointer select-none">
                      <span className="inline-flex items-center gap-1">
                        Concepto <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th className="px-5 py-3">Más datos</th>
                    <th onClick={() => requestSort('importe')} className="px-5 py-3 text-right cursor-pointer select-none">
                      <span className="inline-flex items-center gap-1 justify-end">
                        Importe <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th onClick={() => requestSort('saldo')} className="px-5 py-3 text-right cursor-pointer select-none">
                      <span className="inline-flex items-center gap-1 justify-end">
                        Saldo <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {currentRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-xs text-zinc-400">
                        Ningún movimiento coincide con los filtros aplicados.
                      </td>
                    </tr>
                  ) : (
                    currentRows.map((row, idx) => (
                      <tr
                        key={idx}
                        className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/30 transition-colors text-[13px]"
                      >
                        <td className="px-5 py-3 text-zinc-500 whitespace-nowrap tabular-nums">
                          {row.fecha}
                        </td>
                        <td className="px-5 py-3 text-zinc-400 whitespace-nowrap tabular-nums">
                          {row.fecha_valor}
                        </td>
                        <td className="px-5 py-3 font-medium text-zinc-800 dark:text-zinc-200">
                          {row.movimiento}
                        </td>
                        <td
                          className="px-5 py-3 text-zinc-400 text-xs max-w-[200px] truncate"
                          title={row.mas_datos || ''}
                        >
                          {row.mas_datos || '—'}
                        </td>
                        <td
                          className={`px-5 py-3 text-right font-medium tabular-nums whitespace-nowrap ${
                            row.importe >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {row.importe >= 0 ? '+' : ''}
                          {formatCurrency(row.importe)}
                        </td>
                        <td className="px-5 py-3 text-right text-zinc-600 dark:text-zinc-300 tabular-nums whitespace-nowrap">
                          {formatCurrency(row.saldo)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {totalRecords > 0 && (
              <div className="px-5 py-3 border-t border-zinc-200/70 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
                <div className="flex items-center gap-2">
                  <span>Mostrar</span>
                  <select
                    value={rowsPerPage}
                    onChange={(e) => {
                      setRowsPerPage(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-md px-2 py-1 text-xs font-medium"
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                  </select>
                  <span>
                    de {totalRecords} ({fileData.length} totales)
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="p-1.5 border border-zinc-200 dark:border-zinc-800 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2 font-medium tabular-nums">
                    {currentPage} / {totalPages}
                  </span>
                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="p-1.5 border border-zinc-200 dark:border-zinc-800 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-40"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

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
                className="text-zinc-400 hover:text-zinc-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleGuardarAlias} className="p-6 space-y-4">
              <p className="text-xs font-mono text-zinc-500 bg-zinc-50 dark:bg-zinc-800/60 px-3 py-2 rounded-lg border border-zinc-200/70 dark:border-zinc-800">
                {formatearIBAN(editandoCuenta.iban)}
              </p>
              <input
                type="text"
                required
                autoFocus
                value={aliasEditado}
                onChange={(e) => setAliasEditado(e.target.value)}
                className="w-full h-9 px-3 border border-zinc-200 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-sm"
              />
              <div className="flex gap-2.5 justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setEditandoCuenta(null)}
                  className="h-9 px-4 border border-zinc-200 dark:border-zinc-700 rounded-lg text-xs font-medium"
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
              <div className="w-10 h-10 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                  Eliminar cuenta
                </h3>
                <p className="text-xs text-zinc-500">
                  {eliminandoCuenta.cuenta.alias} · {formatearIBAN(eliminandoCuenta.cuenta.iban)}
                </p>
              </div>
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-300 mb-5">
              Se encontraron{' '}
              <strong>
                {eliminandoCuenta.numMovs} movimiento{eliminandoCuenta.numMovs === 1 ? '' : 's'}
              </strong>{' '}
              asociado{eliminandoCuenta.numMovs === 1 ? '' : 's'} a esta cuenta.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                disabled={borrandoCuenta}
                onClick={() => confirmarEliminarCuenta(true)}
                className="w-full h-9 px-4 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold"
              >
                {borrandoCuenta
                  ? 'Eliminando…'
                  : `Eliminar cuenta y sus ${eliminandoCuenta.numMovs} movimientos`}
              </button>
              {eliminandoCuenta.numMovs > 0 && (
                <button
                  type="button"
                  disabled={borrandoCuenta}
                  onClick={() => confirmarEliminarCuenta(false)}
                  className="w-full h-9 px-4 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-lg text-xs font-medium"
                >
                  Eliminar solo la cuenta (dejar movimientos sin asignar)
                </button>
              )}
              <button
                type="button"
                disabled={borrandoCuenta}
                onClick={() => setEliminandoCuenta(null)}
                className="w-full h-9 px-4 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 rounded-lg text-xs font-medium"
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

export default ImportDashboard;
