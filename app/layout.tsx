import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Crawler de Imóveis',
  description: 'Busca automática de imóveis nos principais portais brasileiros',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body className="bg-slate-50 text-slate-900 min-h-screen">
        {children}
      </body>
    </html>
  );
}
