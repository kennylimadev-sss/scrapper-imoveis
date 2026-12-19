# 🏠 Crawler de Imóveis

Painel web que vasculha os principais portais de imóveis brasileiros (OLX, ZAP, Viva Real, Imovelweb, Chaves na Mão) e exibe os resultados com filtros dinâmicos. Alertas no Telegram para imóveis novos.

## Funcionalidades

- **Painel web** com formulário de busca completo
- **5 portais** suportados, cada um com scraper dedicado
- **Busca dinâmica** — URLs construídas a partir dos filtros (tipo, bairro, preço, quartos, área)
- **Dedup inteligente** — não notifica o mesmo anúncio duas vezes
- **Notificações Telegram** com link direto para o anúncio
- **Deploy automático** na Vercel (conecta o GitHub e pronto)

## Arquitetura

```
┌─────────────┐     POST /api/search      ┌──────────────────┐
│  Frontend   │ ────────────────────────► │  API Route       │
│  (Painel)   │                            │  (Next.js)       │
│  Next.js    │ ◄──────────────────────── │                  │
│  + Tailwind │     JSON com resultados   │  Playwright      │
└─────────────┘                            │  (scrapers)      │
                                           │                  │
                                           │  Vercel KV       │
                                           │  (dedup)         │
                                           │                  │
                                           │  Telegram Bot    │
                                           └──────────────────┘
```

## Setup Local

### 1. Pré-requisitos

- Node.js >= 18
- npm >= 9

### 2. Instale as dependências

```bash
cd crawler-imoveis
npm install
npx playwright install chromium
```

### 3. Configure variáveis de ambiente

Copie o `.env.example` para `.env.local` e preencha:

```env
TELEGRAM_BOT_TOKEN=123456:ABC-DEF...
TELEGRAM_CHAT_ID=987654321
```

**Como criar o bot no Telegram:**
1. Abra o Telegram, busque **@BotFather**
2. Envie `/newbot` e siga as instruções
3. Guarde o **token** retornado
4. Para descobrir seu `chat_id`: envie uma msg para o bot e acesse
   `https://api.telegram.org/bot<SEU_TOKEN>/getUpdates`

### 4. Rode o projeto

```bash
npm run dev
```

Acesse `http://localhost:3000`

## Deploy na Vercel

### 1. Suba para o GitHub

```bash
git init
git add .
git commit -m "feat: crawler de imóveis com painel web"
git remote add origin https://github.com/SEU_USUARIO/crawler-imoveis.git
git push -u origin main
```

### 2. Conecte na Vercel

1. Acesse [vercel.com/new](https://vercel.com/new)
2. Importe o repositório
3. A Vercel detecta automaticamente Next.js

### 3. Configure variáveis de ambiente

Na Vercel Dashboard → Settings → Environment Variables:

```
TELEGRAM_BOT_TOKEN = <seu token>
TELEGRAM_CHAT_ID    = <seu chat id>
```

### 4. Adicione Vercel KV (para dedup)

1. Na Dashboard do projeto → Storage → Create Database → KV
2. Escolha o plano Hobby (gratuito)
3. A Vercel injeta automaticamente `KV_REST_API_URL` e `KV_REST_API_TOKEN`
4. Não precisa configurar nada no código — já funciona

### 5. Ajuste o timeout (importante!)

No arquivo `vercel.json`:

```json
{
  "functions": {
    "app/api/search/route.ts": {
      "maxDuration": 30
    }
  },
  "buildCommand": "npx playwright install chromium && next build"
}
```

> **Nota:** `maxDuration: 30` precisa de plano **Pro** (US$20/mês). No plano Hobby o limite é 10s, que pode ser pouco para varrer 5 portais.

### 6. Deploy

A Vercel faz o deploy automaticamente a cada push no GitHub.

## Estrutura do projeto

```
crawler-imoveis/
├── app/
│   ├── layout.tsx              # Layout raiz
│   ├── page.tsx                # Página principal
│   ├── globals.css             # Estilos globais + Tailwind
│   └── api/search/route.ts     # API: executa a busca nos portais
├── components/
│   ├── SearchPanel.tsx         # Formulário de filtros + seleção de portais
│   └── ResultsList.tsx         # Exibição dos resultados agrupados por portal
├── lib/
│   ├── types.ts                # Tipos TypeScript
│   ├── urls.ts                 # Constrói URLs de busca dinamicamente
│   ├── scrapers.ts             # Scrapers de cada portal (Playwright)
│   ├── dedup.ts                # Dedup via Vercel KV
│   └── telegram.ts             # Envio de alertas no Telegram
├── package.json
├── tsconfig.json
├── next.config.js
├── vercel.json
├── tailwind.config.js
├── postcss.config.js
├── .env.example
└── README.md
```

## Como funciona cada parte

### URL dinâmica

Os filtros do usuário são convertidos em parâmetros de URL específicos de cada portal:

```
Filtros: apartamento, São Paulo, Pinheiros, R$ 300k-600k, 2 quartos

→ OLX:     https://www.olx.com.br/imoveis/venda/apartamento/estado-sp?pe=600000&ps=300000&bed=2&q=pinheiros
→ ZAP:     https://www.zapimoveis.com.br/venda/apartamento/sao-paulo?precoMaximo=600000&precoMinimo=300000&quartos=2&bairro=pinheiros
→ VivaReal: https://www.vivareal.com.br/venda/apartamento/sao-paulo-sp?precoMaximo=600000&precoMinimo=300000&quartos=2&bairro=pinheiros
```

### Scrapers

Cada scraper:
1. Recebe os filtros → constrói a URL
2. Abre a página com Playwright (headless)
3. Espera os cards de anúncio carregarem
4. Extrai título, preço, bairro, quartos, área e link de cada card
5. Retorna lista padronizada

### Dedup

Usa Vercel KV (Redis) para guardar IDs de anúncios já vistos com TTL de 30 dias. Anúncios repetidos são ignorados.

### Notificação

Quando há anúncios novos, envia mensagem formatada no Telegram com título, preço, bairro e link direto.

## Limitações e considerações

- **Timeout na Vercel:** scraping de múltiplos portais pode exceder o limite de tempo do serverless function. Ajuste `maxDuration` no `vercel.json` conforme seu plano.
- **Anti-bot:** portais podem bloquear IPs com muito scraping. Use intervalos razoáveis.
- **Mudança de layout:** se o portal alterar o HTML, os seletores CSS podem quebrar. A estrutura com fallbacks ajuda a mitigar.
- **API oficial do ZAP:** se o corretor for cadastrado, a [API oficial](https://developers.zapimoveis.com.br/) é mais confiável que scraping.

## Próximos passos

- [ ] Painel de histórico de buscas realizadas
- [ ] Filtros salvos (o usuário salva buscas frequentes)
- [ ] Exportar resultados para CSV/Excel
- [ ] Suporte a aluguel + venda
- [ ] Modo agendado (busca automática de X em X horas)
- [ ] Notificação por WhatsApp além do Telegram
- [ ] API oficial do ZAP Imóveis
