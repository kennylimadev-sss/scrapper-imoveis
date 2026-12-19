/**
 * Scrapers para cada portal.
 *
 * Estratégia em duas camadas:
 *   1. Fetch HTTP simples + regex (rápido, funciona para SSR)
 *   2. Playwright com stealth (para SPAs pesadas)
 *
 * Cada scraper tenta fetch primeiro, se não achar dados,
 * tenta Playwright.
 */

import { chromium, type Page, type Browser } from 'playwright';
import { buildSearchUrl } from './urls';
import type { FiltrosBusca, Anuncio } from './types';

// ── Extração via HTTP fetch (rápida) ───────────────────────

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
    if (!resp.ok) return null;
    return await resp.text();
  } catch {
    return null;
  }
}

// ── Helpers de parsing ──────────────────────────────────────

function extrairPreco(texto: string): number | null {
  const padroes = [
    /R\$\s*([\d.]+(?:\s*,\s*\d+)?)/,
    /\$\s*([\d.]+(?:\s*,\s*\d+)?)/,
  ];
  for (const pat of padroes) {
    const match = texto.match(pat);
    if (match) {
      const valor = match[1].replace(/\./g, '').replace(',', '.');
      const num = parseFloat(valor);
      if (!isNaN(num)) return num;
    }
  }
  return null;
}

function extrairArea(texto: string): number | null {
  const padroes = [
    /(\d+[\.,]?\d*)\s*m[²2²]/i,
    /(\d+[\.,]?\d*)\s*metros?/i,
  ];
  for (const pat of padroes) {
    const match = texto.match(pat);
    if (match) {
      const valor = match[1].replace(',', '.');
      const num = parseFloat(valor);
      if (!isNaN(num) && num > 0) return num;
    }
  }
  return null;
}

function extrairQuartos(texto: string): number | null {
  const padroes = [
    /(\d+)\s*(?:quarto|dormit[oó]rio|su[ií]te|suite)s?/i,
    /(\d+)qto/i,
    /(\d+)dorm/i,
  ];
  for (const pat of padroes) {
    const match = texto.match(pat);
    if (match) return parseInt(match[1], 10);
  }
  return null;
}

function extrairVagas(texto: string): number | null {
  const padroes = [
    /(\d+)\s*(?:vaga|garagem)s?/i,
    /(\d+)\s*vaga/i,
  ];
  for (const pat of padroes) {
    const match = texto.match(pat);
    if (match) return parseInt(match[1], 10);
  }
  return null;
}

