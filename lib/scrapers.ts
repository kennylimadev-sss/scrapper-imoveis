/**
 * Scrapers para cada portal.
 *
 * Cada scraper:
 *   1. Recebe filtros de busca
 *   2. Constrói a URL de busca dinamicamente
 *   3. Abre a página com Playwright
 *   4. Extrai dados dos cards de anúncio
 *   5. Retorna lista de Anuncio[]
 *
 * Estratégia: tenta primeiro seletores específicos (data-testid, classes),
 * depois cai para seletores genéricos (links com /imovel/, /anuncio/ etc.)
 * e por último parseia o texto do card com regex.
 */

import { chromium, type Page, type Browser } from 'playwright';
import { buildSearchUrl } from './urls';
import type { FiltrosBusca, Anuncio } from './types';

// ── Helpers de parsing ──────────────────────────────────────

function extrairPreco(texto: string): number | null {
  const match = texto.match(/R\$\s*([\d.,]+)/);
  if (!match) return null;
  const valor = match[1].replace(/\./g, '').replace(',', '.');
  const num = parseFloat(valor);
  return isNaN(num) ? null : num;
}

function extrairArea(texto: string): number | null {
  const match = texto.match(/(\d+[\.,]?\d*)\s*m[²2²]/i);
  if (!match) return null;
  const valor = match[1].replace(',', '.');
  const num = parseFloat(valor);
  return isNaN(num) ? null : num;
}

function extrairQuartos(texto: string): number | null {
  const match = texto.match(/(\d+)\s*(?:quarto|dormit[oó]rio|su[ií]te|suite)s?/i);
  return match ? parseInt(match[1], 10) : null;
}

function extrairVagas(texto: string): number | null {
  const match = texto.match(/(\d+)\s*(?:vaga|garagem)s?/i);
  return match ? parseInt(match[1], 10) : null;
}

function extrairBairro(linhas: string[], indiceInicio: number = 1): string {
  for (let i = indiceInicio; i < Math.min(linhas.length, indiceInicio + 4); i++) {
    const linha = linhas[i].trim();
    // Bairro tende a não ter números nem símbolos de preço
    if (
      linha.length > 3 &&
      !linha.match(/R\$|\d+\s*m[²2²]|\d+\s*(?:quarto|vaga|dorm)/i) &&
      !linha.match(/^\d+/) // não começa com número (endereço)
    ) {
      return linha;
    }
  }
  return '';
}

function limparTexto(texto: string): string {
  return texto
    .replace(/\s+/g, ' ')
    .replace(/\n/g, ' | ')
    .trim();
}

// ── Scraper genérico ────────────────────────────────────────

interface ScraperConfig {
  nome: string;
  urlBase: string;
  cardSelector: string[];  // seletores CSS para os cards (tentativa em ordem)
  linkPattern: RegExp;     // padrão no href para identificar anúncio
  idExtractor: (href: string) => string;
  parseCard: (card: any, page: Page) => Promise<Anuncio | null>;
}

async function scrapeGenerico(
  portal: string,
  filtros: FiltrosBusca,
  config: ScraperConfig,
  maxResultados: number = 20
): Promise<Anuncio[]> {
  const url = buildSearchUrl(portal, filtros);
  const resultados: Anuncio[] = [];
  const seenIds = new Set<string>();

  let browser: Browser | null = null;

  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });

    const context = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      locale: 'pt-BR',
    });

    const page = await context.newPage();

    // Bloqueia recursos pesados desnecessários
    await page.route('**/*', (route) => {
      const type = route.request().resourceType();
      if (type === 'image' || type === 'stylesheet' || type === 'font') {
        route.abort();
      } else {
        route.continue();
      }
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });

    // Espera os cards aparecerem
    let cards: any[] = [];
    for (const selector of config.cardSelector) {
      try {
        await page.waitForSelector(selector, { timeout: 5000 });
        cards = await page.$$(selector);
        if (cards.length > 0) break;
      } catch {
        continue;
      }
    }

    // Fallback: busca todos os links que parecem anúncios
    if (cards.length === 0) {
      const links = await page.$$(`a[href*="${config.linkPattern.source.replace(/\.\*\?/, '')}"]`);
      cards = links;
    }

    for (const card of cards) {
      if (resultados.length >= maxResultados) break;

      try {
        const anuncio = await config.parseCard(card, page);
        if (!anuncio) continue;

        if (seenIds.has(anuncio.id)) continue;
        seenIds.add(anuncio.id);

        resultados.push(anuncio);
      } catch {
        continue;
      }
    }
  } catch (err) {
    console.error(`[${config.nome}] Erro:`, err);
    throw err;
  } finally {
    if (browser) await browser.close();
  }

  return resultados;
}

// ── Scrapers por portal ─────────────────────────────────────

