import { NextResponse } from 'next/server';
import { chromium } from 'playwright';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET() {
  const inicio = Date.now();
  const diagnostico: any = {
    timestamp: new Date().toISOString(),
    steps: [],
  };

  // Step 1: Check if playwright is loaded
  diagnostico.steps.push({ step: 'playwright_loaded', ok: !!chromium, ms: Date.now() - inicio });

  try {
    // Step 2: Launch browser
    const launchStart = Date.now();
    const browser = await chromium.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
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
      ],
    });
    diagnostico.steps.push({ step: 'browser_launched', ok: true, ms: Date.now() - launchStart });

    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    });
    diagnostico.steps.push({ step: 'context_created', ok: true, ms: Date.now() - launchStart });

    const page = await context.newPage();
    diagnostico.steps.push({ step: 'page_created', ok: true, ms: Date.now() - launchStart });

    // Step 3: Navigate to a simple page
    const navStart = Date.now();
    await page.goto('https://example.com', { waitUntil: 'domcontentloaded', timeout: 15000 });
    diagnostico.steps.push({ step: 'navigation_ok', ok: true, ms: Date.now() - navStart });

    const title = await page.title();
    const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 200)).catch(() => '');
    diagnostico.steps.push({ step: 'page_content', ok: !!title, ms: Date.now() - launchStart });
    diagnostico.pageTitle = title;
    diagnostico.bodyPreview = bodyText;

    await browser.close();
    diagnostico.steps.push({ step: 'browser_closed', ok: true, ms: Date.now() - launchStart });
    diagnostico.totalMs = Date.now() - inicio;
    diagnostico.sucesso = true;

  } catch (err) {
    diagnostico.steps.push({ step: 'erro', ok: false, message: (err as Error).message, ms: Date.now() - inicio });
    diagnostico.sucesso = false;
    diagnostico.erro = (err as Error).message;
    diagnostico.stack = (err as Error).stack;
  }

  return NextResponse.json(diagnostico);
}
