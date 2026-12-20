/**
 * Scrapers para cada portal.
 *
 * Estratégia em duas camadas:
 *   1. Fetch HTTP + regex (rápido, mas geralmente bloqueado por 403)
 *   2. Playwright com stealth mode (funciona mas precisa --no-sandbox no Vercel)
 *
 * Nota: Sites brasileiros de imóveis bloqueiam scraping pesado.
 * A solução definitiva é usar as APIs oficiais quando disponíveis.
 */

import { chromium, type Page, type Browser } from 'playwright';
import { buildSearchUrl } from './urls';
import type { FiltrosBusca, Anuncio } from './types';

// ── Helpers de parsing ──────────────────────────────────────

function extrairPreco(texto: string): number | null {
  const match = texto.match(/R\$\s*([\d.]+(?:\s*,\s*\d+)?)/);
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
  return isNaN(num) || num === 0 ? null : num;
}

function extrairQuartos(texto: string): number | null {
  const match = texto.match(/(\d+)\s*(?:quarto|dormit[oó]rio|su[ií]te|suite)s?/i);
  return match ? parseInt(match[1], 10) : null;
}

function extrairVagas(texto: string): number | null {
  const match = texto.match(/(\d+)\s*(?:vaga|garagem)s?/i);
  return match ? parseInt(match[1], 10) : null;
}

function extrairBairro(linhas: string[]): string {
  for (let i = 1; i < Math.min(linhas.length, 6); i++) {
    const linha = linhas[i].trim();
    if (
      linha.length > 3 &&
      linha.length < 80 &&
      !linha.match(/R\$|\d+\s*m[²2²]|\d+\s*(?:quarto|vaga|dorm)/i) &&
      !linha.match(/^\d+/) &&
      !linha.match(/^(são paulo|sp|brasil)/i)
    ) {
      return linha;
    }
  }
  return '';
}

function limparTexto(texto: string): string {
  return texto.replace(/\s+/g, ' ').replace(/\n/g, ' | ').trim();
}

function dividirLinhas(texto: string): string[] {
  return texto.split(' | ').map(l => l.trim()).filter(Boolean);
}

// ── Fetch HTTP ──────────────────────────────────────────────

async function fetchHtml(url: string): Promise<string | null> {
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (resp.status === 403) {
      console.log(`[fetch] 403 bloqueado - usando Playwright`);
      return null;
    }
    if (!resp.ok) return null;
    return await resp.text();
  } catch (err) {
    console.log(`[fetch] erro:`, (err as Error).message);
    return null;
  }
}

// ── Playwright ─────────────────────────────────────────────

async function abrirBrowser(): Promise<{ browser: Browser; page: Page } | null> {
  try {
    console.log('[Playwright] Iniciando Chromium...');
    const browser = await chromium.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-blink-features=AutomationControlled',
        '--disable-gpu',
        '--single-process',
        '--disable-background-networking',
        '--disable-sync',
        '--disable-translate',
        '--disable-extensions',
        '--no-first-run',
        '--disable-default-apps',
        '--disable-popup-blocking',
        '--disable-prompt-on-repost',
        '--disable-infobars',
        '--remote-debugging-port=0',
      ],
    });
    console.log('[Playwright] Chromium OK, criando contexto...');

    const context = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      locale: 'pt-BR',
      viewport: { width: 1920, height: 1080 },
      extraHTTPHeaders: {
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      },
    });

    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
      Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
      Object.defineProperty(navigator, 'languages', { get: () => ['pt-BR', 'pt', 'en'] });
      (window as any).chrome = { runtime: {} };
    });

    const page = await context.newPage();
    console.log('[Playwright] Página criada com sucesso');
    return { browser, page };
  } catch (err) {
    console.error('[Playwright] Falha total:', (err as Error).message);
    console.error('[Playwright] Stack:', (err as Error).stack);
    return null;
  }
}

// ── Scraper genérico ───────────────────────────────────────

