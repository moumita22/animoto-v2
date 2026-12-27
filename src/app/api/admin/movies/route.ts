import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateAdminApiRequest, setAdminCookie } from '@/lib/auth';
import { validateMoviePayload } from '@/lib/validation';

export async function POST(request: NextRequest) {
  const auth = await validateAdminApiRequest(request);
  if (!auth.authorized) {
    return auth.errorResponse;
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const validation = validateMoviePayload(body);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const data = validation.data;

    // Check if slug is already taken
    const existing = await prisma.movieReview.findUnique({
      where: { slug: data.slug },
    });
    if (existing) {
      return NextResponse.json(
        { error: 'A review with this URL slug already exists. Please choose a unique slug.' },
        { status: 400 }
      );
    }

    const movie = await prisma.movieReview.create({ data });

    const response = NextResponse.json({ success: true, movie });
    setAdminCookie(response, auth.refreshedToken);
    return response;
  } catch (error: unknown) {
    console.error('Create movie error:', error);
    return NextResponse.json({ error: 'Failed to create movie review' }, { status: 500 });
  }
}
