import { supabase } from './supabase';
import { esIBANValido, normalizarIBAN } from './iban';
import { fetchTodosPaginado } from './movimientos';

export interface Cuenta {
  id: string;
  user_id: string;
  iban: string;
  alias: string;
  fecha_creacion: string;
}

export interface CuentaColor {
  hex: string;
  cardClass: string;
}

export const PALETA_CUENTAS: CuentaColor[] = [
  { hex: '#2563eb', cardClass: 'bg-blue-600' },
  { hex: '#0d9488', cardClass: 'bg-teal-600' },
  { hex: '#6366f1', cardClass: 'bg-indigo-500' },
  { hex: '#d97706', cardClass: 'bg-amber-600' },
  { hex: '#7c3aed', cardClass: 'bg-violet-600' },
  { hex: '#e11d48', cardClass: 'bg-rose-600' },
  { hex: '#475569', cardClass: 'bg-slate-600' },
];

export function colorParaCuenta(index: number): CuentaColor {
  return PALETA_CUENTAS[index % PALETA_CUENTAS.length];
}

export interface SaldoCuenta {
  id: string;
  alias: string;
  iban: string;
  saldo: number;
  ultimaFecha: string | null;
  numMovimientos: number;
  color: CuentaColor;
}

export interface PuntoEvolucionMulti {
  fecha: string;
  Total: number;
  [cuentaId: string]: number | string;
}

export interface PuntoPatrimonioAnual {
  anyo: number;
  Total: number;
  [cuentaId: string]: number;
}

export interface ResumenCuentas {
  cuentas: SaldoCuenta[];
  sinAsignar: { saldo: number; ultimaFecha: string | null; numMovimientos: number };
  /** Suma de saldos de las cuentas registradas (igual que EstadoCuentasViewModel en Mac). */
  patrimonio: number;
  /** Serie diaria Total (compatibilidad rápida). */
  evolucion: { fecha: string; saldo: number }[];
  /** Serie diaria combinada (Total + cada cuenta por su id) para gráfico multi-línea. */
  evolucionMulti: PuntoEvolucionMulti[];
  /** Último valor conocido de cada año, Total + por cuenta, para gráfico de barras. */
  patrimonioAnual: PuntoPatrimonioAnual[];
}

interface MovimientoSaldo {
  id: string;
  fecha: string;
  saldo: number;
  cuenta_id: string | null;
}

export function mensajeEsquemaCuentas(error: { message?: string } | null): string | null {
  const msg = error?.message ?? '';
  if (/cuentas|cuenta_id/i.test(msg)) {
    return 'Falta la tabla de cuentas en Supabase. Ejecuta sql/setup_cuentas.sql en el editor SQL y vuelve a intentarlo.';
  }
  return null;
}

