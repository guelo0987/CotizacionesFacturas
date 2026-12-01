import { describe, expect, it } from 'vitest';
import { calcularIndicadores } from './indicadores';
import type { Cliente, Cuota, Prestamo } from '../types';

const HOY = '2026-12-01';

const cuota = (numero: number, vence: string, monto: number, pagado: number, estado: Cuota['estado'], extra = {}) =>
  ({ id: `q${numero}${vence}`, numero, fecha_vencimiento: vence, monto, monto_pagado: pagado, estado, ...extra }) as Cuota;

const prestamo = (id: string, extra: Partial<Prestamo>, cuotas: Cuota[]) =>
  ({ id, monto_prestado: 10000, interes_total: 4000, tasa_interes: 10, estado: 'activo', cuotas, ...extra }) as Prestamo;

const datos = {
  clientes: [
    { id: 'a', activo: true },
    { id: 'b', activo: true },
    { id: 'c', activo: false },
  ] as Cliente[],
  prestamos: [
    // Al día: pagó la cuota que venció
    prestamo('p1', {}, [
      cuota(1, '2026-11-01', 3500, 3500, 'pagada'),
      cuota(2, '2026-12-01', 3500, 0, 'pendiente'), // vence hoy: ya cuenta como vencida
      cuota(3, '2027-01-01', 3500, 0, 'pendiente'),
    ]),
    // Atrasado: abonó una parte
    prestamo('p2', { estado: 'atrasado', tasa_interes: 20, interes_total: 2000, monto_prestado: 5000 }, [
      cuota(1, '2026-11-15', 3500, 1000, 'atrasada'),
    ]),
    // Saldado
    prestamo('p3', { estado: 'saldado', interes_total: 1000 }, [cuota(1, '2026-10-01', 11000, 11000, 'pagada')]),
    // A rédito: la cuota de capital no cuenta
    prestamo('p4', { tasa_interes: 0, interes_total: 0, monto_prestado: 0 }, [
      cuota(9999, '9999-12-31', 5000, 0, 'pendiente', { es_capital: true }),
    ]),
  ],
};

describe('calcularIndicadores', () => {
  const ind = calcularIndicadores(datos, HOY);

  it('tasa de recuperación: lo cobrado de lo que ya venció', () => {
    // Vencido: 3,500 + 3,500 + 3,500 + 11,000 = 21,500; cobrado 3,500 + 0 + 1,000 + 11,000 = 15,500
    expect(ind.recuperacion).toEqual({ tasa: 72.1, cobrado: 15500, vencido: 21500 });
  });

  it('margen de ganancia sobre el capital prestado', () => {
    expect(ind.margen).toEqual({ tasa: 28, interes: 7000, capital: 25000 });
  });

  it('interés promedio de los préstamos', () => {
    expect(ind.interesPromedio).toEqual({ tasa: 10, prestamos: 4 });
  });

  it('cuenta clientes, préstamos y cuotas, sin la cuota de capital', () => {
    expect(ind.clientes).toEqual({ total: 3, activos: 2, inactivos: 1 });
    expect(ind.prestamos).toEqual({ total: 4, activos: 3, completados: 1, vencidos: 1 });
    expect(ind.cuotas).toEqual({ total: 5, pagadas: 2, pendientes: 2, vencidas: 1 });
  });

  it('sin datos no inventa porcentajes', () => {
    const vacio = calcularIndicadores({ clientes: [], prestamos: [] }, HOY);
    expect(vacio.recuperacion.tasa).toBeNull();
    expect(vacio.margen.tasa).toBeNull();
    expect(vacio.interesPromedio).toEqual({ tasa: null, prestamos: 0 });
  });
});
