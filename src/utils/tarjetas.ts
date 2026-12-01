import type { BusinessSettings, Cliente, Cuota, Pago, Prestamo } from '../types';
import { moraPendiente } from './calculos';
import { aCuotaDePago, aplicadoDePago } from './creditos';
import { fechaLarga } from './cuadre';
import {
  METODOS_PAGO,
  capitalPendiente,
  esRedito,
  estadoTrasPago,
  etiquetaCuota,
  referenciaAbono,
  referenciaPrestamo,
  totalAbonado,
} from './documentosPrestamo';
import { textoVencimiento, type ClientePorCobrar } from './cobros';
import { diaLocal, formatCurrency, formatDate, hoyLocal } from './sanitizer';
import { redondearDinero } from './validacion';

/**
 * Tarjetas para WhatsApp: el recibo de un pago o el recordatorio de una
 * cuota como imagen, en vez de un mensaje largo de texto. Aquí sólo se
 * reúnen los datos; `TarjetaPago` los dibuja.
 */

export interface FilaTarjeta {
  etiqueta: string;
  valor: string;
}

export type TonoTarjeta = 'verde' | 'ambar' | 'rojo';

export interface DatosTarjeta {
  negocio: string;
  titulo: string;
  numero: string;
  filas: FilaTarjeta[];
  destacado: { etiqueta: string; monto: number; tono: TonoTarjeta };
  /** «Cuotas pagadas 2/3». */
  progreso?: FilaTarjeta;
  saldo?: { etiqueta: string; monto: number; saldado: boolean };
  nota?: string;
  pie: string;
  /** Nombre del archivo PNG. */
  archivo: string;
  /** Texto corto que acompaña la imagen en WhatsApp. */
  texto: string;
  telefono?: string;
}

const negocioDe = (settings?: BusinessSettings) => settings?.business_name?.trim() || 'Nuestro negocio';
const pieDe = (negocio: string, dia: string) => `Generado por ${negocio} · ${fechaLarga(dia)}`;
const nombreArchivo = (base: string) => `${base.replace(/[^\p{L}\p{N}_-]/gu, '_')}.png`;

const instante = (pago: Pago) => {
  const t = Date.parse(pago.fecha);
  return Number.isFinite(t) ? t : 0;
};

/** «2/3»: cuotas pagadas por completo hasta ese pago (sin la de capital). */
function cuotasPagadas(prestamo: Prestamo, hasta?: Pago): string | null {
  if (esRedito(prestamo)) return null;
  const cuotas = (prestamo.cuotas ?? []).filter((c) => !c.es_capital);
  let pagadas: number;
  if (hasta && prestamo.pagos) {
    const limite = instante(hasta);
    const pagos = prestamo.pagos.some((p) => p.id === hasta.id) ? prestamo.pagos : [...prestamo.pagos, hasta];
    const hastaAhi = pagos.filter((p) => instante(p) <= limite);
    pagadas = cuotas.filter((c) => {
      const abonado = hastaAhi.filter((p) => p.cuota_id === c.id).reduce((s, p) => s + aCuotaDePago(p), 0);
      return redondearDinero(abonado) >= c.monto;
    }).length;
  } else {
    pagadas = cuotas.filter((c) => c.estado === 'pagada').length;
  }
  return `${pagadas}/${prestamo.num_cuotas}`;
}

/** «Cuota Nº 2 (pago completo)», «Rédito #3 (abono parcial)», «Abono a capital»… */
function detallePago(prestamo: Prestamo, cuota: Cuota, pago: Pago, restaCuota: number): string {
  if (cuota.es_capital) return 'Abono a capital';
  const etiqueta = etiquetaCuota(cuota, prestamo).replace('Cuota #', 'Cuota Nº ');
  if (pago.solo_redito) {
    return pago.abono_capital ? `${etiqueta} (rédito + capital)` : `${etiqueta} (solo rédito)`;
  }
  return `${etiqueta} (${restaCuota <= 0 ? 'pago completo' : 'abono parcial'})`;
}

