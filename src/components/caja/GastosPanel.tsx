import React, { useMemo, useRef, useState } from 'react';
import type { AppState, CategoriaGasto, Gasto, MetodoCobro } from '../../types';
import {
  CATEGORIAS_GASTO,
  etiquetaPeriodo,
  gastosEnRango,
  rangoPeriodo,
  resumirGastos,
  tituloGasto,
  type PeriodoGasto,
} from '../../utils/gastos';
import { formatCurrency, formatDate, hoyLocal } from '../../utils/sanitizer';
import { limpiarTexto } from '../../utils/validacion';
import { METODOS_PAGO } from '../../utils/documentosPrestamo';
import { useAccionAsync } from '../../hooks/useAccionAsync';
import { useFeedback } from '../feedback/contexto';
import { CampoMoneda } from '../campos/CampoMoneda';
import { CLASE_CAMPO, CLASE_ETIQUETA, Modal } from './Modal';
import {
  AlertCircle,
  Calendar,
  CalendarDays,
  CalendarRange,
  Fuel,
  Home,
  Package,
  Pencil,
  Plus,
  Receipt,
  Smartphone,
  Users,
  Utensils,
  Zap,
  type LucideIcon,
} from 'lucide-react';

type DatosGasto = Pick<Gasto, 'categoria' | 'descripcion' | 'monto' | 'fecha' | 'metodo'>;

interface GastosPanelProps {
  state: AppState;
  onGuardarGasto: (gasto: DatosGasto, id?: string) => Promise<void>;
  onBorrarGasto: (gasto: Gasto) => Promise<void>;
}

const ICONOS: Record<CategoriaGasto, LucideIcon> = {
  transporte: Fuel,
  materiales: Package,
  comida: Utensils,
  telefono: Smartphone,
  sueldos: Users,
  alquiler: Home,
  servicios: Zap,
  otro: Receipt,
};

const PERIODOS: { id: PeriodoGasto; etiqueta: string; icono: LucideIcon }[] = [
  { id: 'hoy', etiqueta: 'Hoy', icono: Calendar },
  { id: 'semana', etiqueta: '7 días', icono: CalendarDays },
  { id: 'mes', etiqueta: 'Este mes', icono: CalendarRange },
  { id: 'personalizado', etiqueta: 'Personalizado', icono: Pencil },
];

const METODOS: MetodoCobro[] = ['efectivo', 'transferencia', 'tarjeta', 'otro'];

/** En el renglón no cabe «Transferencia bancaria». */
const METODO_CORTO: Record<MetodoCobro, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  tarjeta: 'Tarjeta',
  otro: 'Otro',
};

/**
 * Toque y toque largo en el mismo renglón: tocar edita y mantener
 * presionado borra. En computadora el clic derecho también borra.
 */
function usePresionLarga(alTocar: () => void, alMantener: () => void) {
  const temporizador = useRef<number | null>(null);
  const inicio = useRef<{ x: number; y: number } | null>(null);
  const mantenido = useRef(false);

  const cancelar = () => {
    if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    temporizador.current = null;
  };

  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      mantenido.current = false;
      inicio.current = { x: e.clientX, y: e.clientY };
      cancelar();
      temporizador.current = window.setTimeout(() => {
        mantenido.current = true;
        alMantener();
      }, 550);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!inicio.current) return;
      if (Math.abs(e.clientX - inicio.current.x) > 10 || Math.abs(e.clientY - inicio.current.y) > 10) cancelar();
    },
    onPointerUp: cancelar,
    onPointerLeave: cancelar,
    onPointerCancel: cancelar,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      if (!mantenido.current) {
        cancelar();
        mantenido.current = true;
        alMantener();
      }
    },
    onClick: () => {
      if (mantenido.current) {
        mantenido.current = false;
        return;
      }
      alTocar();
    },
  };
}

const FilaGasto: React.FC<{ gasto: Gasto; onEditar: () => void; onBorrar: () => void }> = ({
  gasto,
  onEditar,
  onBorrar,
}) => {
  const presion = usePresionLarga(onEditar, onBorrar);
  const Icono = ICONOS[gasto.categoria] ?? Receipt;
  const conDescripcion = Boolean(gasto.descripcion?.trim());
  return (
    <li>
      <button
        {...presion}
        className="w-full flex items-center gap-3 py-3 px-1 text-left hover:bg-slate-50 rounded-xl select-none [-webkit-touch-callout:none]"
      >
        <span className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center shrink-0">
          <Icono className="w-[18px] h-[18px] text-red-500" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block font-bold text-slate-800 text-sm truncate">{tituloGasto(gasto)}</span>
          <span className="block text-xs text-slate-500 truncate">
            {conDescripcion ? `${CATEGORIAS_GASTO[gasto.categoria]} · ` : ''}
            {formatDate(gasto.fecha)}
            {gasto.metodo !== 'efectivo' ? ` · ${METODO_CORTO[gasto.metodo] ?? gasto.metodo}` : ''}
          </span>
        </span>
        <span className="font-black text-red-600 tabular-nums text-sm whitespace-nowrap">
          −{formatCurrency(gasto.monto)}
        </span>
      </button>
    </li>
  );
};