interface ScraperConfig {
  nome: string;
  cardSelector: string[];
  linkPattern: RegExp;
  parseCard: (card: any, page: Page) => Promise<Anuncio | null>;
}

async function scrapeGenerico(
  portal: string,
  filtros: FiltrosBusca,
  config: ScraperConfig,
  maxResultados: number = 20
): Promise<Anuncio[]> {
  const url = buildSearchUrl(portal, filtros);
  console.log(`[${config.nome}] Iniciando scraping. URL: ${url}`);

  const opened = await abrirBrowser();
  if (!opened) {
    console.log(`[${config.nome}] Browser não disponível`);
    return [];
  }

  const { browser, page } = opened;

  try {
    console.log(`[${config.nome}] Navegando...`);
    const t0 = Date.now();
    await page.goto(url, {
      waitUntil: 'networkidle',
      timeout: 30000,
    });
    console.log(`[${config.nome}] Navegação OK em ${Date.now() - t0}ms`);

    // Espera para JS renderizar os anúncios
    await page.waitForTimeout(5000);

    // Verifica se a página tem mensagem de zero resultados
    const bodyText = await page.evaluate(() => document.body.innerText).catch(() => '');
    const temZeroResultados = /nenhum.*an[úu]ncio|0\s*resultados|sem.*resultado|nao\s*encontramos.*imoveis/i.test(bodyText);
    if (temZeroResultados) {
      console.log(`[${config.nome}] Página indica 0 resultados`);
      return [];
    }

    // Tenta seletores CSS específicos
    let cards: any[] = [];
    for (const selector of config.cardSelector) {
      try {
        const count = await page.locator(selector).count();
        if (count > 0) {
          cards = await page.$$(selector);
          console.log(`[${config.nome}] "${selector}" → ${cards.length} cards`);
          break;
        }
      } catch { continue; }
    }

    // Fallback: busca links de anúncio pelo padrão da URL
    if (cards.length === 0) {
      const patternStr = config.linkPattern.source.replace(/\.\*\?/, '').replace(/^\//, '');
      const allLinks = await page.$$('a[href]');
      for (const link of allLinks) {
        const href = await link.getAttribute('href').catch(() => '') || '';
        if (href.includes(patternStr)) {
          cards.push(link);
        }
      }
      if (cards.length > 0) {
        console.log(`[${config.nome}] Fallback links → ${cards.length}`);
      } else {
        console.log(`[${config.nome}] Nenhum card/link encontrado. Total links: ${allLinks.length}`);
        const sampleHrefs = await page.evaluate(() => {
          return Array.from(document.querySelectorAll('a[href]')).slice(0, 15).map((a: any) => a.href);
        }).catch(() => []);
        console.log(`[${config.nome}] Sample hrefs: ${JSON.stringify(sampleHrefs)}`);
      }
    }

    console.log(`[${config.nome}] Processando ${cards.length} cards...`);
    const resultados: Anuncio[] = [];
    const seenIds = new Set<string>();

    for (const card of cards) {
      if (resultados.length >= maxResultados) break;
      try {
        const anuncio = await config.parseCard(card, page);
        if (!anuncio) continue;
        if (seenIds.has(anuncio.id)) continue;
        seenIds.add(anuncio.id);
        resultados.push(anuncio);
      } catch (err) {
        console.warn(`[${config.nome}] Erro parse card:`, (err as Error).message);
        continue;
      }
    }

    console.log(`[${config.nome}] Resultado final: ${resultados.length} anúncios`);
    return resultados;

  } catch (err) {
    console.error(`[${config.nome}] Erro scraping:`, (err as Error).message);
    console.error(`[${config.nome}] Stack:`, (err as Error).stack);
    return [];
  } finally {
    try {
      await browser.close();
    } catch { /* ignore */ }
  }
}

// ── Extração via HTML (fetch) ──────────────────────────────

function extrairDoHtml(html: string, baseUrl: string, config: ScraperConfig, maxResultados: number = 20): Anuncio[] {
  // Remove tags HTML e pega o texto
  const texto = html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
                    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
                    .replace(/<[^>]+>/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim();

  const anuncios: Anuncio[] = [];
  const patternStr = config.linkPattern.source.replace(/\.\*\?/, '').replace(/^\//, '');

  // Busca por links que parecem anúncios
  const linkRegex = new RegExp(`https?://[^"'"\\s]*${patternStr}[^"'"\\s]*`, 'gi');
  let match;
  const seen = new Set<string>();

  while ((match = linkRegex.exec(html)) && anuncios.length < maxResultados) {
    const href = match[0];
    // Extrai contexto ao redor do link
    const start = Math.max(0, match.index - 200);
    const end = Math.min(html.length, match.index + 500);
    const contexto = html.slice(start, end).replace(/<[^>]+>/g, ' ');
    const ctxClean = limparTexto(contexto);
    const lines = dividirLinhas(ctxClean);

    const id = `${config.nome}_${href.split('/').pop()?.split('?')[0] || Math.random().toString(36).slice(2, 8)}`;
    if (seen.has(id)) continue;
    seen.add(id);

    anuncios.push({
      id,
      portal: config.nome,
      titulo: lines.find(l => l.length > 5 && !l.match(/R\$/)) || `Imóvel ${config.nome}`,
      preco: extrairPreco(ctxClean),
      url: href,
      bairro: extrairBairro(lines),
      quartos: extrairQuartos(ctxClean),
      area: extrairArea(ctxClean),
    });
  }

  // Se não achou por link, tenta buscar por preços no texto
  if (anuncios.length === 0 && /R\$\s*[\d.,]+/.test(texto)) {
    // Pega trechos com preço como indicativo de listings
    const priceRegex = /R\$\s*[\d.,]+/gi;
    const prices: { pos: number; price: string }[] = [];
    let pMatch;
    while ((pMatch = priceRegex.exec(texto)) && prices.length < 20) {
      prices.push({ pos: pMatch.index, price: pMatch[0] });
    }

    for (const { pos } of prices) {
      const snippet = texto.slice(Math.max(0, pos - 100), pos + 150);
      const lines = dividirLinhas(snippet);
      const id = `${config.nome}_snippet_${pos}`;
      anuncios.push({
        id,
        portal: config.nome,
        titulo: lines[0]?.slice(0, 80) || `Imóvel ${config.nome}`,
        preco: extrairPreco(snippet),
        url: baseUrl,
        bairro: extrairBairro(lines),
        quartos: extrairQuartos(snippet),
        area: extrairArea(snippet),
      });
    }
  }

  return anuncios;
}

// ── Scrapers por portal ─────────────────────────────────────

function makeOlxScraper(): ScraperConfig {
  return {
    nome: 'OLX',
    cardSelector: [
      '[data-listing="true"]',
      'a[href*="/anuncio/"]',
      'section[data-listing]',
    ],
    linkPattern: /\/anuncio\//,
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/anuncio/')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto || texto.length < 5) return null;

      const url = href.startsWith('http') ? href : `https://www.olx.com.br${href}`;
      const lines = dividirLinhas(texto);

      return {
        id: `olx_${href.split('/anuncio/')[1]?.split('?')[0] || href.slice(-20)}`,
        portal: 'OLX',
        titulo: lines[0]?.slice(0, 100) || 'Anúncio OLX',
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairro(lines),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
  };
}

function makeZapScraper(): ScraperConfig {
  return {
    nome: 'ZAP',
    cardSelector: [
      '[data-testid="property-card"]',
      '[data-cy="rp-cardProperty"]',
      'a[href*="/imovel/"]',
    ],
    linkPattern: /\/imovel\//,
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/imovel/')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto || texto.length < 5) return null;

      const url = href.startsWith('http') ? href : `https://www.zapimoveis.com.br${href}`;
      const lines = dividirLinhas(texto);

      return {
        id: `zap_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`,
        portal: 'ZAP',
        titulo: lines[0]?.slice(0, 100) || 'Imóvel ZAP',
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairro(lines),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
  };
}

function makeVivaRealScraper(): ScraperConfig {
  return {
    nome: 'Viva Real',
    cardSelector: [
      '[data-testid="property-card"]',
      'a[href*="/imovel/"]',
    ],
    linkPattern: /\/imovel\//,
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/imovel/')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto || texto.length < 5) return null;

      const url = href.startsWith('http') ? href : `https://www.vivareal.com.br${href}`;
      const lines = dividirLinhas(texto);

      return {
        id: `vr_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`,
        portal: 'Viva Real',
        titulo: lines[0]?.slice(0, 100) || 'Imóvel Viva Real',
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairro(lines),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
  };
}

function makeImovelwebScraper(): ScraperConfig {
  return {
    nome: 'Imovelweb',
    cardSelector: [
      '[class*="Card"]',
      'a[href*="/imovel/"]',
    ],
    linkPattern: /\/imovel\//,
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/imovel/')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto || texto.length < 5) return null;

      const url = href.startsWith('http') ? href : `https://www.imovelweb.com.br${href}`;
      const lines = dividirLinhas(texto);

      return {
        id: `iw_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`,
        portal: 'Imovelweb',
        titulo: lines[0]?.slice(0, 100) || 'Imóvel Imovelweb',
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairro(lines),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
  };
}

function makeChavesScraper(): ScraperConfig {
  return {
    nome: 'Chaves na Mão',
    cardSelector: [
      '[class*="listing"]',
      'a[href*="/imovel/"]',
    ],
    linkPattern: /\/imovel\//,
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/imovel/')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto || texto.length < 5) return null;

      const url = href.startsWith('http') ? href : `https://www.chavesnamao.com.br${href}`;
      const lines = dividirLinhas(texto);

      return {
        id: `cnm_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`,
        portal: 'Chaves na Mão',
        titulo: lines[0]?.slice(0, 100) || 'Imóvel Chaves na Mão',
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairro(lines),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
  };
}

// ── Funções públicas ───────────────────────────────────────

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

  console.log(`[searchPortal] Iniciando busca em ${config.nome}, filtros:`, JSON.stringify(filtros));

  try {
    const anuncios = await scrapeGenerico(portal, filtros, config, maxResultados);
    const tempo = Date.now() - inicio;
    console.log(`[searchPortal] ${config.nome} finalizado: ${anuncios.length} anúncios em ${tempo}ms`);
    return { anuncios, tempoMs: tempo };
  } catch (err) {
    const tempo = Date.now() - inicio;
    console.error(`[searchPortal] ${config.nome} erro após ${tempo}ms:`, err);
    return {
      anuncios: [],
      erro: err instanceof Error ? err.message : 'Erro desconhecido',
      tempoMs: tempo,
    };
  }
}

export async function searchAllPortals(
  filtros: FiltrosBusca,
  portais: string[],
  maxResultados: number = 20
): Promise<{ anuncios: Anuncio[]; resultados: Record<string, { anuncios: Anuncio[]; erro?: string; tempoMs: number }> }> {
  const resultados: Record<string, { anuncios: Anuncio[]; erro?: string; tempoMs: number }> = {};
  const batchSize = 2;

  for (let i = 0; i < portais.length; i += batchSize) {
    const batch = portais.slice(i, i + batchSize);
    const promises = batch.map(async (portal) => {
      const res = await searchPortal(portal, filtros, maxResultados);
      resultados[portal] = res;
    });
    await Promise.all(promises);
  }

  const todosAnuncios = portais.flatMap(p => resultados[p]?.anuncios ?? []);
  return { anuncios: todosAnuncios, resultados };
}
