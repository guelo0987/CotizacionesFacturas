import React, { useMemo, useState } from 'react';
import type { AppState, MovimientoCapital, TipoMovimientoCapital } from '../../types';
import {
  MOVIMIENTOS_CAPITAL,
  calcularCaja,
  errorMovimiento,
  ordenarMovimientos,
  topeMovimiento,
  type ResumenCaja,
} from '../../utils/caja';
import { formatCurrency, formatDate, hoyLocal } from '../../utils/sanitizer';
import { limpiarTexto } from '../../utils/validacion';
import { useAccionAsync } from '../../hooks/useAccionAsync';
import { useFeedback } from '../feedback/contexto';
import { CampoMoneda } from '../campos/CampoMoneda';
import { CLASE_CAMPO, CLASE_ETIQUETA, Modal } from './Modal';
import { AlertCircle, ArrowDownLeft, ArrowUpRight, ChevronDown, PiggyBank } from 'lucide-react';

interface MiCajaPanelProps {
  state: AppState;
  onCrearMovimiento: (movimiento: Pick<MovimientoCapital, 'tipo' | 'monto' | 'fecha' | 'nota'>) => Promise<void>;
  onBorrarMovimiento: (movimiento: MovimientoCapital) => Promise<void>;
}

const BOTONES: { tipo: TipoMovimientoCapital; clase: string }[] = [
  { tipo: 'aporte', clase: 'bg-emerald-500 hover:bg-emerald-600' },
  { tipo: 'reinversion', clase: 'bg-teal-600 hover:bg-teal-700' },
  { tipo: 'retiro_ganancia', clase: 'bg-orange-500 hover:bg-orange-600' },
  { tipo: 'retiro_capital', clase: 'bg-red-500 hover:bg-red-600' },
];

const COLOR_MONTO: Record<TipoMovimientoCapital, string> = {
  aporte: 'text-emerald-600',
  reinversion: 'text-teal-700',
  retiro_ganancia: 'text-orange-600',
  retiro_capital: 'text-red-600',
};

/** Una cifra del resumen; sin dato, una rayita del color de la cifra, como en la foto. */
const Cifra: React.FC<{ etiqueta: string; valor: string | null; color: string; raya: string }> = ({
  etiqueta,
  valor,
  color,
  raya,
}) => (
  <div className="flex flex-col items-center text-center gap-1 min-w-0">
    <span className="h-7 sm:h-9 flex items-center">
      {valor === null ? (
        <span className={`block w-7 h-1 rounded-full ${raya}`} aria-label="Sin dato" />
      ) : (
        <span className={`text-[17px] sm:text-2xl font-black tabular-nums whitespace-nowrap ${color}`}>{valor}</span>
      )}
    </span>
    <span className="text-sm font-semibold text-slate-500">{etiqueta}</span>
  </div>
);

const FilaDetalle: React.FC<{ etiqueta: string; valor: number; signo?: '+' | '−'; fuerte?: boolean }> = ({
  etiqueta,
  valor,
  signo,
  fuerte,
}) => (
  <div className={`flex justify-between gap-3 ${fuerte ? 'font-bold text-slate-900 border-t border-slate-200 pt-1.5' : 'text-slate-600'}`}>
    <span>{etiqueta}</span>
    <span className="tabular-nums whitespace-nowrap">
      {signo ? `${signo} ` : ''}
      {formatCurrency(valor)}
    </span>
  </div>
);

