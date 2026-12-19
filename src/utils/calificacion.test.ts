import { describe, expect, it } from 'vitest';
import { normalizarCalificacion, textoCalificacion } from './calificacion';

describe('calificación de clientes', () => {
  it('acepta de 1 a 5 con un decimal, con punto o con coma', () => {
    expect(normalizarCalificacion(4.3)).toBe(4.3);
    expect(normalizarCalificacion('4,5')).toBe(4.5);
    expect(normalizarCalificacion('3.27')).toBe(3.3);
  });

  it('lo que se sale del rango se lleva al borde', () => {
    expect(normalizarCalificacion(0.4)).toBe(1);
    expect(normalizarCalificacion(7)).toBe(5);
  });

  it('vacío o ilegible es «sin calificar»', () => {
    expect(normalizarCalificacion('')).toBeNull();
    expect(normalizarCalificacion(null)).toBeNull();
    expect(normalizarCalificacion('abc')).toBeNull();
  });

  it('se muestra sin decimales de más', () => {
    expect(textoCalificacion(4)).toBe('4');
    expect(textoCalificacion(4.5)).toBe('4.5');
  });
});
