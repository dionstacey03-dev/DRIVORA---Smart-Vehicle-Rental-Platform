import { get, put } from '@vercel/blob';
import crypto from 'node:crypto';
import { AppError, NotFoundError, ValidationError } from '../types.ts';
import { isProductionRuntime } from '../db/repository.ts';
import { logger } from './logger.ts';

export interface StoredFileResult {
  url: string;
  blobKey: string;
  storageProvider: 'vercel-blob' | 'local-preview-ref';
  isPrivate: boolean;
  contentType: string;
}

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_DOC_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

// Non-production local preview store for private KYC assets (never exposed via public URL)
const localPrivateDocs = new Map<string, { buffer: Buffer; contentType: string }>();

function matchesMagicBytes(buffer: Buffer, contentType: string): boolean {
  if (contentType === 'image/jpeg') {
    return buffer.byteLength >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (contentType === 'image/png') {
    return (
      buffer.byteLength >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (contentType === 'image/webp') {
    return (
      buffer.byteLength >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (contentType === 'application/pdf') {
    return buffer.byteLength >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

export async function uploadAssetToBlob(params: {
  filename: string;
  contentType: string;
  dataBase64: string;
  folder:
    | 'vehicles'
    | 'kyc-private'
    | 'inspections-private'
    | 'incidents-private'
    | 'compliance-private'
    | 'fines-private'
    | 'partners-private'
    | 'reviews-private';
  isPrivate: boolean;
}): Promise<StoredFileResult> {
  const { filename, contentType, dataBase64, folder, isPrivate } = params;

  const allowedSet = isPrivate ? ALLOWED_DOC_MIME : ALLOWED_IMAGE_MIME;
  if (!allowedSet.has(contentType)) {
    throw new ValidationError(`Unsupported file MIME type: ${contentType}`);
  }

  const cleanBase64 = (dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64).replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    throw new ValidationError('Invalid base64 file encoding.');
  }

  // Reject oversized encoded input before allocating the decoded buffer.
  const maxBase64Length = Math.ceil(MAX_UPLOAD_BYTES / 3) * 4;
  if (cleanBase64.length > maxBase64Length) {
    throw new ValidationError('File payload must be between 1 byte and 5 MB.');
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new ValidationError('File payload must be between 1 byte and 5 MB.');
  }

  if (!matchesMagicBytes(buffer, contentType)) {
    throw new ValidationError(
      `File header signature does not match declared MIME type (${contentType}). Upload rejected.`
    );
  }

  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64) || 'document';
  const objectPath = `${folder}/${Date.now()}-${crypto.randomBytes(8).toString('hex')}-${safeName}`;

  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (token) {
    const blob = await put(objectPath, buffer, {
      access: isPrivate ? 'private' : 'public',
      contentType,
      token,
      addRandomSuffix: true,
    });

    logger.info('blob_uploaded', {
      folder,
      isPrivate,
      sizeBytes: buffer.byteLength,
    });

    return {
      url: isPrivate ? '' : blob.url,
      blobKey: blob.pathname,
      storageProvider: 'vercel-blob',
      isPrivate,
      contentType,
    };
  }

  if (isProductionRuntime()) {
    throw new AppError(
      503,
      'STORAGE_UNCONFIGURED',
      'BLOB_READ_WRITE_TOKEN must be configured in production environment variables.'
    );
  }

  const blobKey = `local/${objectPath}`;
  if (isPrivate) {
    localPrivateDocs.set(blobKey, { buffer, contentType });
  }

  return {
    url: isPrivate ? '' : `data:${contentType};base64,${cleanBase64}`,
    blobKey,
    storageProvider: 'local-preview-ref',
    isPrivate,
    contentType,
  };
}

export async function readPrivateAssetFromBlob(blobKey: string): Promise<{
  buffer: Buffer;
  contentType: string;
}> {
  if (!blobKey) {
    throw new NotFoundError('Private document not found.');
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (token && !blobKey.startsWith('local/')) {
    const result = await get(blobKey, {
      access: 'private',
      token,
    });

    if (!result || result.statusCode !== 200 || !result.stream) {
      throw new NotFoundError('Private document could not be retrieved from storage.');
    }

    const arrayBuffer = await new Response(result.stream).arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      contentType: result.blob.contentType || 'application/octet-stream',
    };
  }

  if (isProductionRuntime()) {
    throw new AppError(
      503,
      'STORAGE_UNCONFIGURED',
      'BLOB_READ_WRITE_TOKEN must be configured to retrieve private documents in production.'
    );
  }

  const localEntry = localPrivateDocs.get(blobKey);
  if (!localEntry) {
    throw new NotFoundError('Private document was not found in local preview storage.');
  }

  return localEntry;
}
