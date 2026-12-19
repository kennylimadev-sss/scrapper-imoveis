/**
 * Deduplicação de anúncios usando Vercel KV (Redis).
 * Evita notificar o mesmo anúncio mais de uma vez.
 */

import { kv } from '@vercel/kv';

const PREFIX = 'crawler:visto:';
const TTL_SECONDS = 60 * 60 * 24 * 30; // 30 dias

export async function jaVisto(id: string): Promise<boolean> {
  try {
    const val = await kv.get<string>(PREFIX + id);
    return val === '1';
  } catch {
    // Se KV não estiver disponível (desenvolvimento local), não deduplica
    return false;
  }
}

export async function marcarVisto(id: string): Promise<void> {
  try {
    await kv.set(PREFIX + id, '1', { ex: TTL_SECONDS });
  } catch {
    // Silencioso em dev
  }
}

export async function marcarVistos(ids: string[]): Promise<void> {
  try {
    const pipeline = (kv as any).pipeline?.();
    if (pipeline) {
      for (const id of ids) {
        pipeline.set(PREFIX + id, '1', { ex: TTL_SECONDS });
      }
      await pipeline.exec();
    } else {
      // Fallback: set um por um
      await Promise.all(ids.map(id => kv.set(PREFIX + id, '1', { ex: TTL_SECONDS })));
    }
  } catch {
    // Silencioso em dev
  }
}