function makeOlxScraper(): ScraperConfig {
  return {
    nome: 'OLX',
    urlBase: '',
    cardSelector: [
      '[data-listing="true"]',
      'a[href*="/anuncio/"]',
      '.olx-card',
    ],
    linkPattern: /\/anuncio\//,
    idExtractor: (href) => {
      const m = href.match(/\/anuncio\/([^/?]+)/);
      return m ? `olx_${m[1]}` : `olx_${href}`;
    },
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/anuncio/')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto) return null;

      const url = href.startsWith('http') ? href : `https://www.olx.com.br${href}`;
      const linhas = texto.split(' | ').map(l => l.trim()).filter(Boolean);
      const titulo = linhas[0] || 'Sem título';

      return {
        id: `olx_${href.split('/anuncio/')[1]?.split('?')[0] || href}`,
        portal: 'OLX',
        titulo,
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairro(linhas),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
  };
}

function makeZapScraper(): ScraperConfig {
  return {
    nome: 'ZAP',
    urlBase: '',
    cardSelector: [
      '[data-testid="property-card"]',
      '[data-cy="rp-cardProperty"]',
      'a[href*="/imovel/"]',
    ],
    linkPattern: /\/imovel\//,
    idExtractor: (href) => {
      const m = href.match(/\/imovel\/([^/?]+)/);
      return m ? `zap_${m[1]}` : `zap_${href}`;
    },
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/imovel/')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto) return null;

      const url = href.startsWith('http') ? href : `https://www.zapimoveis.com.br${href}`;
      const linhas = texto.split(' | ').map(l => l.trim()).filter(Boolean);
      const titulo = linhas[0] || 'Sem título';

      return {
        id: `zap_${href.split('/imovel/')[1]?.split('?')[0] || href}`,
        portal: 'ZAP',
        titulo,
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairro(linhas),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
  };
}

function makeVivaRealScraper(): ScraperConfig {
  return {
    nome: 'Viva Real',
    urlBase: '',
    cardSelector: [
      '[data-testid="property-card"]',
      '.property-card',
      'a[href*="/imovel/"]',
    ],
    linkPattern: /\/imovel\//,
    idExtractor: (href) => {
      const m = href.match(/\/imovel\/([^/?]+)/);
      return m ? `vr_${m[1]}` : `vr_${href}`;
    },
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/imovel/')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto) return null;

      const url = href.startsWith('http') ? href : `https://www.vivareal.com.br${href}`;
      const linhas = texto.split(' | ').map(l => l.trim()).filter(Boolean);
      const titulo = linhas[0] || 'Sem título';

      return {
        id: `vr_${href.split('/imovel/')[1]?.split('?')[0] || href}`,
        portal: 'Viva Real',
        titulo,
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairro(linhas),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
  };
}

function makeImovelwebScraper(): ScraperConfig {
  return {
    nome: 'Imovelweb',
    urlBase: '',
    cardSelector: [
      '[class*="Card"]',
      '.card',
      'a[href*="/imovel/"]',
    ],
    linkPattern: /\/imovel\//,
    idExtractor: (href) => {
      const m = href.match(/\/imovel\/([^/?]+)/);
      return m ? `iw_${m[1]}` : `iw_${href}`;
    },
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/imovel/')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto) return null;

      const url = href.startsWith('http') ? href : `https://www.imovelweb.com.br${href}`;
      const linhas = texto.split(' | ').map(l => l.trim()).filter(Boolean);
      const titulo = linhas[0] || 'Sem título';

      return {
        id: `iw_${href.split('/imovel/')[1]?.split('?')[0] || href}`,
        portal: 'Imovelweb',
        titulo,
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairro(linhas),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
  };
}

function makeChavesScraper(): ScraperConfig {
  return {
    nome: 'Chaves na Mão',
    urlBase: '',
    cardSelector: [
      '[class*="listing"]',
      '[class*="Listing"]',
      'a[href*="/imovel/"]',
    ],
    linkPattern: /\/imovel\//,
    idExtractor: (href) => {
      const m = href.match(/\/imovel\/([^/?]+)/);
      return m ? `cnm_${m[1]}` : `cnm_${href}`;
    },
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/imovel/')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto) return null;

      const url = href.startsWith('http') ? href : `https://www.chavesnamao.com.br${href}`;
      const linhas = texto.split(' | ').map(l => l.trim()).filter(Boolean);
      const titulo = linhas[0] || 'Sem título';

      return {
        id: `cnm_${href.split('/imovel/')[1]?.split('?')[0] || href}`,
        portal: 'Chaves na Mão',
        titulo,
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairro(linhas),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
  };
}

// ── Funções públicas (chamadas pela API) ───────────────────

const SCRAPERS: Record<string, () => ScraperConfig> = {
  olx: makeOlxScraper,
  zap: makeZapScraper,
  vivareal: makeVivaRealScraper,
  imovelweb: makeImovelwebScraper,
  chaves_na_mao: makeChavesScraper,
};

export async function searchPortal(
  portal: string,
  filtros: FiltrosBusca,
  maxResultados: number = 20
): Promise<{ anuncios: Anuncio[]; erro?: string; tempoMs: number }> {
  const scraperFactory = SCRAPERS[portal];
  if (!scraperFactory) {
    return { anuncios: [], erro: `Portal "${portal}" não suportado`, tempoMs: 0 };
  }

  const inicio = Date.now();
  const config = scraperFactory();

  try {
    const anuncios = await scrapeGenerico(portal, filtros, config, maxResultados);
    return {
      anuncios,
      tempoMs: Date.now() - inicio,
    };
  } catch (err) {
    return {
      anuncios: [],
      erro: err instanceof Error ? err.message : 'Erro desconhecido',
      tempoMs: Date.now() - inicio,
    };
  }
}

export async function searchAllPortals(
  filtros: FiltrosBusca,
  portais: string[],
  maxResultados: number = 20
): Promise<{ anuncios: Anuncio[]; resultados: Record<string, { anuncios: Anuncio[]; erro?: string; tempoMs: number }> }> {
  // Busca em paralelo, mas limita a 3 ao mesmo tempo para não sobrecarregar
  const resultados: Record<string, { anuncios: Anuncio[]; erro?: string; tempoMs: number }> = {};
  const batchSize = 3;

  for (let i = 0; i < portais.length; i += batchSize) {
    const batch = portais.slice(i, i + batchSize);
    const promises = batch.map(async (portal) => {
      const res = await searchPortal(portal, filtros, maxResultados);
      resultados[portal] = res;
    });
    await Promise.all(promises);
  }

  // Junta todos os anúncios
  const todosAnuncios = portais.flatMap(p => resultados[p]?.anuncios ?? []);

  return { anuncios: todosAnuncios, resultados };
}