/** Recibo de un pago a una cuota. */
export function tarjetaRecibo(
  prestamo: Prestamo,
  cuota: Cuota,
  pago: Pago,
  cliente: Cliente | undefined,
  settings?: BusinessSettings
): DatosTarjeta {
  const negocio = negocioDe(settings);
  const tras = estadoTrasPago(prestamo, cuota, pago);
  const total = aplicadoDePago(pago);
  const mora = Number(pago.monto_mora) || 0;
  const redito = tras.capitalPendiente !== null;
  const saldo = redito ? (tras.capitalPendiente ?? 0) : tras.saldoPrestamo;
  const progreso = cuotasPagadas(prestamo, pago);
  const notas = [
    mora > 0 ? `Incluye mora de ${formatCurrency(mora)}.` : '',
    pago.solo_redito ? 'Las cuotas que faltan se corrieron un periodo.' : '',
    pago.referencia ? `Referencia: ${pago.referencia}.` : '',
  ].filter(Boolean);

  return {
    negocio,
    titulo: 'Recibo de pago',
    numero: referenciaAbono(pago),
    filas: [
      { etiqueta: 'Cliente', valor: cliente?.nombre || 'Cliente' },
      { etiqueta: 'Fecha de pago', valor: formatDate(pago.fecha) },
      { etiqueta: 'Método de pago', valor: METODOS_PAGO[pago.metodo] ?? pago.metodo },
      { etiqueta: 'Detalle', valor: detallePago(prestamo, cuota, pago, tras.restaCuota) },
    ],
    destacado: { etiqueta: 'Total cobrado', monto: total, tono: 'verde' },
    progreso: progreso ? { etiqueta: 'Cuotas pagadas', valor: progreso } : undefined,
    saldo: {
      etiqueta: redito ? 'Capital que debe' : 'Saldo pendiente del préstamo',
      monto: saldo,
      saldado: saldo <= 0,
    },
    nota: notas.join(' ') || undefined,
    pie: pieDe(negocio, diaLocal(pago.fecha)),
    archivo: nombreArchivo(`recibo_${referenciaAbono(pago)}`),
    texto: `Recibo de pago — ${negocio}`,
    telefono: cliente?.telefono,
  };
}

/** Recibo del saldo completo del préstamo (varios pagos de una operación). */
export function tarjetaSaldo(
  prestamo: Prestamo,
  pagos: Pago[],
  cliente: Cliente | undefined,
  settings?: BusinessSettings
): DatosTarjeta {
  const negocio = negocioDe(settings);
  const total = redondearDinero(pagos.reduce((s, p) => s + aplicadoDePago(p), 0));
  const mora = redondearDinero(pagos.reduce((s, p) => s + (Number(p.monto_mora) || 0), 0));
  const primero = pagos[0];
  const dia = primero ? diaLocal(primero.fecha) : hoyLocal();

  return {
    negocio,
    titulo: 'Recibo de pago',
    numero: `SAL-${prestamo.id.slice(0, 8).toUpperCase()}`,
    filas: [
      { etiqueta: 'Cliente', valor: cliente?.nombre || 'Cliente' },
      { etiqueta: 'Fecha de pago', valor: formatDate(primero?.fecha ?? dia) },
      { etiqueta: 'Método de pago', valor: primero ? METODOS_PAGO[primero.metodo] ?? primero.metodo : '—' },
      { etiqueta: 'Detalle', valor: `Saldo del préstamo ${referenciaPrestamo(prestamo)}` },
    ],
    destacado: { etiqueta: 'Total cobrado', monto: total, tono: 'verde' },
    saldo: { etiqueta: 'Saldo pendiente del préstamo', monto: 0, saldado: true },
    nota: mora > 0 ? `Incluye mora de ${formatCurrency(mora)}.` : undefined,
    pie: pieDe(negocio, dia),
    archivo: nombreArchivo(`saldo_${referenciaPrestamo(prestamo)}`),
    texto: `Préstamo saldado — ${negocio}`,
    telefono: cliente?.telefono,
  };
}

const tonoDias = (dias: number): TonoTarjeta => (dias < 0 ? 'rojo' : 'ambar');

/** Saldo de hoy del préstamo, o el capital que debe si es a rédito. */
function saldoDeHoy(prestamo: Prestamo) {
  return esRedito(prestamo)
    ? { etiqueta: 'Capital que debe', monto: capitalPendiente(prestamo) }
    : {
        etiqueta: 'Saldo pendiente del préstamo',
        monto: redondearDinero(Math.max(0, prestamo.total_a_pagar - totalAbonado(prestamo))),
      };
}

