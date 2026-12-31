import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateAdminApiRequest, setAdminCookie } from '@/lib/auth';
import { validateMoviePayload } from '@/lib/validation';
import { cleanupOrphanedCloudinaryImages } from '@/lib/cloudinary';

// Update existing movie review
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await validateAdminApiRequest(request);
  if (!auth.authorized) {
    return auth.errorResponse;
  }

  const { id } = await params;
  const numericId = parseInt(id, 10);
  if (isNaN(numericId) || numericId <= 0) {
    return NextResponse.json({ error: 'Invalid movie ID' }, { status: 400 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const validation = validateMoviePayload(body);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const existing = await prisma.movieReview.findUnique({
      where: { id: numericId },
      select: { posterUrl: true, backdropUrl: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Movie review not found' }, { status: 404 });
    }

    const movie = await prisma.movieReview.update({
      where: { id: numericId },
      data: validation.data,
    });

    await cleanupOrphanedCloudinaryImages(
      [existing.posterUrl, existing.backdropUrl],
      [movie.posterUrl, movie.backdropUrl]
    );

    const response = NextResponse.json({ success: true, movie });
    setAdminCookie(response, auth.refreshedToken);
    return response;
  } catch (error: unknown) {
    const err = error as { code?: string };
    if (err?.code === 'P2025') {
      return NextResponse.json({ error: 'Movie review not found' }, { status: 404 });
    }
    if (err?.code === 'P2002') {
      return NextResponse.json(
        { error: 'A review with this URL slug already exists. Please choose a unique slug.' },
        { status: 400 }
      );
    }
    console.error('Update movie error:', error);
    return NextResponse.json({ error: 'Failed to update review' }, { status: 500 });
  }
}

// Delete movie review
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await validateAdminApiRequest(request);
  if (!auth.authorized) {
    return auth.errorResponse;
  }

  const { id } = await params;
  const numericId = parseInt(id, 10);
  if (isNaN(numericId) || numericId <= 0) {
    return NextResponse.json({ error: 'Invalid movie ID' }, { status: 400 });
  }

  try {
    const deleted = await prisma.movieReview.delete({
      where: { id: numericId },
      select: { posterUrl: true, backdropUrl: true },
    });

    await cleanupOrphanedCloudinaryImages([deleted.posterUrl, deleted.backdropUrl]);

    const response = NextResponse.json({ success: true });
    setAdminCookie(response, auth.refreshedToken);
    return response;
  } catch (error: unknown) {
    const err = error as { code?: string };
    if (err?.code === 'P2025') {
      return NextResponse.json({ error: 'Movie review not found' }, { status: 404 });
    }
    console.error('Delete movie error:', error);
    return NextResponse.json({ error: 'Failed to delete' }, { status: 500 });
  }
}
