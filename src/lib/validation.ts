export interface ValidatedMoviePayload {
  title: string;
  slug: string;
  year: number;
  genre: string;
  language: string;
  director: string;
  rating: number;
  posterUrl: string;
  backdropUrl: string;
  trailerUrl: string | null;
  synopsis: string;
  lifeLessons: string;
  featured: boolean;
  published: boolean;
}

/**
 * Validates that an image URL is either a relative /uploads/ path or an http(s) URL.
 */
export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Validates and normalizes a movie review create/update payload.
 */
export function validateMoviePayload(
  body: Record<string, unknown>
): { valid: true; data: ValidatedMoviePayload } | { valid: false; error: string } {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
  const genre = typeof body.genre === 'string' ? body.genre.trim() : '';
  const language = typeof body.language === 'string' && body.language.trim() ? body.language.trim() : 'English';
  const director = typeof body.director === 'string' ? body.director.trim() : '';
  const posterUrl = typeof body.posterUrl === 'string' ? body.posterUrl.trim() : '';
  const backdropUrlRaw = typeof body.backdropUrl === 'string' ? body.backdropUrl.trim() : '';
  const backdropUrl = backdropUrlRaw || posterUrl;
  const trailerUrl =
    typeof body.trailerUrl === 'string' && body.trailerUrl.trim() ? body.trailerUrl.trim() : null;
  const synopsis = typeof body.synopsis === 'string' ? body.synopsis.trim() : '';
  const lifeLessons = typeof body.lifeLessons === 'string' ? body.lifeLessons : '[]';

  const year = Number(body.year);
  const rating = Number(body.rating);

  if (!title || !slug || !genre || !director || !synopsis) {
    return { valid: false, error: 'Title, slug, genre, director, and synopsis are required.' };
  }

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return { valid: false, error: 'Slug must contain only lowercase letters, numbers, and hyphens.' };
  }

  if (!Number.isInteger(year) || year < 1888 || year > 2100) {
    return { valid: false, error: 'Year must be a valid integer between 1888 and 2100.' };
  }

  if (!Number.isFinite(rating) || rating < 1 || rating > 10) {
    return { valid: false, error: 'Rating must be between 1.0 and 10.0.' };
  }

  if (!isSafeMediaUrl(posterUrl) || !isSafeMediaUrl(backdropUrl)) {
    return { valid: false, error: 'Poster and backdrop URLs must be valid http(s) or relative paths.' };
  }

  if (trailerUrl && !isSafeMediaUrl(trailerUrl)) {
    return { valid: false, error: 'Trailer URL must be a valid http(s) URL.' };
  }

  return {
    valid: true,
    data: {
      title,
      slug,
      year,
      genre,
      language,
      director,
      rating,
      posterUrl,
      backdropUrl,
      trailerUrl,
      synopsis,
      lifeLessons,
      featured: Boolean(body.featured),
      published: Boolean(body.published),
    },
  };
}
