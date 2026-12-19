import { NextRequest, NextResponse } from 'next/server';
import { searchAllPortals } from '@/lib/scrapers';
import { marcarVistos, jaVisto } from '@/lib/dedup';
import { enviarAlertaTelegram } from '@/lib/telegram';
import type { SearchPayload, Anuncio } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60; // seconds — scraping precisa de mais tempo

export async function POST(request: NextRequest) {
  try {
    const payload: SearchPayload = await request.json();

    const { filtros, portais, enviarTelegram = false } = payload;

    if (!portais || portais.length === 0) {
      return NextResponse.json({ error: 'Selecione pelo menos um portal' }, { status: 400 });
    }

    // Executa busca em todos os portais selecionados
    const { anuncios, resultados } = await searchAllPortals(filtros, portais, 20);

    // Filtra apenas os que ainda não foram vistos
    const novos: Anuncio[] = [];
    const jaVistosIds: string[] = [];

    for (const anuncio of anuncios) {
      if (await jaVisto(anuncio.id)) {
        jaVistosIds.push(anuncio.id);
      } else {
        novos.push(anuncio);
      }
    }

    // Marca todos como vistos
    const todosIds = anuncios.map(a => a.id);
    await marcarVistos(todosIds);

    // Envia notificação Telegram se solicitado
    if (enviarTelegram && novos.length > 0) {
      await enviarAlertaTelegram(novos);
    }

    return NextResponse.json({
      sucesso: true,
      filtros,
      portais,
      totalEncontrados: anuncios.length,
      totalNovos: novos.length,
      totalJaVistos: jaVistosIds.length,
      novos,
      resultados,
    });
  } catch (error) {
    console.error('[API] Erro na busca:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro interno' },
      { status: 500 }
    );
  }
}
