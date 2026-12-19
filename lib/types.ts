/**
 * Tipos usados em todo o projeto.
 */

export interface FiltrosBusca {
  tipo: string;          // apartamento, casa, etc.
  cidade: string;
  bairro: string;
  precoMin: number;
  precoMax: number;
  quartos: number;
  vagas: number;
  areaMin: number;
}

export interface Anuncio {
  id: string;
  portal: string;
  titulo: string;
  preco: number | null;
  url: string;
  bairro: string;
  quartos: number | null;
  area: number | null;
}

export interface ResultadoBusca {
  portal: string;
  anuncios: Anuncio[];
  erro?: string;
  tempoMs: number;
}

export interface SearchPayload {
  filtros: FiltrosBusca;
  portais: string[];  // ['olx', 'zap', 'vivareal', ...]
  enviarTelegram?: boolean;
}

export type PortalStatus = 'idle' | 'buscando' | 'ok' | 'erro';

export interface PortalResultado {
  nome: string;
  status: PortalStatus;
  encontrados: number;
  novos: number;
  erro?: string;
}
