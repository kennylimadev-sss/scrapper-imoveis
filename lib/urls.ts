/**
 * Construção dinâmica de URLs de busca para cada portal.
 * Monta a URL com base nos filtros informados pelo usuário.
 */

import { FiltrosBusca } from './types';

export function buildSearchUrl(portal: string, filtros: FiltrosBusca): string {
  const { tipo, cidade, bairro, precoMin, precoMax, quartos, areaMin } = filtros;

  const slugTipo = tipo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const slugCidade = cidade.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-');
  const slugBairro = bairro.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-');

  switch (portal) {
    case 'olx': return buildOlxUrl(slugTipo, slugCidade, slugBairro, precoMin, precoMax, quartos);
    case 'zap': return buildZapUrl(slugTipo, slugCidade, slugBairro, precoMin, precoMax, quartos);
    case 'vivareal': return buildVivaRealUrl(slugTipo, slugCidade, slugBairro, precoMin, precoMax, quartos);
    case 'imovelweb': return buildImovelwebUrl(slugTipo, slugCidade, slugBairro, precoMin, precoMax, quartos);
    case 'chaves_na_mao': return buildChavesUrl(slugTipo, slugCidade, slugBairro, precoMin, precoMax, quartos);
    default: throw new Error(`Portal desconhecido: ${portal}`);
  }
}

function buildOlxUrl(tipo: string, cidade: string, bairro: string, precoMin: number, precoMax: number, quartos: number): string {
  // OLX usa /estado-sp/regiao-de-sao-paulo para SP
  let url = `https://www.olx.com.br/imoveis/venda/${tipo}/estado-sp`;
  const params = new URLSearchParams();
  if (precoMin) params.set('ps', String(precoMin));
  if (precoMax) params.set('pe', String(precoMax));
  if (quartos > 0) params.set('bed', String(quartos));
  if (bairro) params.set('q', bairro);
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

function buildZapUrl(tipo: string, cidade: string, bairro: string, precoMin: number, precoMax: number, quartos: number): string {
  let url = `https://www.zapimoveis.com.br/venda/${tipo}/${cidade}`;
  const params = new URLSearchParams();
  if (precoMin) params.set('precoMinimo', String(precoMin));
  if (precoMax) params.set('precoMaximo', String(precoMax));
  if (quartos > 0) params.set('quartos', String(quartos));
  if (bairro) params.set('bairro', bairro);
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

function buildVivaRealUrl(tipo: string, cidade: string, bairro: string, precoMin: number, precoMax: number, quartos: number): string {
  let url = `https://www.vivareal.com.br/venda/${tipo}/${cidade}`;
  const params = new URLSearchParams();
  if (precoMin) params.set('precoMinimo', String(precoMin));
  if (precoMax) params.set('precoMaximo', String(precoMax));
  if (quartos > 0) params.set('quartos', String(quartos));
  if (bairro) params.set('bairro', bairro);
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

function buildImovelwebUrl(tipo: string, _cidade: string, bairro: string, precoMin: number, precoMax: number, quartos: number): string {
  // Imovelweb URLs are more path-based
  let url = `https://www.imovelweb.com.br/${tipo}-venda-sao-paulo-sp`;
  const params = new URLSearchParams();
  if (precoMin) params.set('precio_min', String(precoMin));
  if (precoMax) params.set('precio_max', String(precoMax));
  if (quartos > 0) params.set('dormitorios', String(quartos));
  if (bairro) params.set('barrio', bairro);
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

function buildChavesUrl(tipo: string, _cidade: string, bairro: string, precoMin: number, precoMax: number, quartos: number): string {
  let url = `https://www.chavesnamao.com.br/imoveis/${tipo}-venda/sp/sao-paulo`;
  const params = new URLSearchParams();
  if (precoMin) params.set('precoMin', String(precoMin));
  if (precoMax) params.set('precoMax', String(precoMax));
  if (quartos > 0) params.set('dormitorios', String(quartos));
  if (bairro) params.set('bairro', bairro);
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}