export const GastosPanel: React.FC<GastosPanelProps> = ({ state, onGuardarGasto, onBorrarGasto }) => {
  const { confirmar } = useFeedback();
  const { ejecutar } = useAccionAsync();
  const hoy = hoyLocal();
  const [periodo, setPeriodo] = useState<PeriodoGasto>('mes');
  const [desde, setDesde] = useState(`${hoy.slice(0, 7)}-01`);
  const [hasta, setHasta] = useState(hoy);
  const [editando, setEditando] = useState<Gasto | 'nuevo' | null>(null);

  const rango = useMemo(() => rangoPeriodo(periodo, hoy, { desde, hasta }), [periodo, hoy, desde, hasta]);
  const resumen = useMemo(() => resumirGastos(state.gastos, rango), [state.gastos, rango]);
  const lista = useMemo(() => gastosEnRango(state.gastos, rango), [state.gastos, rango]);

  const borrar = async (gasto: Gasto) => {
    const ok = await confirmar({
      titulo: '¿Eliminar este gasto?',
      mensaje: `${tituloGasto(gasto)} de ${formatCurrency(gasto.monto)} del ${formatDate(gasto.fecha)}.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (!ok) return false;
    return ejecutar(() => onBorrarGasto(gasto));
  };

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
        <h2 className="text-lg font-extrabold text-slate-900 font-heading">Período</h2>
        <div className="flex flex-wrap gap-2">
          {PERIODOS.map(({ id, etiqueta, icono: Icono }) => {
            const activo = periodo === id;
            return (
              <button
                key={id}
                onClick={() => setPeriodo(id)}
                aria-pressed={activo}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-bold border transition-colors ${
                  activo
                    ? 'bg-sky-500 border-sky-500 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icono className="w-4 h-4" />
                {etiqueta}
              </button>
            );
          })}
        </div>
        {periodo === 'personalizado' ? (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="gastos-desde" className="block text-xs font-semibold text-slate-500 mb-1">
                Desde
              </label>
              <input
                id="gastos-desde"
                type="date"
                value={desde}
                max={hoy}
                onChange={(e) => e.target.value && setDesde(e.target.value)}
                className={CLASE_CAMPO}
              />
            </div>
            <div>
              <label htmlFor="gastos-hasta" className="block text-xs font-semibold text-slate-500 mb-1">
                Hasta
              </label>
              <input
                id="gastos-hasta"
                type="date"
                value={hasta}
                max={hoy}
                onChange={(e) => e.target.value && setHasta(e.target.value)}
                className={CLASE_CAMPO}
              />
            </div>
          </div>
        ) : null}
      </section>

      <section className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-4">
        <h2 className="text-lg font-extrabold text-slate-900 font-heading">Resumen de Gastos</h2>
        <div className="grid grid-cols-2 gap-3">
          <div className="text-center min-w-0">
            <p className="text-[17px] sm:text-2xl font-black text-red-600 tabular-nums whitespace-nowrap">
              {formatCurrency(resumen.periodo)}
            </p>
            <p className="text-sm text-slate-500 font-medium mt-1">{etiquetaPeriodo(periodo, rango)}</p>
          </div>
          <div className="text-center min-w-0">
            <p className="text-[17px] sm:text-2xl font-black text-slate-900 tabular-nums whitespace-nowrap">
              {formatCurrency(resumen.total)}
            </p>
            <p className="text-sm text-slate-500 font-medium mt-1">Total registrado</p>
          </div>
        </div>

        {resumen.porCategoria.length > 0 ? (
          <div className="space-y-2.5 pt-3 border-t border-slate-100">
            {resumen.porCategoria.map((c) => (
              <div key={c.categoria}>
                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-slate-700 font-semibold truncate">{CATEGORIAS_GASTO[c.categoria]}</span>
                  <span className="text-slate-900 font-bold tabular-nums whitespace-nowrap">
                    {formatCurrency(c.total)} <span className="text-slate-400 font-medium">· {c.porcentaje}%</span>
                  </span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full mt-1 overflow-hidden">
                  <div className="h-full bg-red-400 rounded-full" style={{ width: `${Math.max(c.porcentaje, 2)}%` }} />
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <button
        onClick={() => setEditando('nuevo')}
        className="w-full flex items-center justify-center gap-2 bg-red-500 hover:bg-red-600 text-white font-bold text-base rounded-2xl py-4 shadow-sm transition-colors"
      >
        <Plus className="w-5 h-5" strokeWidth={3} />
        Nuevo gasto
      </button>

      <section className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-2">
        <h2 className="text-lg font-extrabold text-slate-900 font-heading">Historial de gastos</h2>
        {lista.length === 0 ? (
          <p className="text-center text-slate-400 font-medium py-3">
            {state.gastos.length === 0 ? 'Sin gastos registrados' : 'Sin gastos en este período'}
          </p>
        ) : (
          <>
            <ul className="divide-y divide-slate-100">
              {lista.map((g) => (
                <FilaGasto key={g.id} gasto={g} onEditar={() => setEditando(g)} onBorrar={() => void borrar(g)} />
              ))}
            </ul>
            <p className="text-center text-xs text-slate-400 pt-1">
              Toca un gasto para editarlo, mantén presionado para eliminarlo
            </p>
          </>
        )}
      </section>

      {editando ? (
        <GastoModal
          gasto={editando === 'nuevo' ? null : editando}
          onGuardar={onGuardarGasto}
          onBorrar={async (g) => {
            if (await borrar(g)) setEditando(null);
          }}
          onClose={() => setEditando(null)}
        />
      ) : null}
    </div>
  );
};

const GastoModal: React.FC<{
  gasto: Gasto | null;
  onGuardar: GastosPanelProps['onGuardarGasto'];
  onBorrar: (gasto: Gasto) => Promise<void>;
  onClose: () => void;
}> = ({ gasto, onGuardar, onBorrar, onClose }) => {
  const hoy = hoyLocal();
  const { ejecutando, ejecutar } = useAccionAsync();
  const [monto, setMonto] = useState<number | null>(gasto?.monto ?? null);
  const [categoria, setCategoria] = useState<CategoriaGasto>(gasto?.categoria ?? 'transporte');
  const [descripcion, setDescripcion] = useState(gasto?.descripcion ?? '');
  const [fecha, setFecha] = useState(gasto?.fecha ?? hoy);
  const [metodo, setMetodo] = useState<MetodoCobro>(gasto?.metodo ?? 'efectivo');
  const [error, setError] = useState('');

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!monto || monto <= 0) return setError('Escribe el monto del gasto.');
    if (!fecha || fecha > hoy) return setError('La fecha no puede ser después de hoy.');
    const ok = await ejecutar(() =>
      onGuardar({ categoria, descripcion: limpiarTexto(descripcion, 200), monto, fecha, metodo }, gasto?.id)
    );
    if (ok) onClose();
  };

  return (
    <Modal titulo={gasto ? 'Editar gasto' : 'Nuevo gasto'} onClose={onClose}>
      <form onSubmit={guardar} className="space-y-3" noValidate>
        {error ? (
          <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-xl flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}

        <div>
          <label htmlFor="gasto-monto" className={CLASE_ETIQUETA}>
            Monto *
          </label>
          <CampoMoneda
            id="gasto-monto"
            value={monto}
            autoFocus={!gasto}
            onChange={(v) => {
              setMonto(v);
              setError('');
            }}
          />
        </div>

        <div>
          <label htmlFor="gasto-categoria" className={CLASE_ETIQUETA}>
            Categoría
          </label>
          <select
            id="gasto-categoria"
            value={categoria}
            onChange={(e) => setCategoria(e.target.value as CategoriaGasto)}
            className={CLASE_CAMPO}
          >
            {(Object.keys(CATEGORIAS_GASTO) as CategoriaGasto[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORIAS_GASTO[c]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="gasto-descripcion" className={CLASE_ETIQUETA}>
            Descripción <span className="font-normal text-slate-500">(opcional)</span>
          </label>
          <input
            id="gasto-descripcion"
            type="text"
            maxLength={200}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Ej. gasolina de la moto"
            className={CLASE_CAMPO}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="gasto-fecha" className={CLASE_ETIQUETA}>
              Fecha
            </label>
            <input
              id="gasto-fecha"
              type="date"
              value={fecha}
              max={hoy}
              onChange={(e) => setFecha(e.target.value)}
              className={CLASE_CAMPO}
            />
          </div>
          <div>
            <label htmlFor="gasto-metodo" className={CLASE_ETIQUETA}>
              Pagado con
            </label>
            <select
              id="gasto-metodo"
              value={metodo}
              onChange={(e) => setMetodo(e.target.value as MetodoCobro)}
              className={CLASE_CAMPO}
            >
              {METODOS.map((m) => (
                <option key={m} value={m}>
                  {METODOS_PAGO[m] ?? m}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
          {gasto ? (
            <button
              type="button"
              onClick={() => void onBorrar(gasto)}
              className="px-2 py-2 text-sm font-semibold text-red-600 hover:text-red-700 mr-auto"
            >
              Eliminar
            </button>
          ) : (
            <span className="mr-auto" />
          )}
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
            className="px-4 py-2 rounded-xl text-sm font-bold bg-red-500 hover:bg-red-600 text-white disabled:opacity-50 transition-colors"
          >
            {ejecutando ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