function extrairBairroDeTexto(linhas: string[]): string {
  for (let i = 1; i < Math.min(linhas.length, 6); i++) {
    const linha = linhas[i].trim();
    if (
      linha.length > 3 &&
      linha.length < 80 &&
      !linha.match(/R\$|\d+\s*m[²2²]|\d+\s*(?:quarto|vaga|dorm)/i) &&
      !linha.match(/^\d+/)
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

// ── Parsers específicos por portal (HTML bruto) ────────────

function parsearCardsOLX(html: string, baseUrl: string): Anuncio[] {
  const anuncios: Anuncio[] = [];
  // OLX usa JSON embutido ou cards com data-listing
  const cardRegex = /data-listing="true"[\s\S]*?href="([^"]*\/anuncio\/[^"]*)"[\s\S]*?(\d+)\s*\|[\s\S]*?R\$\s*([\d.,]+)/gi;
  let m;
  while ((m = cardRegex.exec(html)) && anuncios.length < 20) {
    const href = m[1];
    const titulo = m[2].trim();
    const precoRaw = m[3];
    const preco = precoRaw.replace(/\./g, '').replace(',', '.');
    anuncios.push({
      id: `olx_${href.split('/anuncio/')[1]?.split('?')[0] || href.slice(-20)}`,
      portal: 'OLX',
      titulo: titulo.slice(0, 100),
      preco: parseFloat(preco),
      url: href.startsWith('http') ? href : `https://www.olx.com.br${href}`,
      bairro: '',
      quartos: null,
      area: null,
    });
  }

  // Fallback: busca genérica por links de anúncio
  if (anuncios.length === 0) {
    const linkRegex = /href="([^"]*\/anuncio\/[^"]*)"/gi;
    const tituloRegex = /<h2[^>]*>([^<]+)<\/h2>/gi;
    let linkMatch;
    const titulos: string[] = [];
    while ((linkMatch = linkRegex.exec(html)) && anuncios.length < 20) {
      const href = linkMatch[1];
      if (!href.includes('/anuncio/')) continue;
      // Pega texto próximo ao link como título
      const nearText = html.slice(linkMatch.index, linkMatch.index + 500);
      const lines = dividirLinhas(limparTexto(nearText.replace(/<[^>]+>/g, ' ')));
      const titulo = lines.find(l => l.length > 5) || 'Anúncio OLX';
      anuncios.push({
        id: `olx_${href.split('/anuncio/')[1]?.split('?')[0] || href.slice(-20)}`,
        portal: 'OLX',
        titulo: titulo.slice(0, 100),
        preco: extrairPreco(nearText.replace(/<[^>]+>/g, ' ')),
        url: href.startsWith('http') ? href : `https://www.olx.com.br${href}`,
        bairro: extrairBairroDeTexto(lines),
        quartos: extrairQuartos(nearText.replace(/<[^>]+>/g, ' ')),
        area: extrairArea(nearText.replace(/<[^>]+>/g, ' ')),
      });
    }
  }

  return anuncios;
}

function parsearCardsZAP(html: string, baseUrl: string): Anuncio[] {
  const anuncios: Anuncio[] = [];
  const clean = html.replace(/<[^>]+>/g, ' ');
  const cleanText = limparTexto(clean);

  // ZAP usa JSON-LD ou dados estruturados
  const jsonLdMatch = html.match(/<script type="application\/ld\+json"[\s\S]*?<span[^>]*>\s*R\$\s*([\d.,]+)/);
  if (jsonLdMatch) {
    const preco = parseFloat(jsonLdMatch[1].replace(/\./g, '').replace(',', '.'));
    anuncios.push({
      id: `zap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      portal: 'ZAP',
      titulo: 'Imóvel encontrado',
      preco,
      url: baseUrl,
      bairro: '',
      quartos: null,
      area: null,
    });
  }

  // Busca por links de imóvel no HTML
  const linkRegex = /href="([^"]*\/imovel\/[^"]*)"/gi;
  const seen = new Set<string>();
  let linkMatch;
  while ((linkMatch = linkRegex.exec(html)) && anuncios.length < 20) {
    const href = linkMatch[1];
    const id = `zap_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const nearText = html.slice(linkMatch.index, linkMatch.index + 800);
    const plainText = nearText.replace(/<[^>]+>/g, ' ');
    const lines = dividirLinhas(limparTexto(plainText));

    anuncios.push({
      id,
      portal: 'ZAP',
      titulo: lines.find(l => l.length > 5 && !l.match(/R\$/)) || 'Imóvel ZAP',
      preco: extrairPreco(plainText),
      url: href.startsWith('http') ? href : `https://www.zapimoveis.com.br${href}`,
      bairro: extrairBairroDeTexto(lines),
      quartos: extrairQuartos(plainText),
      area: extrairArea(plainText),
    });
  }

  return anuncios;
}

function parsearCardsVivaReal(html: string, baseUrl: string): Anuncio[] {
  const anuncios: Anuncio[] = [];
  const linkRegex = /href="([^"]*\/imovel\/[^"]*)"/gi;
  const seen = new Set<string>();
  let linkMatch;
  while ((linkMatch = linkRegex.exec(html)) && anuncios.length < 20) {
    const href = linkMatch[1];
    const id = `vr_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const nearText = html.slice(linkMatch.index, linkMatch.index + 800);
    const plainText = nearText.replace(/<[^>]+>/g, ' ');
    const lines = dividirLinhas(limparTexto(plainText));

    anuncios.push({
      id,
      portal: 'Viva Real',
      titulo: lines.find(l => l.length > 5 && !l.match(/R\$/)) || 'Imóvel Viva Real',
      preco: extrairPreco(plainText),
      url: href.startsWith('http') ? href : `https://www.vivareal.com.br${href}`,
      bairro: extrairBairroDeTexto(lines),
      quartos: extrairQuartos(plainText),
      area: extrairArea(plainText),
    });
  }
  return anuncios;
}

function parsearCardsImovelweb(html: string, baseUrl: string): Anuncio[] {
  const anuncios: Anuncio[] = [];
  const linkRegex = /href="([^"]*\/imovel\/[^"]*)"/gi;
  const seen = new Set<string>();
  let linkMatch;
  while ((linkMatch = linkRegex.exec(html)) && anuncios.length < 20) {
    const href = linkMatch[1];
    const id = `iw_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const nearText = html.slice(linkMatch.index, linkMatch.index + 800);
    const plainText = nearText.replace(/<[^>]+>/g, ' ');
    const lines = dividirLinhas(limparTexto(plainText));

    anuncios.push({
      id,
      portal: 'Imovelweb',
      titulo: lines.find(l => l.length > 5 && !l.match(/R\$/)) || 'Imóvel Imovelweb',
      preco: extrairPreco(plainText),
      url: href.startsWith('http') ? href : `https://www.imovelweb.com.br${href}`,
      bairro: extrairBairroDeTexto(lines),
      quartos: extrairQuartos(plainText),
      area: extrairArea(plainText),
    });
  }
  return anuncios;
}

function parsearCardsChaves(html: string, baseUrl: string): Anuncio[] {
  const anuncios: Anuncio[] = [];
  const linkRegex = /href="([^"]*\/imovel\/[^"]*)"/gi;
  const seen = new Set<string>();
  let linkMatch;
  while ((linkMatch = linkRegex.exec(html)) && anuncios.length < 20) {
    const href = linkMatch[1];
    const id = `cnm_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const nearText = html.slice(linkMatch.index, linkMatch.index + 800);
    const plainText = nearText.replace(/<[^>]+>/g, ' ');
    const lines = dividirLinhas(limparTexto(plainText));

    anuncios.push({
      id,
      portal: 'Chaves na Mão',
      titulo: lines.find(l => l.length > 5 && !l.match(/R\$/)) || 'Imóvel Chaves na Mão',
      preco: extrairPreco(plainText),
      url: href.startsWith('http') ? href : `https://www.chavesnamao.com.br${href}`,
      bairro: extrairBairroDeTexto(lines),
      quartos: extrairQuartos(plainText),
      area: extrairArea(plainText),
    });
  }
  return anuncios;
}