/** Recordatorio de una cuota (desde la ficha del préstamo). */
export function tarjetaRecordatorio(
  prestamo: Prestamo,
  cuota: Cuota,
  cliente: Cliente | undefined,
  settings?: BusinessSettings,
  hoy: string = hoyLocal()
): DatosTarjeta {
  const negocio = negocioDe(settings);
  const restante = redondearDinero(Math.max(0, cuota.monto - (cuota.monto_pagado || 0)));
  const mora = moraPendiente(cuota);
  const vence = cuota.fecha_vencimiento.split('T')[0];
  const [a, m, d] = vence.split('-').map(Number);
  const [ha, hm, hd] = hoy.split('-').map(Number);
  const dias = Math.round((Date.UTC(a, m - 1, d) - Date.UTC(ha, hm - 1, hd)) / 86_400_000);
  const progreso = cuotasPagadas(prestamo);
  const saldo = saldoDeHoy(prestamo);

  return {
    negocio,
    titulo: 'Recordatorio de pago',
    numero: referenciaPrestamo(prestamo),
    filas: [
      { etiqueta: 'Cliente', valor: cliente?.nombre || 'Cliente' },
      { etiqueta: 'Detalle', valor: etiquetaCuota(cuota, prestamo).replace('Cuota #', 'Cuota Nº ') },
      { etiqueta: 'Vence', valor: formatDate(vence) },
      { etiqueta: 'Estado', valor: textoVencimiento(dias) },
      ...(cuota.monto_pagado > 0 ? [{ etiqueta: 'Ya abonado', valor: formatCurrency(cuota.monto_pagado) }] : []),
    ],
    destacado: { etiqueta: 'Monto a pagar', monto: redondearDinero(restante + mora), tono: tonoDias(dias) },
    progreso: progreso ? { etiqueta: 'Cuotas pagadas', valor: progreso } : undefined,
    saldo: { ...saldo, saldado: saldo.monto <= 0 },
    nota:
      (mora > 0 ? `Incluye mora de ${formatCurrency(mora)}. ` : '') +
      (dias < 0 ? 'Por favor póngase al día lo antes posible.' : 'Por favor tenga su pago listo en la fecha.'),
    pie: pieDe(negocio, hoy),
    archivo: nombreArchivo(`recordatorio_${referenciaPrestamo(prestamo)}_${cuota.numero}`),
    texto: `Recordatorio de pago — ${negocio}`,
    telefono: cliente?.telefono,
  };
}

/** Recordatorio de todo lo que un cliente tiene por pagar (desde la campanita). */
export function tarjetaRecordatorioCliente(
  cliente: ClientePorCobrar,
  settings?: BusinessSettings,
  hoy: string = hoyLocal()
): DatosTarjeta {
  if (cliente.cuotas.length === 1) {
    const { prestamo, cuota } = cliente.cuotas[0];
    return tarjetaRecordatorio(prestamo, cuota, cliente.cliente ?? undefined, settings, hoy);
  }

  const negocio = negocioDe(settings);
  const primera = cliente.primera;
  const prestamos = [...new Set(cliente.cuotas.map((c) => referenciaPrestamo(c.prestamo)))];
  const mora = redondearDinero(cliente.cuotas.reduce((s, c) => s + c.mora, 0));
  const nombre = cliente.cliente?.nombre || 'Cliente';

  return {
    negocio,
    titulo: 'Recordatorio de pago',
    numero: prestamos.join(' · '),
    filas: [
      { etiqueta: 'Cliente', valor: nombre },
      {
        etiqueta: 'Detalle',
        valor: `${cliente.cuotas.length} cuotas (${cliente.cuotas
          .map((c) => etiquetaCuota(c.cuota, c.prestamo).replace(/^(Cuota|Rédito) /, ''))
          .join(', ')})`,
      },
      { etiqueta: 'La más antigua', valor: formatDate(primera.cuota.fecha_vencimiento) },
      { etiqueta: 'Estado', valor: textoVencimiento(primera.dias) },
    ],
    destacado: { etiqueta: 'Monto a pagar', monto: cliente.total, tono: tonoDias(primera.dias) },
    nota:
      (mora > 0 ? `Incluye mora de ${formatCurrency(mora)}. ` : '') +
      (cliente.diasAtraso > 0 ? 'Por favor póngase al día lo antes posible.' : 'Por favor tenga su pago listo en la fecha.'),
    pie: pieDe(negocio, hoy),
    archivo: nombreArchivo(`recordatorio_${nombre}`),
    texto: `Recordatorio de pago — ${negocio}`,
    telefono: cliente.cliente?.telefono,
  };
}
