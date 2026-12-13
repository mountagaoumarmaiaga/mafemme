import type { Metadata, Viewport } from 'next';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import '@fontsource/great-vibes/400.css';
import '@fontsource/jost/400.css';
import '@fontsource/jost/500.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pour toi',
  description: "Une surprise, rien que pour toi.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#05040a',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className="is-locked" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
