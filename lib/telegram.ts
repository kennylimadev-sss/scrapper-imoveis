/**
 * Envia alertas de anúncios novos via Telegram Bot.
 */

const TELEGRAM_API = 'https://api.telegram.org/bot';

interface Anuncio {
  id: string;
  portal: string;
  titulo: string;
  preco: number | null;
  url: string;
  bairro: string;
  quartos: number | null;
  area: number | null;
}

function getTelegramConfig() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return null;
  }
  return { token, chatId };
}

function formatarPreco(preco: number | null): string {
  if (!preco) return 'Não informado';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(preco);
}

function formatarBlocoAnuncio(a: Anuncio): string {
  const quartosStr = a.quartos ? `${a.quartos} quarto(s)` : '';
  const areaStr = a.area ? `${a.area} m²` : '';
  const detalhes = [quartosStr, areaStr].filter(Boolean).join(' | ');

  return (
    `📌 <b>${escapeHtml(a.titulo)}</b>\n` +
    `💰 ${formatarPreco(a.preco)}\n` +
    `📍 ${escapeHtml(a.bairro)}\n` +
    `${detalhes ? detalhes + '\n' : ''}` +
    `🏢 <a href="${escapeHtml(a.url)}">Ver anúncio (${a.portal})</a>\n` +
    `──────────────────`
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function enviarAlertaTelegram(anuncios: Anuncio[]): Promise<boolean> {
  const config = getTelegramConfig();
  if (!config || anuncios.length === 0) return true;

  const { token, chatId } = config;
  const baseUrl = `${TELEGRAM_API}${token}`;

  // Telegram limita 4096 chars por mensagem
  const mensagens: string[] = [];
  let blocoAtual = '🏠 <b>Novos anúncios encontrados!</b>\n\n';

  for (const anuncio of anuncios) {
    const bloco = formatarBlocoAnuncio(anuncio) + '\n\n';

    if (blocoAtual.length + bloco.length > 4000) {
      mensagens.push(blocoAtual);
      blocoAtual = bloco;
    } else {
      blocoAtual += bloco;
    }
  }
  if (blocoAtual.trim()) {
    mensagens.push(blocoAtual);
  }

  let sucesso = true;
  for (const msg of mensagens) {
    try {
      const resp = await fetch(`${baseUrl}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: msg,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      });

      if (!resp.ok) {
        const err = await resp.text();
        console.error(`[Telegram] Erro ${resp.status}: ${err}`);
        sucesso = false;
      }
    } catch (err) {
      console.error('[Telegram] Falha ao enviar:', err);
      sucesso = false;
    }
  }

  return sucesso;
}