export async function listarCuentas(): Promise<Cuenta[]> {
  const { data, error } = await supabase
    .from('cuentas')
    .select('id, user_id, iban, alias, fecha_creacion')
    .order('fecha_creacion', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Cuenta[];
}

export async function crearCuenta(alias: string, ibanRaw: string): Promise<Cuenta> {
  const aliasLimpio = alias.trim();
  const iban = normalizarIBAN(ibanRaw);
  if (!aliasLimpio) throw new Error('Escribe un alias para la cuenta.');
  if (!esIBANValido(iban)) throw new Error('El IBAN no es válido.');

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error('No hay una sesión activa.');

  const { data, error } = await supabase
    .from('cuentas')
    .insert({ user_id: userData.user.id, iban, alias: aliasLimpio })
    .select('id, user_id, iban, alias, fecha_creacion')
    .single();

  if (error) {
    if (/duplicate|unique/i.test(error.message)) {
      throw new Error('Ya existe una cuenta con ese IBAN.');
    }
    throw new Error(mensajeEsquemaCuentas(error) ?? error.message);
  }
  return data as Cuenta;
}

export async function actualizarAliasCuenta(id: string, alias: string): Promise<Cuenta> {
  const aliasLimpio = alias.trim();
  if (!aliasLimpio) throw new Error('Escribe un nombre para la cuenta.');

  const { data, error } = await supabase
    .from('cuentas')
    .update({ alias: aliasLimpio })
    .eq('id', id)
    .select('id, user_id, iban, alias, fecha_creacion')
    .single();

  if (error) throw new Error(mensajeEsquemaCuentas(error) ?? error.message);
  return data as Cuenta;
}

export async function contarMovimientosCuenta(cuentaId: string): Promise<number> {
  const { count, error } = await supabase
    .from('movimientos_bancarios')
    .select('id', { count: 'exact', head: true })
    .eq('cuenta_id', cuentaId);
  if (error) throw error;
  return count ?? 0;
}

export async function contarMovimientosSinCuenta(): Promise<number> {
  const { count, error } = await supabase
    .from('movimientos_bancarios')
    .select('id', { count: 'exact', head: true })
    .is('cuenta_id', null);
  if (error) throw error;
  return count ?? 0;
}

export async function eliminarCuenta(id: string, borrarMovimientos = false): Promise<void> {
  if (borrarMovimientos) {
    const { error: movErr } = await supabase
      .from('movimientos_bancarios')
      .delete()
      .eq('cuenta_id', id);
    if (movErr) throw new Error(mensajeEsquemaCuentas(movErr) ?? movErr.message);
  }

  const { error } = await supabase.from('cuentas').delete().eq('id', id);
  if (error) throw new Error(mensajeEsquemaCuentas(error) ?? error.message);
}

export async function asignarMovimientosSinCuenta(cuentaId: string): Promise<number> {
  const { data, error } = await supabase
    .from('movimientos_bancarios')
    .update({ cuenta_id: cuentaId })
    .is('cuenta_id', null)
    .select('id');
  if (error) throw new Error(mensajeEsquemaCuentas(error) ?? error.message);
  return data?.length ?? 0;
}

export async function ultimaFechaCuenta(cuentaId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('movimientos_bancarios')
    .select('fecha')
    .eq('cuenta_id', cuentaId)
    .order('fecha', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data?.fecha) return null;
  return String(data.fecha).slice(0, 10);
}

async function fetchMovimientosSaldo(): Promise<MovimientoSaldo[]> {
  return fetchTodosPaginado<MovimientoSaldo>((from, to) =>
    supabase
      .from('movimientos_bancarios')
      .select('id, fecha, saldo, cuenta_id')
      .order('fecha', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to)
  );
}

function diaISO(fecha: string): string {
  return fecha.slice(0, 10);
}

function sumarDias(iso: string, dias: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + dias);
  return dt.toISOString().slice(0, 10);
}

function haceMeses(iso: string, meses: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCMonth(dt.getUTCMonth() - meses);
  return dt.toISOString().slice(0, 10);
}

function hoyISO(): string {
  const n = new Date();
  const m = String(n.getMonth() + 1).padStart(2, '0');
  const d = String(n.getDate()).padStart(2, '0');
  return `${n.getFullYear()}-${m}-${d}`;
}

/** Saldo día a día: el saldo bancario del día, o el último conocido si no hubo movimiento. */
export function serieConArrastre(
  movimientos: { fecha: string; saldo: number }[],
  desde: string,
  hasta: string
): { fecha: string; saldo: number }[] {
  const porDia = new Map<string, number>();
  let saldoPrevio: number | null = null;

  for (const mov of movimientos) {
    const f = diaISO(mov.fecha);
    const val = Number(mov.saldo);
    if (f < desde) {
      saldoPrevio = val;
    } else {
      porDia.set(f, val);
    }
  }

  const resultado: { fecha: string; saldo: number }[] = [];
  let actual = saldoPrevio ?? 0;
  let haComenzado = saldoPrevio !== null;
  let dia = desde;
  while (dia <= hasta) {
    if (porDia.has(dia)) {
      actual = porDia.get(dia)!;
      haComenzado = true;
    }
    resultado.push({ fecha: dia, saldo: haComenzado ? actual : 0 });
    dia = sumarDias(dia, 1);
  }
  return resultado;
}

