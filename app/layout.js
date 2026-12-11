import { Plus_Jakarta_Sans, JetBrains_Mono, Pattaya } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

const pattaya = Pattaya({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-pattaya',
  display: 'swap',
});

export const metadata = {
  title: 'Ayoub Phone — Gestion & Facturation',
  description: 'Application de facturation, scan IMEI et archivage pour Ayoub Phone.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="fr" className={`${plusJakarta.variable} ${jetbrainsMono.variable} ${pattaya.variable}`}>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
