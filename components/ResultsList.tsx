'use client';

import { useState, useEffect } from 'react';
import type { Anuncio } from '@/lib/types';

const PORTAL_COLORS: Record<string, string> = {
  'OLX': 'bg-orange-100 text-orange-700 border-orange-200',
  'ZAP': 'bg-blue-100 text-blue-700 border-blue-200',
  'Viva Real': 'bg-green-100 text-green-700 border-green-200',
  'Imovelweb': 'bg-yellow-100 text-yellow-700 border-yellow-200',
  'Chaves na Mão': 'bg-red-100 text-red-700 border-red-200',
};

export default function ResultsList() {
  const [dados, setDados] = useState<any>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const handler = (e: any) => {
      setCarregando(false);
      setErro(null);

      if (e.detail?.erro) {
        setErro(e.detail.erro);
        return;
      }

      setDados(e.detail);
    };

    // Show loading when search starts
    const startHandler = () => {
      setCarregando(true);
      setDados(null);
      setErro(null);
    };

    window.addEventListener('search-result', handler);
    window.addEventListener('search-start', startHandler as any);
    return () => {
      window.removeEventListener('search-result', handler);
      window.removeEventListener('search-start', startHandler as any);
    };
  }, []);

  const formatarPreco = (preco: number | null) => {
    if (!preco) return '—';
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(preco);
  };

  const agruparPorPortal = (anuncios: Anuncio[]) => {
    const grupos: Record<string, Anuncio[]> = {};
    for (const a of anuncios) {
      if (!grupos[a.portal]) grupos[a.portal] = [];
      grupos[a.portal].push(a);
    }
    return grupos;
  };

  if (carregando) {
    return (
      <section className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center">
        <div className="inline-block w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-slate-600">Vasculhando portais...</p>
        <p className="text-slate-400 text-sm mt-1">Isso pode levar até 1 minuto</p>
      </section>
    );
  }

  if (erro) {
    return (
      <section className="bg-red-50 rounded-xl shadow-sm border border-red-200 p-6">
        <p className="text-red-700 font-medium">❌ {erro}</p>
      </section>
    );
  }

  if (!dados) {
    return (
      <section className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center">
        <p className="text-4xl mb-3">📋</p>
        <p className="text-slate-500">Preencha os filtros e clique em buscar para ver os resultados</p>
      </section>
    );
  }

  if (!dados.sucesso) {
    return (
      <section className="bg-red-50 rounded-xl shadow-sm border border-red-200 p-6">
        <p className="text-red-700 font-medium">❌ {dados.erro || 'Erro desconhecido'}</p>
      </section>
    );
  }

  const { totalEncontrados, totalNovos, totalJaVistos, novos, resultados } = dados;
  const grupos = agruparPorPortal(novos);

  return (
    <section className="bg-white rounded-xl shadow-sm border border-slate-200">
      {/* Summary header */}
      <div className="px-6 py-4 border-b border-slate-100">
        <h2 className="text-lg font-semibold text-slate-800 mb-2">
          📋 Resultados da Busca
        </h2>
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 px-3 py-1 rounded-full">
            📊 {totalEncontrados} encontrados
          </span>
          <span className="inline-flex items-center gap-1 bg-green-50 text-green-700 px-3 py-1 rounded-full">
            ✨ {totalNovos} novos
          </span>
          {totalJaVistos > 0 && (
            <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
              🔄 {totalJaVistos} já vistos
            </span>
          )}
        </div>

        {/* Per-portal breakdown */}
        <div className="flex flex-wrap gap-2 mt-3">
          {Object.entries(resultados).map(([portal, res]: [string, any]) => (
            <span
              key={portal}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border ${
                res.erro
                  ? 'bg-red-50 text-red-600 border-red-200'
                  : res.anuncios.length > 0
                  ? 'bg-green-50 text-green-700 border-green-200'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
            >
              {res.erro ? '⚠️' : res.anuncios.length > 0 ? '✓' : '○'} {portal} ({res.anuncios.length})
              {res.tempoMs > 0 && <span className="text-slate-400">{(res.tempoMs / 1000).toFixed(1)}s</span>}
            </span>
          ))}
        </div>
      </div>

      {/* Results */}
      <div className="p-6">
        {novos.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-3xl mb-2">🔍</p>
            <p className="text-slate-500">
              Nenhum anúncio novo encontrado com esses filtros.
              <br />
              <span className="text-sm">Tente ampliar a faixa de preço ou os critérios de busca.</span>
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {Object.entries(grupos).map(([portal, anuncios]) => (
              <div key={portal}>
                <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <span className={`inline-block w-2.5 h-2.5 rounded-full ${PORTAL_COLORS[portal]?.split(' ')[0] || 'bg-slate-400'}`} />
                  {portal}
                  <span className="text-slate-400 font-normal normal-case">({anuncios.length} resultados)</span>
                </h3>
                <div className="space-y-3">
                  {anuncios.map((anuncio) => (
                    <div
                      key={anuncio.id}
                      className="border border-slate-200 rounded-lg p-4 hover:border-blue-300 hover:shadow-sm transition-all"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <h4 className="font-medium text-slate-900 truncate">
                            {anuncio.titulo}
                          </h4>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                            <span className="font-semibold text-blue-700">
                              {formatarPreco(anuncio.preco)}
                            </span>
                            {anuncio.bairro && (
                              <span className="flex items-center gap-1">
                                📍 {anuncio.bairro}
                              </span>
                            )}
                            {anuncio.quartos && (
                              <span>🛏 {anuncio.quartos} quarto(s)</span>
                            )}
                            {anuncio.area && (
                              <span>📐 {anuncio.area} m²</span>
                            )}
                          </div>
                        </div>
                        <a
                          href={anuncio.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
                        >
                          Ver anúncio →
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
