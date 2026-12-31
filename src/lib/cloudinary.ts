import { v2 as cloudinary } from 'cloudinary';
import { prisma } from '@/lib/prisma';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

export { cloudinary };

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

/**
 * Extracts a Cloudinary public_id from a res.cloudinary.com URL.
 * Only matches URLs belonging to the configured cloud name (when set).
 */
export function extractCloudinaryPublicId(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;

  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }

  if (parsed.hostname !== 'res.cloudinary.com') return null;

  const segments = parsed.pathname.split('/').filter(Boolean);
  // Expected shape: /<cloud_name>/image/upload/[transforms.../][v123456/]<folder...>/<id>.<ext>
  if (segments.length < 4) return null;

  const cloudName = segments[0];
  const configuredCloud = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  if (configuredCloud && cloudName !== configuredCloud) return null;

  const uploadIdx = segments.indexOf('upload');
  if (uploadIdx === -1 || uploadIdx >= segments.length - 1) return null;

  // Locate version segment (e.g. v1735490000) after /upload/ to skip any delivery transforms
  let assetSegments = segments.slice(uploadIdx + 1);
  const versionIdx = assetSegments.findIndex((seg) => /^v\d+$/.test(seg));
  if (versionIdx !== -1) {
    assetSegments = assetSegments.slice(versionIdx + 1);
  }
  if (assetSegments.length === 0) return null;

  const last = assetSegments[assetSegments.length - 1];
  const withoutExt = last.replace(/\.[^.]+$/, '');
  if (!withoutExt) return null;

  assetSegments[assetSegments.length - 1] = withoutExt;
  return assetSegments.join('/');
}

/**
 * Deletes a single image from Cloudinary by URL.
 * Swallows errors after logging so DB operations still succeed cleanly.
 */
export async function deleteCloudinaryImage(url: string | null | undefined): Promise<void> {
  if (!isCloudinaryConfigured()) return;

  const publicId = extractCloudinaryPublicId(url);
  if (!publicId) return;

  try {
    await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });
  } catch (error) {
    console.error(`Failed to delete Cloudinary image (${publicId}):`, error);
  }
}

/**
 * Deletes any Cloudinary URLs from `candidateUrls` that are no longer referenced
 * by `stillInUseUrls` or by any remaining movieReview row in the database.
 */
export async function cleanupOrphanedCloudinaryImages(
  candidateUrls: Array<string | null | undefined>,
  stillInUseUrls: Array<string | null | undefined> = []
): Promise<void> {
  if (!isCloudinaryConfigured()) return;

  const inUseSet = new Set(stillInUseUrls.filter((u): u is string => Boolean(u && u.trim())));
  const toCheck = Array.from(
    new Set(
      candidateUrls
        .filter((u): u is string => Boolean(u && u.trim()))
        .filter((u) => !inUseSet.has(u) && Boolean(extractCloudinaryPublicId(u)))
    )
  );

  if (toCheck.length === 0) return;

  await Promise.allSettled(
    toCheck.map(async (url) => {
      const refCount = await prisma.movieReview.count({
        where: {
          OR: [{ posterUrl: url }, { backdropUrl: url }],
        },
      });
      if (refCount === 0) {
        await deleteCloudinaryImage(url);
      }
    })
  );
}
