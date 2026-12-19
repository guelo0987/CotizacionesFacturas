import React, { useState } from 'react';
import type { AppState, Gasto, MovimientoCapital } from '../../types';
import { MiCajaPanel } from './MiCajaPanel';
import { GastosPanel } from './GastosPanel';

interface CajaViewProps {
  state: AppState;
  onCrearMovimiento: (movimiento: Pick<MovimientoCapital, 'tipo' | 'monto' | 'fecha' | 'nota'>) => Promise<void>;
  onBorrarMovimiento: (movimiento: MovimientoCapital) => Promise<void>;
  onGuardarGasto: (gasto: Pick<Gasto, 'categoria' | 'descripcion' | 'monto' | 'fecha' | 'metodo'>, id?: string) => Promise<void>;
  onBorrarGasto: (gasto: Gasto) => Promise<void>;
}

type Seccion = 'caja' | 'gastos';

/** Pestaña «Caja»: el capital del dueño y los gastos del negocio. */
export const CajaView: React.FC<CajaViewProps> = ({ state, ...acciones }) => {
  const [seccion, setSeccion] = useState<Seccion>('caja');

  return (
    <div className="space-y-4 pb-20">
      <div className="grid grid-cols-2 bg-slate-100 border border-slate-200 rounded-2xl p-1" role="tablist">
        {(
          [
            ['caja', 'Mi Caja'],
            ['gastos', 'Gastos'],
          ] as const
        ).map(([id, etiqueta]) => (
          <button
            key={id}
            role="tab"
            aria-selected={seccion === id}
            onClick={() => setSeccion(id)}
            className={`py-2 rounded-xl text-sm font-bold transition-colors ${
              seccion === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {etiqueta}
          </button>
        ))}
      </div>

      {seccion === 'caja' ? (
        <MiCajaPanel
          state={state}
          onCrearMovimiento={acciones.onCrearMovimiento}
          onBorrarMovimiento={acciones.onBorrarMovimiento}
        />
      ) : (
        <GastosPanel state={state} onGuardarGasto={acciones.onGuardarGasto} onBorrarGasto={acciones.onBorrarGasto} />
      )}
    </div>
  );
};
