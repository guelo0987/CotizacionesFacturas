import { describe, expect, it } from 'vitest';
import { tarjetaRecibo, tarjetaRecordatorio, tarjetaRecordatorioCliente, tarjetaSaldo } from './tarjetas';
import { clientesPorCobrar } from './cobros';
import type { BusinessSettings, Cliente, Cuota, Pago, Prestamo } from '../types';

const settings = { business_name: "D'YEI JDL Préstamos Personales" } as BusinessSettings;
const cliente = { id: 'c', nombre: 'Jdl', telefono: '8095551234' } as Cliente;

const cuota = (n: number, vence: string, pagado: number, estado: Cuota['estado'], extra: Partial<Cuota> = {}) =>
  ({
    id: `q${n}`, prestamo_id: 'pppppppp-1', numero: n, fecha_vencimiento: vence, monto: 4190, monto_pagado: pagado,
    interes: 1190, capital: 3000, saldo_capital: 0, mora_acumulada: 0, mora_pagada: 0, estado, ...extra,
  }) as Cuota;

const pago = (id: string, cuotaId: string, monto: number, fecha: string, extra: Partial<Pago> = {}) =>
  ({
    id, prestamo_id: 'pppppppp-1', factura_id: null, cuota_id: cuotaId, monto, monto_mora: 0, credito_usado: 0,
    excedente: 0, metodo: 'efectivo', referencia: null, saldo_de_prestamo: false, fecha, created_at: fecha, ...extra,
  }) as Pago;

const pagos = [pago('aaaaaaaa-1', 'q1', 4190, '2026-10-13T15:00:00Z'), pago('bbbbbbbb-2', 'q2', 4190, '2026-11-13T15:00:00Z')];
const prestamo = {
  id: 'pppppppp-1', cliente_id: 'c', modalidad_interes: 'por_periodo', num_cuotas: 3, monto_prestado: 9000,
  total_a_pagar: 12570, tasa_interes: 10, estado: 'activo',
  cuotas: [cuota(1, '2026-10-07', 4190, 'pagada'), cuota(2, '2026-11-07', 4190, 'pagada'), cuota(3, '2026-12-07', 0, 'pendiente')],
  pagos,
} as unknown as Prestamo;

describe('tarjeta de recibo', () => {
  const t = tarjetaRecibo(prestamo, prestamo.cuotas![1], pagos[1], cliente, settings);

  it('lleva los datos del recibo de la foto', () => {
    expect(t.titulo).toBe('Recibo de pago');
    expect(t.numero).toBe('REC-BBBBBBBB');
    expect(t.filas).toEqual([
      { etiqueta: 'Cliente', valor: 'Jdl' },
      { etiqueta: 'Fecha de pago', valor: '13/11/2026' },
      { etiqueta: 'Método de pago', valor: 'Efectivo' },
      { etiqueta: 'Detalle', valor: 'Cuota Nº 2 (pago completo)' },
    ]);
    expect(t.destacado).toEqual({ etiqueta: 'Total cobrado', monto: 4190, tono: 'verde' });
    expect(t.progreso).toEqual({ etiqueta: 'Cuotas pagadas', valor: '2/3' });
    expect(t.saldo).toEqual({ etiqueta: 'Saldo pendiente del préstamo', monto: 4190, saldado: false });
    expect(t.telefono).toBe('8095551234');
    expect(t.archivo).toBe('recibo_REC-BBBBBBBB.png');
  });

  it('un recibo reimpreso dice lo de su momento, no lo de hoy', () => {
    const primero = tarjetaRecibo(prestamo, prestamo.cuotas![0], pagos[0], cliente, settings);
    expect(primero.progreso?.valor).toBe('1/3');
    expect(primero.saldo?.monto).toBe(8380);
  });

  it('un abono parcial y la mora se dicen claro', () => {
    const parcial = pago('cccccccc-3', 'q3', 1500, '2026-12-01T15:00:00Z', { monto_mora: 200, referencia: 'TR-55' });
    const t3 = tarjetaRecibo(prestamo, prestamo.cuotas![2], parcial, cliente, settings);
    expect(t3.filas[3].valor).toBe('Cuota Nº 3 (abono parcial)');
    expect(t3.nota).toBe('Incluye mora de RD$200.00. Referencia: TR-55.');
  });
});

describe('tarjeta de saldo', () => {
  it('dice que el préstamo quedó saldado', () => {
    const t = tarjetaSaldo(prestamo, [pago('d', 'q3', 4190, '2026-12-01T15:00:00Z', { saldo_de_prestamo: true })], cliente, settings);
    expect(t.destacado.monto).toBe(4190);
    expect(t.saldo).toEqual({ etiqueta: 'Saldo pendiente del préstamo', monto: 0, saldado: true });
  });
});

describe('tarjeta de recordatorio', () => {
  it('una cuota: cuánto paga, cuándo vence y cómo va el préstamo', () => {
    const t = tarjetaRecordatorio(prestamo, prestamo.cuotas![2], cliente, settings, '2026-12-04');
    expect(t.titulo).toBe('Recordatorio de pago');
    expect(t.filas).toContainEqual({ etiqueta: 'Detalle', valor: 'Cuota Nº 3' });
    expect(t.filas).toContainEqual({ etiqueta: 'Estado', valor: 'Vence en 3 días' });
    expect(t.destacado).toEqual({ etiqueta: 'Monto a pagar', monto: 4190, tono: 'ambar' });
    expect(t.progreso?.valor).toBe('2/3');
    expect(t.saldo?.monto).toBe(4190);
  });

  it('atrasada: en rojo y con la mora sumada', () => {
    const atrasada = { ...prestamo.cuotas![2], estado: 'atrasada', mora_acumulada: 300 } as Cuota;
    const t = tarjetaRecordatorio(prestamo, atrasada, cliente, settings, '2026-12-17');
    expect(t.destacado).toEqual({ etiqueta: 'Monto a pagar', monto: 4490, tono: 'rojo' });
    expect(t.filas).toContainEqual({ etiqueta: 'Estado', valor: '10 días de atraso' });
    expect(t.nota).toMatch(/^Incluye mora de RD\$300\.00\./);
  });

  it('desde la campanita, con varias cuotas, suma todo', () => {
    const conDos = {
      ...prestamo,
      cuotas: [cuota(1, '2026-11-07', 0, 'atrasada'), cuota(2, '2026-12-07', 0, 'pendiente')],
    } as Prestamo;
    const [c] = clientesPorCobrar({ prestamos: [conDos], clientes: [cliente] }, '2026-12-04');
    const t = tarjetaRecordatorioCliente(c, settings, '2026-12-04');
    expect(t.destacado).toEqual({ etiqueta: 'Monto a pagar', monto: 8380, tono: 'rojo' });
    expect(t.filas).toContainEqual({ etiqueta: 'Detalle', valor: '2 cuotas (#1, #2)' });
  });
});