function saldoDe(movimientos: MovimientoSaldo[]): { saldo: number; ultimaFecha: string | null } {
  if (movimientos.length === 0) return { saldo: 0, ultimaFecha: null };
  const ultimo = movimientos[movimientos.length - 1];
  return { saldo: Number(ultimo.saldo), ultimaFecha: diaISO(ultimo.fecha) };
}

export function resumirMovimientos(cuentas: Cuenta[], movimientos: MovimientoSaldo[]): ResumenCuentas {
  const porCuenta = new Map<string, MovimientoSaldo[]>();
  const huerfanos: MovimientoSaldo[] = [];
  for (const mov of movimientos) {
    if (!mov.cuenta_id) {
      huerfanos.push(mov);
      continue;
    }
    const lista = porCuenta.get(mov.cuenta_id) ?? [];
    lista.push(mov);
    porCuenta.set(mov.cuenta_id, lista);
  }

  const saldos: SaldoCuenta[] = cuentas.map((cuenta, idx) => {
    const movs = porCuenta.get(cuenta.id) ?? [];
    const { saldo, ultimaFecha } = saldoDe(movs);
    return {
      id: cuenta.id,
      alias: cuenta.alias,
      iban: cuenta.iban,
      saldo,
      ultimaFecha,
      numMovimientos: movs.length,
      color: colorParaCuenta(idx),
    };
  });

  const sin = saldoDe(huerfanos);
  const sinAsignar = { ...sin, numMovimientos: huerfanos.length };

  // Si hay cuentas registradas, el patrimonio consolidado suma esas cuentas (como en Mac).
  // Si todavía no se ha creado ninguna cuenta, mostramos el saldo sin asignar para no ver 0.
  const patrimonio =
    saldos.length > 0
      ? saldos.reduce((sum, c) => sum + c.saldo, 0)
      : sin.saldo;

  const hasta = hoyISO();
  const desde = haceMeses(hasta, 24);

  const seriesPorCuenta = saldos.map((c) => ({
    cuenta: c,
    puntos: serieConArrastre(porCuenta.get(c.id) ?? [], desde, hasta),
  }));

  let evolucionMulti: PuntoEvolucionMulti[] = [];
  if (seriesPorCuenta.length > 0) {
    const ref = seriesPorCuenta[0].puntos;
    evolucionMulti = ref.map((punto, i) => {
      const entry: PuntoEvolucionMulti = { fecha: punto.fecha, Total: 0 };
      let total = 0;
      for (const s of seriesPorCuenta) {
        const val = s.puntos[i]?.saldo ?? 0;
        entry[s.cuenta.id] = val;
        total += val;
      }
      entry.Total = total;
      return entry;
    });
  } else if (huerfanos.length > 0) {
    const serieH = serieConArrastre(huerfanos, desde, hasta);
    evolucionMulti = serieH.map((p) => ({ fecha: p.fecha, Total: p.saldo }));
  }

  const evolucion = evolucionMulti.map((p) => ({ fecha: p.fecha, saldo: p.Total }));

  // Patrimonio por año: último valor conocido de cada año, Total y por cuenta
  const porAnyoMap = new Map<number, PuntoEvolucionMulti>();
  for (const punto of evolucionMulti) {
    const anyo = Number(punto.fecha.slice(0, 4));
    porAnyoMap.set(anyo, punto);
  }

  const patrimonioAnual: PuntoPatrimonioAnual[] = Array.from(porAnyoMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([anyo, ultimoPunto]) => {
      const fila: PuntoPatrimonioAnual = { anyo, Total: ultimoPunto.Total };
      for (const c of saldos) {
        fila[c.id] = Number(ultimoPunto[c.id] ?? 0);
      }
      return fila;
    });

  return {
    cuentas: saldos,
    sinAsignar,
    patrimonio,
    evolucion,
    evolucionMulti,
    patrimonioAnual,
  };
}

export async function cargarResumenCuentas(): Promise<ResumenCuentas> {
  const [cuentas, movimientos] = await Promise.all([listarCuentas(), fetchMovimientosSaldo()]);
  return resumirMovimientos(cuentas, movimientos);
}
