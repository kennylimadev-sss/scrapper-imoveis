/**
 * Gerenciador de browser com suporte a Browserless (CDP) como fallback.
 *
 * Uso no Vercel:
 *   - Defina BROWSERLESS_TOKEN no Vercel Dashboard > Settings > Environment Variables
 *   - O scraper conectará via CDP ao Browserless ao invés de usar Chromium local
 *
 * Uso local:
 *   - Sem variável configurada, usa chromium.launch() normalmente
 */

import { chromium, type Browser, type Page } from 'playwright';

let browserlessToken: string | undefined;

export function isBrowserlessMode(): boolean {
  if (!browserlessToken) {
    browserlessToken = process.env.BROWSERLESS_TOKEN;
  }
  return !!browserlessToken;
}

export async function abrirBrowser(): Promise<{ browser: Browser; page: Page } | null> {
  const inicio = Date.now();

  // Modo 1: Browserless CDP (para Vercel/production)
  if (isBrowserlessMode()) {
    console.log('[Browser] Usando Browserless CDP...');
    try {
      const browser = await chromium.connectOverCDP(
        `wss://chrome.browserless.io?token=${browserlessToken}`
      );

      const context = browser.contexts()[0];
      const page = context
        ? await context.newPage()
        : await browser.newPage();

      await page.setExtraHTTPHeaders({
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      });

      await page.setViewportSize({ width: 1920, height: 1080 });

      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
        Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
        Object.defineProperty(navigator, 'languages', { get: () => ['pt-BR', 'pt', 'en'] });
        (window as any).chrome = { runtime: {} };
      });

      console.log(`[Browser] Browserless OK em ${Date.now() - inicio}ms`);
      return { browser, page };
    } catch (err) {
      console.error('[Browser] Browserless falhou:', (err as Error).message);
      // Fallback: tenta local
    }
  }

  // Modo 2: Chromium local (desenvolvimento)
  console.log('[Browser] Usando Chromium local...');
  try {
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
        '--disable-infobars',
        '--remote-debugging-port=0',
      ],
    });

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
    console.log(`[Browser] Chromium OK em ${Date.now() - inicio}ms`);
    return { browser, page };
  } catch (err) {
    console.error('[Browser] Chromium falhou:', (err as Error).message);
    return null;
  }
}