// ── Playwright stealth ─────────────────────────────────────

async function criarBrowserStealth(): Promise<Browser> {
  return chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled',
    ],
  });
}

async function criarContextoStealth(browser: Browser): Promise<Page> {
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

  return context.newPage();
}

// ── Scraper genérico ───────────────────────────────────────

interface ScraperConfig {
  nome: string;
  cardSelector: string[];
  linkPattern: RegExp;
  idExtractor: (href: string) => string;
  parseCard: (card: any, page: Page) => Promise<Anuncio | null>;
  parseFetch: (html: string, baseUrl: string) => Anuncio[];
}

async function scrapeGenerico(
  portal: string,
  filtros: FiltrosBusca,
  config: ScraperConfig,
  maxResultados: number = 20
): Promise<Anuncio[]> {
  const url = buildSearchUrl(portal, filtros);

  // ── Camada 1: Fetch HTTP + regex parsing ──
  console.log(`[${config.nome}] Tentando fetch HTTP...`);
  const html = await fetchHtml(url);
  if (html) {
    const anunciosFetch = config.parseFetch(html, url);
    if (anunciosFetch.length > 0) {
      console.log(`[${config.nome}] Fetch retornou ${anunciosFetch.length} anúncios`);
      return anunciosFetch.slice(0, maxResultados);
    }
    console.log(`[${config.nome}] Fetch não retornou anúncios (${html.length} chars), tentando Playwright...`);
  }

  // ── Camada 2: Playwright ──
  let browser: Browser | null = null;

  try {
    browser = await criarBrowserStealth();
    const page = await criarContextoStealth(browser);

    await page.route('**/*', (route) => {
      const type = route.request().resourceType();
      if (type === 'image' || type === 'stylesheet' || type === 'font') {
        route.abort();
      } else {
        route.continue();
      }
    });

    console.log(`[${config.nome}] Abrindo com Playwright: ${url}`);

    await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });

    await page.waitForTimeout(4000);

    const patternSource = config.linkPattern.source.replace(/\.\*\?/, '');

    let cards: any[] = [];
    for (const selector of config.cardSelector) {
      try {
        const count = await page.locator(selector).count();
        if (count > 0) {
          cards = await page.$$(selector);
          console.log(`[${config.nome}] Seletor "${selector}" → ${cards.length} cards`);
          break;
        }
      } catch {
        continue;
      }
    }

    if (cards.length === 0) {
      const links = await page.$$(`a[href*="${patternSource}"]`);
      if (links.length > 0) {
        cards = links;
        console.log(`[${config.nome}] Fallback links → ${cards.length} cards`);
      }
    }

    if (cards.length === 0) {
      const allLinks = await page.$$('a[href]');
      const filtered: any[] = [];
      const cleanPattern = patternSource.replace(/^\//, '');
      for (const link of allLinks) {
        const href = await link.getAttribute('href').catch(() => '') || '';
        if (href.includes(cleanPattern)) filtered.push(link);
      }
      if (filtered.length > 0) {
        cards = filtered;
        console.log(`[${config.nome}] Fallback JS → ${cards.length} cards`);
      }
    }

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
      } catch {
        continue;
      }
    }

    console.log(`[${config.nome}] Playwright extraiu ${resultados.length} anúncios`);
    return resultados;

  } catch (err) {
    console.error(`[${config.nome}] Erro Playwright:`, err);
    return [];
  } finally {
    if (browser) await browser.close();
  }
}

