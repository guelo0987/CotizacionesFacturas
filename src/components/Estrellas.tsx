import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { normalizarCalificacion, textoCalificacion } from '../utils/calificacion';

const Estrella: React.FC<{ relleno: number; tam: number }> = ({ relleno, tam }) => (
  <span className="relative inline-block shrink-0" style={{ width: tam, height: tam }} aria-hidden="true">
    <Star className="absolute inset-0 text-slate-200" fill="currentColor" strokeWidth={0} style={{ width: tam, height: tam }} />
    {relleno > 0 ? (
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${Math.min(1, relleno) * 100}%` }}>
        <Star className="text-amber-400" fill="currentColor" strokeWidth={0} style={{ width: tam, height: tam }} />
      </span>
    ) : null}
  </span>
);

/** Las cinco estrellas, llenas hasta la calificación (4.3 llena la quinta un 30%). */
export const EstrellasValor: React.FC<{ valor: number; tam?: number; className?: string }> = ({
  valor,
  tam = 14,
  className = '',
}) => (
  <span
    className={`inline-flex items-center gap-0.5 ${className}`}
    role="img"
    aria-label={`${textoCalificacion(valor)} de 5 estrellas`}
  >
    {[1, 2, 3, 4, 5].map((i) => (
      <Estrella key={i} relleno={valor - (i - 1)} tam={tam} />
    ))}
  </span>
);

/** Una estrella y el número: lo justo para una lista. */
export const CalificacionCorta: React.FC<{ valor: number | null | undefined }> = ({ valor }) => {
  const v = normalizarCalificacion(valor);
  if (v === null) return null;
  return (
    <span
      className="inline-flex items-center gap-0.5 text-xs font-bold text-amber-600 tabular-nums"
      title={`${textoCalificacion(v)} de 5 estrellas`}
    >
      <Star className="w-3.5 h-3.5 text-amber-400" fill="currentColor" strokeWidth={0} aria-hidden="true" />
      {textoCalificacion(v)}
    </span>
  );
};

interface SelectorEstrellasProps {
  valor: number | null | undefined;
  /** Se llama al tocar una estrella o al terminar de escribir el número. */
  onChange: (valor: number | null) => void;
  tam?: number;
  disabled?: boolean;
  id?: string;
}

/**
 * Para calificar: tocar la mitad izquierda de una estrella pone media
 * (3.5) y la derecha, la entera (4). Para un decimal exacto (4.3) se
 * escribe en el campo de al lado.
 */
export const SelectorEstrellas: React.FC<SelectorEstrellasProps> = ({ valor, onChange, tam = 30, disabled, id }) => {
  const actual = normalizarCalificacion(valor);
  const [texto, setTexto] = useState(actual === null ? '' : textoCalificacion(actual));
  const [previo, setPrevio] = useState(actual);
  if (actual !== previo) {
    setPrevio(actual);
    setTexto(actual === null ? '' : textoCalificacion(actual));
  }

  const elegir = (nuevo: number | null) => {
    setTexto(nuevo === null ? '' : textoCalificacion(nuevo));
    if (nuevo !== actual) onChange(nuevo);
  };

  const confirmarTexto = () => {
    const nuevo = normalizarCalificacion(texto.trim());
    if (texto.trim() === '') return elegir(null);
    elegir(nuevo);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center gap-1" role="group" aria-label="Calificación con estrellas">
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            disabled={disabled}
            onClick={(e) => {
              const caja = e.currentTarget.getBoundingClientRect();
              const mitad = e.clientX > 0 && e.clientX - caja.left < caja.width / 2;
              elegir(Math.max(1, mitad ? i - 0.5 : i));
            }}
            className="p-0.5 rounded-md hover:scale-110 transition-transform disabled:opacity-50 disabled:hover:scale-100"
            aria-label={`${i} ${i === 1 ? 'estrella' : 'estrellas'}`}
          >
            <Estrella relleno={(actual ?? 0) - (i - 1)} tam={tam} />
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={texto}
          disabled={disabled}
          placeholder="—"
          onChange={(e) => setTexto(e.target.value.replace(/[^\d.,]/g, '').slice(0, 3))}
          onBlur={confirmarTexto}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              confirmarTexto();
            }
          }}
          aria-label="Calificación de 1 a 5"
          className="w-14 bg-white border border-slate-200 rounded-lg px-2 py-1 text-sm font-bold text-center text-slate-800 tabular-nums focus:outline-none focus:border-amber-400"
        />
        <span className="text-xs text-slate-500">de 5</span>
        {actual !== null ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => elegir(null)}
            className="text-xs font-semibold text-slate-500 hover:text-red-600 ml-1"
          >
            Quitar
          </button>
        ) : null}
      </div>
    </div>
  );
};
