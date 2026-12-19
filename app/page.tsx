import SearchPanel from '@/components/SearchPanel';
import ResultsList from '@/components/ResultsList';

export default function Home() {
  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="bg-slate-900 text-white px-6 py-5">
        <div className="max-w-5xl mx-auto flex items-center gap-3">
          <span className="text-3xl">🏠</span>
          <div>
            <h1 className="text-xl font-bold">Crawler de Imóveis</h1>
            <p className="text-slate-400 text-sm">
              Busca automática nos portais — OLX, ZAP, Viva Real, Imovelweb, Chaves na Mão
            </p>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-5xl mx-auto px-4 py-8 space-y-8">
        <SearchPanel />
        <ResultsList />
      </main>

      {/* Footer */}
      <footer className="text-center text-slate-400 text-sm py-8">
        Automatize sua busca por imóveis. Powered by Playwright + Next.js.
      </footer>
    </div>
  );
}
