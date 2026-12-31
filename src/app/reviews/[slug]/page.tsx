import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getAdminSession } from '@/lib/auth';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import AdBanner from '@/components/AdBanner';
import InteractiveBackground from '@/components/InteractiveBackground';
import { Star, ArrowLeft, Lightbulb, Globe, User, Film, Sparkles, Play } from 'lucide-react';
import { renderMarkdown, stripMarkdown } from '@/lib/markdown';
import { getYouTubeEmbedUrl } from '@/lib/youtube';

interface Props {
  params: Promise<{ slug: string }>;
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Dynamic SEO Metadata: "Review and Learning from movie_name"
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const [movie, session] = await Promise.all([
    prisma.movieReview.findUnique({ where: { slug } }),
    getAdminSession(),
  ]);

  if (!movie || (!movie.published && !session.authenticated)) {
    return {
      title: 'Review Not Found | AnimoView',
    };
  }

  const pageTitle = `Review and Learning from ${movie.title} (${movie.year})`;
  const cleanExcerpt = stripMarkdown(movie.synopsis).slice(0, 140);
  const pageDescription = `${movie.title} (${movie.year}) review — directed by ${movie.director}. Score: ${movie.rating}/10. ${cleanExcerpt}${cleanExcerpt.length >= 140 ? '...' : ''}`;
  const canonicalPath = `/reviews/${movie.slug}`;

  return {
    title: pageTitle,
    description: pageDescription,
    keywords: [
      `${movie.title} review`,
      `${movie.title} life lessons`,
      `${movie.title} ${movie.year}`,
      `${movie.director} movies`,
      `${movie.genre} movie review`,
      'AnimoView',
    ],
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      title: pageTitle,
      description: pageDescription,
      url: canonicalPath,
      images: [movie.backdropUrl || movie.posterUrl],
      type: 'article',
      publishedTime: movie.createdAt.toISOString(),
      modifiedTime: movie.updatedAt.toISOString(),
    },
    twitter: {
      card: 'summary_large_image',
      title: pageTitle,
      description: pageDescription,
      images: [movie.backdropUrl || movie.posterUrl],
    },
  };
}

