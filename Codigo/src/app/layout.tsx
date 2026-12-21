import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { COPY } from '@/config/copy';
import './globals.css';

export const metadata: Metadata = {
  title: COPY.app.name,
  description: COPY.app.tagline,
  manifest: '/manifest.json',
  icons: {
    icon: '/icons/icon.svg',
    apple: '/icons/icon-180.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'GYM',
  },
};

export const viewport: Viewport = {
  themeColor: '#09090B',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-dvh bg-[var(--bg)] text-[var(--text)] antialiased transition-colors duration-300">
        {children}
      </body>
    </html>
  );
}
