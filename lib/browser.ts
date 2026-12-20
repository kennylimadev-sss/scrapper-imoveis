/**
 * Gerenciador de browser com suporte a Browserless (CDP) para Vercel.
 *
 * No Vercel: define BROWSERLESS_TOKEN para usar Browserless via CDP.
 * Local: sem token, usa chromium.launch() normalmente.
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

  // Modo Browserless (Vercel/production)
  if (isBrowserlessMode()) {
    console.log('[Browser] Conectando ao Browserless CDP...');
    try {
      // Usa endpoint genérico (smart proxy) ao invés de produção fixa
      // Isso rotaciona IPs e ajuda a bypassar Cloudflare
      const browser = await chromium.connectOverCDP(
        'wss://chrome.browserless.io?token=' + browserlessToken
      );

      const ctx = browser.contexts()[0];
      const page = ctx ? await ctx.newPage() : await browser.newPage();

      // User-agent realista para evitar detecção
      await page.setExtraHTTPHeaders({
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
      });
      await page.setViewportSize({ width: 1920, height: 1080 });

      await page.addInitScript(() => {
        // Remove webdriver flag
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
        // Plugins falsos
        Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
        // Linguagens
        Object.defineProperty(navigator, 'languages', { get: () => ['pt-BR', 'pt', 'en'] });
        // Chrome runtime
        (window as any).chrome = { runtime: {} };
        // Permissions
        const originalQuery = window.navigator.permissions.query;
        window.navigator.permissions.query = (parameters: any) => (
          parameters.name === 'notifications' ?
            Promise.resolve({ state: Notification.permission }) :
            originalQuery(parameters)
        );
      });

      console.log(`[Browser] Browserless conectado em ${Date.now() - inicio}ms`);
      return { browser, page };
    } catch (err) {
      console.error(`[Browser] Browserless ERRO após ${Date.now() - inicio}ms:`, (err as Error).message);
      console.error(`[Browser] Stack:`, (err as Error).stack);
      return null;
    }
  }

  // Modo local (desenvolvimento)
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
    console.error(`[Browser] Chromium ERRO após ${Date.now() - inicio}ms:`, (err as Error).message);
    return null;
  }
}
// trigger deploy