export const MiCajaPanel: React.FC<MiCajaPanelProps> = ({ state, onCrearMovimiento, onBorrarMovimiento }) => {
  const { confirmar } = useFeedback();
  const { ejecutar } = useAccionAsync();
  const caja = useMemo(
    () =>
      calcularCaja({
        prestamos: state.prestamos,
        facturas: state.facturas,
        gastos: state.gastos,
        movimientosCapital: state.movimientosCapital,
      }),
    [state.prestamos, state.facturas, state.gastos, state.movimientosCapital]
  );
  const movimientos = useMemo(() => ordenarMovimientos(state.movimientosCapital), [state.movimientosCapital]);
  const [abierto, setAbierto] = useState<TipoMovimientoCapital | null>(null);

  const borrar = async (m: MovimientoCapital) => {
    const info = MOVIMIENTOS_CAPITAL[m.tipo];
    const ok = await confirmar({
      titulo: '¿Borrar este movimiento?',
      mensaje: `${info.titulo} de ${formatCurrency(m.monto)} del ${formatDate(m.fecha)}.`,
      detalle: 'Los números de Mi Caja se vuelven a calcular sin él.',
      textoConfirmar: 'Borrar',
      peligroso: true,
    });
    if (ok) await ejecutar(() => onBorrarMovimiento(m));
  };

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-5">
        <h2 className="text-xl font-extrabold text-slate-900 font-heading">Mi Capital</h2>

        <div className="grid grid-cols-2 gap-x-3 gap-y-5">
          <Cifra
            etiqueta="Capital Propio"
            valor={caja.tieneCapital ? formatCurrency(caja.capitalPropio) : null}
            color="text-slate-900"
            raya="bg-slate-800"
          />
          <Cifra
            etiqueta="En Calle"
            valor={caja.enCalle > 0 || caja.tieneCapital ? formatCurrency(caja.enCalle) : null}
            color="text-orange-500"
            raya="bg-orange-400"
          />
          <Cifra
            etiqueta="Disponible"
            valor={caja.tieneCapital ? formatCurrency(caja.disponible) : null}
            color={caja.disponible < 0 ? 'text-red-600' : 'text-emerald-600'}
            raya="bg-emerald-500"
          />
          <Cifra
            etiqueta="ROI Real"
            valor={caja.roi === null ? null : `${caja.roi.toLocaleString('es-DO', { maximumFractionDigits: 1 })}%`}
            color="text-sky-600"
            raya="bg-sky-500"
          />
        </div>

        {!caja.tieneCapital ? (
          <div className="flex items-center gap-3 bg-sky-50 border border-sky-100 rounded-2xl p-4">
            <PiggyBank className="w-7 h-7 text-amber-500 shrink-0" />
            <p className="text-sm font-semibold text-sky-800">
              Registra tu capital inicial para ver métricas de ROI y capital disponible.
            </p>
          </div>
        ) : (
          <>
            {caja.disponible < 0 ? (
              <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl p-3">
                Tienes más dinero prestado que el capital anotado. Si ya tenías préstamos antes, súmalos con «Aportar
                capital».
              </p>
            ) : null}
            <details className="group bg-slate-50 border border-slate-200 rounded-2xl text-sm">
              <summary className="flex items-center justify-between gap-2 p-3.5 cursor-pointer list-none">
                <span className="text-slate-600">
                  Ganancias disponibles{' '}
                  <strong className={caja.gananciasDisponibles < 0 ? 'text-red-600' : 'text-teal-700'}>
                    {formatCurrency(caja.gananciasDisponibles)}
                  </strong>
                </span>
                <ChevronDown className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180" />
              </summary>
              <div className="px-3.5 pb-3.5 space-y-1 text-[13px]">
                <FilaDetalle etiqueta="Intereses cobrados" valor={caja.ganancia.intereses} />
                <FilaDetalle etiqueta="Mora cobrada" valor={caja.ganancia.mora} signo="+" />
                <FilaDetalle etiqueta="Facturas cobradas" valor={caja.ganancia.facturas} signo="+" />
                <FilaDetalle etiqueta="Gastos" valor={caja.ganancia.gastos} signo="−" />
                <FilaDetalle etiqueta="Ganancia neta" valor={caja.ganancia.neta} fuerte />
                <FilaDetalle etiqueta="Retirado" valor={caja.retirosGanancia} signo="−" />
                <FilaDetalle etiqueta="Reinvertido" valor={caja.reinversiones} signo="−" />
                <FilaDetalle etiqueta="Disponible" valor={caja.gananciasDisponibles} fuerte />
              </div>
            </details>
          </>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3">
        {BOTONES.map(({ tipo, clase }) => (
          <button
            key={tipo}
            onClick={() => setAbierto(tipo)}
            className={`${clase} text-white font-bold text-[15px] sm:text-base leading-tight rounded-2xl px-3 py-4 shadow-sm transition-colors`}
          >
            {MOVIMIENTOS_CAPITAL[tipo].boton}
          </button>
        ))}
      </div>

      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-3">
        <h2 className="text-lg font-extrabold text-slate-900 font-heading">Historial de movimientos</h2>
        {movimientos.length === 0 ? (
          <p className="text-center text-slate-400 font-medium py-3">Sin movimientos registrados</p>
        ) : (
          <>
            <ul className="divide-y divide-slate-100">
              {movimientos.map((m) => {
                const info = MOVIMIENTOS_CAPITAL[m.tipo];
                const entra = info.signo > 0;
                return (
                  <li key={m.id}>
                    <button
                      onClick={() => void borrar(m)}
                      className="w-full flex items-center gap-3 py-3 text-left hover:bg-slate-50 rounded-xl px-1"
                    >
                      <span
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          entra ? 'bg-emerald-50' : 'bg-red-50'
                        }`}
                      >
                        {entra ? (
                          <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4 text-red-500" />
                        )}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-bold text-slate-800 text-sm">{info.titulo}</span>
                        <span className="block text-xs text-slate-500 truncate">
                          {formatDate(m.fecha)}
                          {m.nota ? ` · ${m.nota}` : ''}
                        </span>
                      </span>
                      <span className={`font-black tabular-nums text-sm whitespace-nowrap ${COLOR_MONTO[m.tipo]}`}>
                        {entra ? '+' : '−'}
                        {formatCurrency(m.monto)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="text-center text-xs text-slate-400">Toca un movimiento para borrarlo</p>
          </>
        )}
      </section>

      {abierto ? (
        <MovimientoModal
          tipo={abierto}
          caja={caja}
          onGuardar={onCrearMovimiento}
          onClose={() => setAbierto(null)}
        />
      ) : null}
    </div>
  );
};

const MovimientoModal: React.FC<{
  tipo: TipoMovimientoCapital;
  caja: ResumenCaja;
  onGuardar: MiCajaPanelProps['onCrearMovimiento'];
  onClose: () => void;
}> = ({ tipo, caja, onGuardar, onClose }) => {
  const info = MOVIMIENTOS_CAPITAL[tipo];
  const hoy = hoyLocal();
  const { ejecutando, ejecutar } = useAccionAsync();
  const [monto, setMonto] = useState<number | null>(null);
  const [fecha, setFecha] = useState(hoy);
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const tope = topeMovimiento(tipo, caja);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    const fallo = errorMovimiento(tipo, monto, caja, formatCurrency);
    if (fallo) return setError(fallo);
    if (!fecha || fecha > hoy) return setError('La fecha no puede ser después de hoy.');

    const ok = await ejecutar(() =>
      onGuardar({ tipo, monto: monto as number, fecha, nota: limpiarTexto(nota, 300) || null })
    );
    if (ok) onClose();
  };

  const boton = BOTONES.find((b) => b.tipo === tipo)!.clase;

  return (
    <Modal titulo={info.boton} onClose={onClose}>
      <form onSubmit={guardar} className="space-y-3" noValidate>
        <p className="text-sm text-slate-600">{info.ayuda}</p>

        {tope !== null ? (
          <div className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm">
            <span className="text-slate-600">
              {tipo === 'retiro_capital' ? 'Disponible para retirar' : 'Ganancias disponibles'}
            </span>
            <button
              type="button"
              onClick={() => tope > 0 && setMonto(tope)}
              className="font-bold text-slate-900 tabular-nums"
              title="Usar este monto"
            >
              {formatCurrency(tope)}
            </button>
          </div>
        ) : !caja.tieneCapital && caja.enCalle > 0 ? (
          <p className="text-xs text-sky-800 bg-sky-50 border border-sky-100 rounded-xl p-3">
            Si es tu capital inicial, anota todo lo que tienes en el negocio, también lo que ya está prestado (
            {formatCurrency(caja.enCalle)} en la calle).
          </p>
        ) : null}

        {error ? (
          <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-xl flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}

        <div>
          <label htmlFor="mov-monto" className={CLASE_ETIQUETA}>
            Monto *
          </label>
          <CampoMoneda
            id="mov-monto"
            value={monto}
            autoFocus
            onChange={(v) => {
              setMonto(v);
              setError('');
            }}
          />
        </div>

        <div>
          <label htmlFor="mov-fecha" className={CLASE_ETIQUETA}>
            Fecha
          </label>
          <input
            id="mov-fecha"
            type="date"
            value={fecha}
            max={hoy}
            onChange={(e) => setFecha(e.target.value)}
            className={CLASE_CAMPO}
          />
        </div>

        <div>
          <label htmlFor="mov-nota" className={CLASE_ETIQUETA}>
            Nota <span className="font-normal text-slate-500">(opcional)</span>
          </label>
          <input
            id="mov-nota"
            type="text"
            maxLength={300}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder={tipo === 'aporte' ? 'Ej. capital inicial' : ''}
            className={CLASE_CAMPO}
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-semibold bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={ejecutando}
            className={`${boton} px-4 py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50 transition-colors`}
          >
            {ejecutando ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
