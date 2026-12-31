import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://animoview.com';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'AnimoView | Curated Movie Reviews & Learnings',
    template: '%s | AnimoView',
  },
  description:
    'Discover curated movie reviews, critical ratings, and profound learnings on resilience, psychology, and personal growth from world cinema.',
  keywords: [
    'movie reviews',
    'learnings from movies',
    'movie philosophy',
    'animoview reviews',
    'inspirational movies',
    'film analysis',
  ],
  authors: [{ name: 'AnimoView Editorial' }],
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: siteUrl,
    siteName: 'AnimoView',
    title: 'AnimoView | Curated Movie Reviews & Learnings',
    description:
      'Discover curated movie reviews, critical ratings, and profound learnings on resilience, psychology, and personal growth from world cinema.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AnimoView | Curated Movie Reviews & Learnings',
    description:
      'Discover curated movie reviews, critical ratings, and profound learnings on resilience, psychology, and personal growth from world cinema.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col transition-colors duration-200">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
