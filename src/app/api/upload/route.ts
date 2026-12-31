import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { UploadApiResponse } from 'cloudinary';
import { validateAdminApiRequest, setAdminCookie } from '@/lib/auth';
import { cloudinary, isCloudinaryConfigured } from '@/lib/cloudinary';

type ImageTarget = 'poster' | 'backdrop';

const IMAGE_LIMITS: Record<ImageTarget, { width: number; height: number }> = {
  poster: { width: 600, height: 900 },
  backdrop: { width: 1280, height: 720 },
};

/**
 * Uploads a buffer directly to Cloudinary using upload_stream,
 * resizing down (never upscaling) and compressing to WebP before storing.
 */
function uploadToCloudinary(
  buffer: Buffer,
  publicId: string,
  target: ImageTarget | null
): Promise<UploadApiResponse> {
  const limits = target ? IMAGE_LIMITS[target] : { width: 1280, height: 1280 };

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: 'animoview/reviews',
        public_id: publicId,
        resource_type: 'image',
        format: 'webp',
        transformation: [
          {
            width: limits.width,
            height: limits.height,
            crop: 'limit',
            quality: 'auto:good',
          },
        ],
      },
      (error, result) => {
        if (error || !result) {
          reject(error || new Error('Cloudinary upload returned no result'));
        } else {
          resolve(result);
        }
      }
    );
    uploadStream.end(buffer);
  });
}

/**
 * Validates actual image magic bytes so spoofed extensions / Content-Type headers are rejected.
 */
function hasValidImageSignature(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return true;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return true;
  }

  // WebP: "RIFF"...."WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }

  // AVIF (ISO BMFF): bytes 4-7 == "ftyp", brand in {"avif", "avis", "mif1", "msf1"}
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1' || brand === 'msf1') {
      return true;
    }
  }

  return false;
}

export async function POST(request: NextRequest) {
  const auth = await validateAdminApiRequest(request);
  if (!auth.authorized) {
    return auth.errorResponse;
  }

  try {
    const data = await request.formData();
    const file: File | null = data.get('file') as unknown as File;
    const rawTarget = data.get('target');
    const target: ImageTarget | null =
      rawTarget === 'poster' || rawTarget === 'backdrop' ? rawTarget : null;

    if (!file) {
      return NextResponse.json({ error: 'No file received' }, { status: 400 });
    }

    // 1. File size limit: 10MB max
    const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'File size exceeds maximum allowed limit of 10MB' },
        { status: 400 }
      );
    }

    // 2. Strict file extension & MIME type whitelist (Images only)
    const ext = path.extname(file.name).toLowerCase();
    const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);
    const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

    if (!ALLOWED_EXTENSIONS.has(ext) || (file.type && !ALLOWED_MIME_TYPES.has(file.type.toLowerCase()))) {
      return NextResponse.json(
        { error: 'Invalid file type. Only JPEG, PNG, WebP, and AVIF images are allowed.' },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // 3. Verify actual file magic bytes match a supported image format
    if (!hasValidImageSignature(buffer)) {
      return NextResponse.json(
        { error: 'Invalid image file content. File does not match JPEG, PNG, WebP, or AVIF format.' },
        { status: 400 }
      );
    }

    // Clean sanitized filename / public_id
    const randomSuffix = crypto.randomUUID().slice(0, 8);
    const cleanId = `${Date.now()}-${randomSuffix}`;
    const cleanFilename = `${cleanId}${ext}`;

    let publicUrl = '';

    // If Cloudinary credentials are configured, upload to Cloudinary CDN
    if (isCloudinaryConfigured()) {
      const uploadResult = await uploadToCloudinary(buffer, cleanId, target);
      publicUrl = uploadResult.secure_url;
    } else if (process.env.NODE_ENV === 'production') {
      console.error('Upload error: Cloudinary credentials are missing in production.');
      return NextResponse.json(
        { error: 'Image storage is not configured on this server.' },
        { status: 500 }
      );
    } else {
      // Fallback to local public/uploads only in local development
      const uploadDir = path.join(process.cwd(), 'public', 'uploads');
      await mkdir(uploadDir, { recursive: true });
      const filePath = path.join(uploadDir, cleanFilename);
      await writeFile(filePath, buffer);
      publicUrl = `/uploads/${cleanFilename}`;
    }

    const response = NextResponse.json({ url: publicUrl });
    // Slide 40-minute window forward
    setAdminCookie(response, auth.refreshedToken);
    return response;
  } catch (error) {
    console.error('Upload error:', error);
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}
