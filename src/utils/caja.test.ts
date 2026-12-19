import { describe, expect, it } from 'vitest';
import {
  calcularCaja,
  capitalPorCobrarDe,
  errorMovimiento,
  interesCobradoDe,
  topeMovimiento,
  type DatosCaja,
} from './caja';
import type { Cuota, Factura, Gasto, MovimientoCapital, Prestamo } from '../types';

let siguiente = 0;
const cuota = (capital: number, interes: number, pagado: number, extra: Partial<Cuota> = {}) =>
  ({
    id: `q${++siguiente}`,
    capital,
    interes,
    monto: capital + interes,
    monto_pagado: pagado,
    mora_pagada: 0,
    ...extra,
  }) as Cuota;

const mov = (tipo: MovimientoCapital['tipo'], monto: number): MovimientoCapital => ({
  id: `m${++siguiente}`,
  tipo,
  monto,
  fecha: '2026-12-01',
  nota: null,
  created_at: '2026-12-01T12:00:00Z',
});

const fmt = (v: number) => `RD$${v}`;

describe('reparto de lo cobrado en una cuota', () => {
  it('lo pagado va primero al interés y lo demás al capital', () => {
    const q = cuota(1000, 300, 500);
    expect(interesCobradoDe(q)).toBe(300);
    expect(capitalPorCobrarDe(q)).toBe(800);
  });

  it('un abono menor que el interés no baja el capital', () => {
    const q = cuota(1000, 300, 200);
    expect(interesCobradoDe(q)).toBe(200);
    expect(capitalPorCobrarDe(q)).toBe(1000);
  });

  it('una cuota pagada no deja nada en la calle', () => {
    expect(capitalPorCobrarDe(cuota(1000, 300, 1300))).toBe(0);
  });
});

describe('Mi Caja', () => {
  // Préstamo de 10,000 en 4 cuotas de 2,500 + 1,000 de interés: cobró dos y
  // abonó 1,500 a la tercera (1,000 de interés + 500 de capital), con 200 de mora
  const p1 = {
    id: 'p1',
    cuotas: [
      cuota(2500, 1000, 3500, { mora_pagada: 200 }),
      cuota(2500, 1000, 3500),
      cuota(2500, 1000, 1500),
      cuota(2500, 1000, 0),
    ],
  } as Prestamo;
  // A rédito: capital de 5,000, un rédito de 500 cobrado y 1,000 abonados al capital
  const p2 = {
    id: 'p2',
    cuotas: [cuota(0, 500, 500), cuota(5000, 0, 1000, { es_capital: true })],
  } as Prestamo;

  const datos: DatosCaja = {
    prestamos: [p1, p2],
    facturas: [
      { id: 'f1', estado: 'pagada', monto_pagado: 3000 } as Factura,
      { id: 'f2', estado: 'parcial', monto_pagado: 1000 } as Factura,
      { id: 'f3', estado: 'anulada', monto_pagado: 7000 } as Factura,
    ],
    gastos: [{ id: 'g', monto: 700 } as Gasto, { id: 'h', monto: 300 } as Gasto],
    movimientosCapital: [
      mov('aporte', 20000),
      mov('reinversion', 1000),
      mov('retiro_capital', 500),
      mov('retiro_ganancia', 2000),
    ],
  };
  const caja = calcularCaja(datos);

  it('capital propio = aportes + reinversiones − retiros de capital', () => {
    expect(caja.capitalPropio).toBe(20500);
  });

  it('en la calle está el capital que todavía deben', () => {
    // p1: 2,000 de la tercera + 2,500 de la cuarta; p2: 4,000
    expect(caja.enCalle).toBe(8500);
    expect(caja.disponible).toBe(12000);
  });

  it('la ganancia suma intereses, mora y facturas y resta los gastos', () => {
    expect(caja.ganancia).toEqual({ intereses: 3500, mora: 200, facturas: 4000, gastos: 1000, neta: 6700 });
    // Lo ya retirado y lo reinvertido sale de la ganancia disponible
    expect(caja.gananciasDisponibles).toBe(3700);
    expect(caja.roi).toBe(32.7);
  });

  it('sin capital anotado no hay ROI, pero sí lo que está en la calle', () => {
    const vacia = calcularCaja({ ...datos, movimientosCapital: [] });
    expect(vacia.tieneCapital).toBe(false);
    expect(vacia.roi).toBeNull();
    expect(vacia.enCalle).toBe(8500);
  });

  it('no deja retirar más capital que el que no está prestado', () => {
    expect(topeMovimiento('retiro_capital', caja)).toBe(12000);
    expect(errorMovimiento('retiro_capital', 12000, caja, fmt)).toBeNull();
    expect(errorMovimiento('retiro_capital', 12000.01, caja, fmt)).toBe(
      'Sólo puedes retirar RD$12000: el resto de tu capital está prestado.'
    );
  });

  it('no deja retirar ni reinvertir más ganancia de la que hay', () => {
    expect(errorMovimiento('retiro_ganancia', 3700, caja, fmt)).toBeNull();
    expect(errorMovimiento('reinversion', 4000, caja, fmt)).toBe('Sólo tienes RD$3700 de ganancias para reinvertir.');
    const sinGanancia = calcularCaja({ ...datos, gastos: [{ id: 'x', monto: 99999 } as Gasto] });
    expect(errorMovimiento('retiro_ganancia', 1, sinGanancia, fmt)).toBe(
      'No tienes ganancias disponibles para retirar.'
    );
  });

  it('el aporte no tiene tope, pero pide el monto', () => {
    expect(errorMovimiento('aporte', 1_000_000, caja, fmt)).toBeNull();
    expect(errorMovimiento('aporte', null, caja, fmt)).toBe('Escribe el monto.');
  });
});