export default async function ReviewDetailPage({ params }: Props) {
  const { slug } = await params;

  const session = await getAdminSession();
  const isAdmin = session.authenticated;

  const movie = await prisma.movieReview.findUnique({
    where: { slug },
  });

  if (!movie) {
    notFound();
  }

  // Unpublished drafts are only visible to authenticated admins
  if (!movie.published && !isAdmin) {
    notFound();
  }

  // Parse lessons safely
  let lessons: string[] = [];
  try {
    lessons = JSON.parse(movie.lifeLessons);
  } catch {
    lessons = movie.lifeLessons ? [movie.lifeLessons] : [];
  }

  const trailerEmbedUrl = getYouTubeEmbedUrl(movie.trailerUrl);
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://animoview.com').replace(/\/+$/, '');
  const reviewUrl = `${siteUrl}/reviews/${movie.slug}`;
  const cleanSynopsis = stripMarkdown(movie.synopsis);

  // Google Structured Data (JSON-LD) for Star Rating Rich Snippet
  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Review',
    url: reviewUrl,
    datePublished: movie.createdAt.toISOString(),
    dateModified: movie.updatedAt.toISOString(),
    itemReviewed: {
      '@type': 'Movie',
      name: movie.title,
      dateCreated: movie.year.toString(),
      director: {
        '@type': 'Person',
        name: movie.director,
      },
      image: movie.posterUrl,
    },
    reviewRating: {
      '@type': 'Rating',
      ratingValue: movie.rating.toString(),
      bestRating: '10',
      worstRating: '1',
    },
    author: {
      '@type': 'Organization',
      name: 'AnimoView Editorial',
    },
    publisher: {
      '@type': 'Organization',
      name: 'AnimoView',
      url: siteUrl,
    },
    description: cleanSynopsis.slice(0, 300),
    reviewBody: cleanSynopsis,
    ...(trailerEmbedUrl && {
      video: {
        '@type': 'VideoObject',
        name: `${movie.title} Official Trailer`,
        description: `Official trailer for ${movie.title}`,
        thumbnailUrl: [movie.backdropUrl || movie.posterUrl],
        embedUrl: trailerEmbedUrl,
        uploadDate: `${movie.year}-01-01T00:00:00Z`,
      },
    }),
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: siteUrl,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: movie.genre.split(',')[0].trim(),
        item: `${siteUrl}/?genre=${encodeURIComponent(movie.genre.split(',')[0].trim())}`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: movie.title,
        item: reviewUrl,
      },
    ],
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#fbfbfa] dark:bg-[#090a0f] text-zinc-900 dark:text-zinc-100 transition-colors relative overflow-x-hidden">
      {/* Inject Google Schema JSON-LD */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c'),
        }}
      />

      {/* Floating Glowing Cinema Balls with Firecracker Click Bursts 💥 */}
      <InteractiveBackground />

      {/* Admin Draft Preview Notice */}
      {!movie.published && (
        <div className="relative z-30 bg-amber-500 text-zinc-950 font-black text-xs sm:text-sm px-4 py-2.5 text-center flex items-center justify-center gap-2 shadow-md">
          <span>⚠️ DRAFT PREVIEW: This review is UNPUBLISHED and hidden from the public. Visible only to you as Admin.</span>
          <Link href="/admin" className="underline font-bold hover:text-white ml-2">
            Back to Dashboard
          </Link>
        </div>
      )}

      <div className="relative z-10 flex-1 flex flex-col">
        <Navbar />

      <main className="flex-1">
        
        {/* COMPACT CRISP CINEMATIC BACKDROP IMAGE */}
        <section className="relative w-full aspect-[21/9] min-h-[260px] sm:min-h-[320px] max-h-[360px] bg-zinc-950 overflow-hidden">
          
          {/* 100% Brightness & Zero Blur Image */}
          <img
            src={movie.backdropUrl || movie.posterUrl}
            alt={`Review and Learning from ${movie.title}`}
            className="w-full h-full object-cover object-center"
          />

          {/* Soft Bottom-Only Gradient for Text Readability */}
          <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-[#fbfbfa] dark:from-[#090a0f] via-zinc-950/70 to-transparent pointer-events-none" />

          {/* Top Back button */}
          <div className="absolute top-6 left-4 sm:left-8 z-20">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold bg-zinc-950/80 backdrop-blur-md text-zinc-200 hover:text-white border border-zinc-700/60 shadow-xl hover:scale-105 transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to All Reviews
            </Link>
          </div>

          {/* Title & Metadata Sitting at the Bottom */}
          <div className="absolute bottom-6 left-0 right-0 z-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-amber-500 text-zinc-950 shadow">
                {movie.genre}
              </span>
              <span className="flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-zinc-950/80 backdrop-blur-md text-amber-300 border border-amber-500/30">
                <Globe className="w-3.5 h-3.5" />
                {movie.language}
              </span>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-zinc-950/80 backdrop-blur-md text-zinc-200 border border-zinc-700/60">
                {movie.year}
              </span>
            </div>

            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight mb-2.5 drop-shadow-lg">
              Review and Learning from {movie.title}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-zinc-200">
              <div className="flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-500 text-zinc-950 font-black text-xs shadow-md">
                <Star className="w-4 h-4 fill-zinc-950 text-zinc-950" />
                <span>{movie.rating.toFixed(1)} / 10 Score</span>
              </div>
              <span className="font-semibold text-zinc-200 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-amber-400" />
                Directed by {movie.director}
              </span>
            </div>
          </div>
        </section>

        {/* Content Body Layout */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          
          {/* Top Banner Ad */}
          <AdBanner slot="review-top" format="horizontal" />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 mt-6 items-start">
            
            {/* Left 8 Columns: Big Review & Learnings */}
            <div className="lg:col-span-8 space-y-8">
              
              {/* Plot & Critical Review (Formatted with Markdown: Bold, Italic, Underline) */}
              <article className="p-6 sm:p-10 rounded-3xl bg-white dark:bg-[#12141e] border border-zinc-200 dark:border-zinc-800/80 shadow-sm">
                <h2 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-white mb-6 flex items-center gap-2.5 pb-4 border-b border-zinc-100 dark:border-zinc-800/80">
                  <Film className="w-6 h-6 text-amber-500" />
                  Review &amp; Cinematic Analysis
                </h2>
                <div
                  className="markdown-content text-sm sm:text-[15px] text-zinc-700 dark:text-zinc-300 leading-relaxed space-y-3"
                  dangerouslySetInnerHTML={{
                    __html: renderMarkdown(movie.synopsis),
                  }}
                />
              </article>

              {/* In-Article Mid Ad */}
              <AdBanner slot="review-mid" format="horizontal" label="Advertisement" />

              {/* Key Learnings & Takeaways Section */}
              <section className="p-6 sm:p-10 rounded-3xl bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-white/70 dark:from-amber-500/15 dark:via-zinc-900/80 dark:to-transparent border border-amber-500/30 shadow-md">
                <div className="flex items-center gap-3.5 mb-6 pb-4 border-b border-amber-500/20">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500 flex items-center justify-center text-zinc-950 shadow-lg shadow-amber-500/30">
                    <Lightbulb className="w-6 h-6 fill-zinc-950" />
                  </div>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white tracking-tight">
                      Key Learnings &amp; Takeaways
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Core wisdom extracted from {movie.title}
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  {lessons.map((lesson, idx) => (
                    <div
                      key={idx}
                      className="p-5 sm:p-6 rounded-2xl bg-white/95 dark:bg-zinc-900/90 backdrop-blur-md border border-zinc-200/80 dark:border-zinc-800 flex items-start gap-3.5 shadow-2xs hover:border-amber-500/50 transition-colors"
                    >
                      <Sparkles className="w-4 h-4 text-amber-500 flex-shrink-0 mt-1" />
                      <div
                        className="markdown-content text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200 leading-relaxed"
                        dangerouslySetInnerHTML={{
                          __html: renderMarkdown(lesson),
                        }}
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* Bottom Ad */}
              <AdBanner slot="review-bottom" format="horizontal" />

            </div>

            {/* Right 4 Columns: Sticky Sidebar with Poster, Quick Verdict, and Video Trailer */}
            <aside className="lg:col-span-4 space-y-6">
              
              {/* Movie Poster Card & Quick Verdict */}
              <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#12141e] border border-zinc-200 dark:border-zinc-800/80 shadow-md">
                <div className="rounded-2xl overflow-hidden aspect-[2/3] bg-zinc-950 mb-3 shadow-xl border border-zinc-200 dark:border-zinc-800">
                  <img
                    src={movie.posterUrl}
                    alt={movie.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <p className="text-[10px] text-zinc-400 dark:text-zinc-500 text-center mb-4 leading-tight">
                  Poster © by respective rights holders. Used under{' '}
                  <Link href="/terms#fair-use" className="underline hover:text-amber-500">
                    Fair Use &amp; Fair Dealing (Sec. 52, ICA 1957)
                  </Link>.
                </p>

                <h3 className="font-black text-xl text-zinc-900 dark:text-white text-center mb-1">
                  {movie.title}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center mb-4">
                  {movie.genre} • {movie.year}
                </p>

                {/* Score badge big */}
                <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center gap-2 mb-4">
                  <Star className="w-5 h-5 fill-amber-500 text-amber-500" />
                  <span className="text-2xl font-black text-amber-600 dark:text-amber-400">
                    {movie.rating.toFixed(1)} / 10
                  </span>
                </div>

                {/* Quick Info Grid */}
                <div className="text-xs space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 text-zinc-600 dark:text-zinc-400">
                  <div className="flex justify-between">
                    <span className="font-semibold text-zinc-400">Director</span>
                    <span className="font-bold text-zinc-900 dark:text-zinc-200">{movie.director}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-semibold text-zinc-400">Language</span>
                    <span className="font-bold text-zinc-900 dark:text-zinc-200">{movie.language}</span>
                  </div>
                </div>
              </div>

              {/* Official Movie Trailer (Right Sidebar) */}
              {trailerEmbedUrl && (
                <section className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#12141e] border border-zinc-200 dark:border-zinc-800/80 shadow-md">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-base font-black tracking-tight text-zinc-900 dark:text-white flex items-center gap-2">
                      <Play className="w-4 h-4 text-amber-500 fill-amber-500" />
                      Official Trailer
                    </h3>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30">
                      HD Preview
                    </span>
                  </div>
                  <div className="relative aspect-video rounded-2xl overflow-hidden bg-black shadow-lg border border-zinc-200 dark:border-zinc-800">
                    <iframe
                      src={trailerEmbedUrl}
                      title={`${movie.title} Official Trailer`}
                      className="w-full h-full"
                      allowFullScreen
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    />
                  </div>
                </section>
              )}

              {/* Sidebar Display Ad */}
              {process.env.NEXT_PUBLIC_ENABLE_ADS === 'true' && (
                <div className="p-4 rounded-3xl bg-white dark:bg-[#12141e] border border-zinc-200 dark:border-zinc-800/80 shadow-sm">
                  <AdBanner slot="sidebar-display" format="rectangle" />
                </div>
              )}

            </aside>

          </div>

        </div>

      </main>

        <Footer />
      </div>
    </div>
  );
}
