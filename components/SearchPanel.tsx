'use client';

import { useState, useCallback } from 'react';
import type { FiltrosBusca, PortalStatus } from '@/lib/types';

const TIPOS = [
  { value: 'apartamento', label: 'Apartamento' },
  { value: 'casa', label: 'Casa' },
  { value: 'cobertura', label: 'Cobertura' },
  { value: 'terreno', label: 'Terreno/Lote' },
  { value: 'comercial', label: 'Comercial' },
  { value: 'sala-comercial', label: 'Sala Comercial' },
];

const PORTAIS = [
  { id: 'olx', nome: 'OLX', cor: 'bg-orange-500' },
  { id: 'zap', nome: 'ZAP Imóveis', cor: 'bg-blue-600' },
  { id: 'vivareal', nome: 'Viva Real', cor: 'bg-green-600' },
  { id: 'imovelweb', nome: 'Imovelweb', cor: 'bg-yellow-500' },
  { id: 'chaves_na_mao', nome: 'Chaves na Mão', cor: 'bg-red-500' },
];

interface Props {
  portalStatuses?: Record<string, PortalStatus>;
}

export default function SearchPanel({ portalStatuses = {} }: Props) {
  const [filtros, setFiltros] = useState<FiltrosBusca>({
    tipo: 'apartamento',
    cidade: 'São Paulo',
    bairro: '',
    precoMin: 0,
    precoMax: 0,
    quartos: 0,
    vagas: 0,
    areaMin: 0,
  });

  const [portaisSelecionados, setPortaisSelecionados] = useState<string[]>([
    'olx', 'zap', 'vivareal', 'imovelweb', 'chaves_na_mao',
  ]);
  const [enviarTelegram, setEnviarTelegram] = useState(true);
  const [buscando, setBuscando] = useState(false);

  const togglePortal = useCallback((id: string) => {
    setPortaisSelecionados(prev =>
      prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
    );
  }, []);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (portaisSelecionados.length === 0) return;

    setBuscando(true);
    window.dispatchEvent(new CustomEvent('search-start'));

    try {
      const resp = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filtros,
          portais: portaisSelecionados,
          enviarTelegram,
        }),
      });

      const data = await resp.json();

      // Dispatch event for ResultsList to pick up
      window.dispatchEvent(new CustomEvent('search-result', { detail: data }));
    } catch (err) {
      console.error('Erro na busca:', err);
      window.dispatchEvent(new CustomEvent('search-result', {
        detail: { sucesso: false, erro: 'Erro de conexão' },
      }));
    } finally {
      setBuscando(false);
    }
  }, [filtros, portaisSelecionados, enviarTelegram]);

  const formatarMoeda = (valor: number) =>
    new Intl.NumberFormat('pt-BR').format(valor);

  const atualizarFiltro = (campo: keyof FiltrosBusca, valor: string | number) => {
    setFiltros(prev => ({ ...prev, [campo]: valor }));
  };

  return (
    <section className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
      <h2 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
        <span>🔍</span> Nova Busca
      </h2>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Tipo + Cidade */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Tipo de imóvel
            </label>
            <select
              value={filtros.tipo}
              onChange={(e) => atualizarFiltro('tipo', e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {TIPOS.map(t => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Cidade
            </label>
            <input
              type="text"
              value={filtros.cidade}
              onChange={(e) => atualizarFiltro('cidade', e.target.value)}
              placeholder="São Paulo"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Bairro */}
        <div>
          <label className="block text-sm font-medium text-slate-600 mb-1">
            Bairro (opcional)
          </label>
          <input
            type="text"
            value={filtros.bairro}
            onChange={(e) => atualizarFiltro('bairro', e.target.value)}
            placeholder="Ex: Pinheiros, Jardins, Moema..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Faixa de preço */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Preço mínimo (R$)
            </label>
            <input
              type="number"
              value={filtros.precoMin || ''}
              onChange={(e) => atualizarFiltro('precoMin', Number(e.target.value))}
              placeholder="300000"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Preço máximo (R$)
            </label>
            <input
              type="number"
              value={filtros.precoMax || ''}
              onChange={(e) => atualizarFiltro('precoMax', Number(e.target.value))}
              placeholder="600000"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Quartos e área */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Quartos
            </label>
            <select
              value={filtros.quartos}
              onChange={(e) => atualizarFiltro('quartos', Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value={0}>Qualquer</option>
              {[1, 2, 3, 4, 5].map(n => (
                <option key={n} value={n}>{n}+</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Área mínima (m²)
            </label>
            <input
              type="number"
              value={filtros.areaMin || ''}
              onChange={(e) => atualizarFiltro('areaMin', Number(e.target.value))}
              placeholder="40"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Vagas
            </label>
            <select
              value={filtros.vagas}
              onChange={(e) => atualizarFiltro('vagas', Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value={0}>Qualquer</option>
              {[1, 2, 3].map(n => (
                <option key={n} value={n}>{n}+</option>
              ))}
            </select>
          </div>
        </div>

        {/* Seleção de portais */}
        <div>
          <label className="block text-sm font-medium text-slate-600 mb-2">
            Portais para buscar
          </label>
          <div className="flex flex-wrap gap-2">
            {PORTAIS.map((portal) => {
              const isAtivo = portaisSelecionados.includes(portal.id);
              const status = portalStatuses[portal.id];
              const isBuscando = status === 'buscando';
              const hasError = status === 'erro';

              return (
                <button
                  key={portal.id}
                  type="button"
                  onClick={() => togglePortal(portal.id)}
                  disabled={buscando}
                  className={`
                    inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium
                    transition-all border
                    ${isAtivo
                      ? `${portal.cor} text-white border-transparent shadow-sm`
                      : 'bg-white text-slate-500 border-slate-300 hover:border-slate-400'
                    }
                    ${buscando ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}
                    ${hasError ? 'ring-2 ring-red-400' : ''}
                  `}
                >
                  {isBuscando && (
                    <svg className="w-4 h-4 animate-spin-slow" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray="32" strokeDashoffset="12" />
                    </svg>
                  )}
                  {hasError && <span>⚠️</span>}
                  {isAtivo && !isBuscando && <span>✓</span>}
                  {!isAtivo && !isBuscando && <span>○</span>}
                  {portal.nome}
                </button>
              );
            })}
          </div>
        </div>

        {/* Telegram toggle + Botão */}
        <div className="flex items-center justify-between pt-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={enviarTelegram}
              onChange={(e) => setEnviarTelegram(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-sm text-slate-600">Enviar alerta no Telegram</span>
          </label>

          <button
            type="submit"
            disabled={buscando || portaisSelecionados.length === 0}
            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-medium rounded-lg transition-colors flex items-center gap-2"
          >
            {buscando ? (
              <>
                <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                Buscando...
              </>
            ) : (
              <>
                🔍 Buscar Anúncios
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