// ── Scrapers por portal ─────────────────────────────────────

function makeOlxScraper(): ScraperConfig {
  return {
    nome: 'OLX',
    cardSelector: [
      '[data-listing="true"]',
      'a[data-testid="ad-card"]',
      'section[data-listing]',
      'a[href*="/anuncio/"]',
    ],
    linkPattern: /\/anuncio\//,
    idExtractor: (href) => {
      const m = href.match(/\/anuncio\/([^/?]+)/);
      return m ? `olx_${m[1]}` : `olx_${href}`;
    },
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/anuncio/') && !href.includes('olx.com')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto || texto.length < 5) return null;

      const url = href.startsWith('http') ? href : `https://www.olx.com.br${href}`;
      const lines = dividirLinhas(texto);

      let titulo = lines[0] || 'Anúncio OLX';
      try {
        const titleEl = await card.$('h2, h3');
        if (titleEl) titulo = limparTexto(await titleEl.innerText().catch(() => titulo));
      } catch {}

      return {
        id: `olx_${href.split('/anuncio/')[1]?.split('?')[0] || href.slice(-20)}`,
        portal: 'OLX',
        titulo: titulo.slice(0, 100),
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairroDeTexto(lines),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
    parseFetch: parsearCardsOLX,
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
    idExtractor: (href) => {
      const m = href.match(/\/imovel\/([^/?]+)/);
      return m ? `zap_${m[1]}` : `zap_${href}`;
    },
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/imovel/') && !href.includes('zapimoveis')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto || texto.length < 5) return null;

      const url = href.startsWith('http') ? href : `https://www.zapimoveis.com.br${href}`;
      const lines = dividirLinhas(texto);

      let titulo = lines[0] || 'Imóvel ZAP';
      try {
        const titleEl = await card.$('h2, h3, [class*="title"]');
        if (titleEl) titulo = limparTexto(await titleEl.innerText().catch(() => titulo));
      } catch {}

      return {
        id: `zap_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`,
        portal: 'ZAP',
        titulo: titulo.slice(0, 100),
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairroDeTexto(lines),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
    parseFetch: parsearCardsZAP,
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
    idExtractor: (href) => {
      const m = href.match(/\/imovel\/([^/?]+)/);
      return m ? `vr_${m[1]}` : `vr_${href}`;
    },
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/imovel/') && !href.includes('vivareal')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto || texto.length < 5) return null;

      const url = href.startsWith('http') ? href : `https://www.vivareal.com.br${href}`;
      const lines = dividirLinhas(texto);

      let titulo = lines[0] || 'Imóvel Viva Real';
      try {
        const titleEl = await card.$('h2, h3, [class*="title"]');
        if (titleEl) titulo = limparTexto(await titleEl.innerText().catch(() => titulo));
      } catch {}

      return {
        id: `vr_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`,
        portal: 'Viva Real',
        titulo: titulo.slice(0, 100),
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairroDeTexto(lines),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
    parseFetch: parsearCardsVivaReal,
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
    idExtractor: (href) => {
      const m = href.match(/\/imovel\/([^/?]+)/);
      return m ? `iw_${m[1]}` : `iw_${href}`;
    },
    async parseCard(card: any, _page: Page): Promise<Anuncio | null> {
      const href = await card.getAttribute('href').catch(() => '') || '';
      if (!href.includes('/imovel/') && !href.includes('imovelweb')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto || texto.length < 5) return null;

      const url = href.startsWith('http') ? href : `https://www.imovelweb.com.br${href}`;
      const lines = dividirLinhas(texto);

      let titulo = lines[0] || 'Imóvel Imovelweb';
      try {
        const titleEl = await card.$('h2, h3, [class*="title"]');
        if (titleEl) titulo = limparTexto(await titleEl.innerText().catch(() => titulo));
      } catch {}

      return {
        id: `iw_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`,
        portal: 'Imovelweb',
        titulo: titulo.slice(0, 100),
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairroDeTexto(lines),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
    parseFetch: parsearCardsImovelweb,
  };
}

function makeChavesScraper(): ScraperConfig {
  return {
    nome: 'Chaves na Mão',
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
      if (!href.includes('/imovel/') && !href.includes('chavesnamao')) return null;

      const texto = limparTexto(await card.innerText().catch(() => ''));
      if (!texto || texto.length < 5) return null;

      const url = href.startsWith('http') ? href : `https://www.chavesnamao.com.br${href}`;
      const lines = dividirLinhas(texto);

      let titulo = lines[0] || 'Imóvel Chaves na Mão';
      try {
        const titleEl = await card.$('h2, h3, [class*="title"]');
        if (titleEl) titulo = limparTexto(await titleEl.innerText().catch(() => titulo));
      } catch {}

      return {
        id: `cnm_${href.split('/imovel/')[1]?.split('?')[0] || href.slice(-20)}`,
        portal: 'Chaves na Mão',
        titulo: titulo.slice(0, 100),
        preco: extrairPreco(texto),
        url,
        bairro: extrairBairroDeTexto(lines),
        quartos: extrairQuartos(texto),
        area: extrairArea(texto),
      };
    },
    parseFetch: parsearCardsChaves,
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
  const resultados: Record<string, { anuncios: Anuncio[]; erro?: string; tempoMs: number }> = {};
  const batchSize = 2; // reduzido para 2 por vez (serverless timeout)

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
