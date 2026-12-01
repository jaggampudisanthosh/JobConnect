import crypto from 'node:crypto';
import path from 'node:path';
import { env } from '../config/env.js';
import {
  ALLOWED_CERTIFICATION_MIME_TYPES,
  ALLOWED_COMPANY_LOGO_MIME_TYPES,
  ALLOWED_PROJECT_IMAGE_MIME_TYPES,
  ALLOWED_UPLOAD_RESUME_MIME_TYPES,
  ALLOWED_VERIFICATION_DOC_MIME_TYPES,
  MAX_MEDIA_BYTES,
} from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';

const MIME_TO_EXTENSIONS = Object.freeze({
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
});

const isPdfBuffer = (buf) =>
  buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';

const isDocxBuffer = (buf) => {
  if (buf.length < 4) return false;
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  if (!isZip) return false;
  // Inspect entry names inside uncompressed/central-directory metadata for OpenXML markers
  const ascii = buf.toString('latin1');
  return ascii.includes('[Content_Types].xml') || ascii.includes('word/');
};

const isJpegBuffer = (buf) =>
  buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;

const isPngBuffer = (buf) =>
  buf.length >= 8 &&
  buf[0] === 0x89 &&
  buf[1] === 0x50 &&
  buf[2] === 0x4e &&
  buf[3] === 0x47 &&
  buf[4] === 0x0d &&
  buf[5] === 0x0a &&
  buf[6] === 0x1a &&
  buf[7] === 0x0a;

const isWebpBuffer = (buf) =>
  buf.length >= 12 &&
  buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
  buf.subarray(8, 12).toString('ascii') === 'WEBP';

const MAGIC_VALIDATORS = Object.freeze({
  'application/pdf': isPdfBuffer,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': isDocxBuffer,
  'image/jpeg': isJpegBuffer,
  'image/png': isPngBuffer,
  'image/webp': isWebpBuffer,
});

export const MEDIA_PRESETS = Object.freeze({
  RESUME: {
    label: 'Resume',
    allowedMimeTypes: ALLOWED_UPLOAD_RESUME_MIME_TYPES,
    maxBytes: MAX_MEDIA_BYTES,
    hint: 'PDF or DOCX up to 5 MB',
  },
  PROJECT_IMAGE: {
    label: 'Project image',
    allowedMimeTypes: ALLOWED_PROJECT_IMAGE_MIME_TYPES,
    maxBytes: MAX_MEDIA_BYTES,
    hint: 'JPG, JPEG, PNG, or WEBP up to 5 MB',
  },
  CERTIFICATION: {
    label: 'Certification document',
    allowedMimeTypes: ALLOWED_CERTIFICATION_MIME_TYPES,
    maxBytes: MAX_MEDIA_BYTES,
    hint: 'PDF, JPG, JPEG, or PNG up to 5 MB',
  },
  COMPANY_LOGO: {
    label: 'Company logo',
    allowedMimeTypes: ALLOWED_COMPANY_LOGO_MIME_TYPES,
    maxBytes: MAX_MEDIA_BYTES,
    hint: 'JPG, JPEG, PNG, or WEBP up to 5 MB',
  },
  VERIFICATION_DOCUMENT: {
    label: 'Verification document',
    allowedMimeTypes: ALLOWED_VERIFICATION_DOC_MIME_TYPES,
    maxBytes: MAX_MEDIA_BYTES,
    hint: 'PDF, JPG, JPEG, or PNG up to 5 MB',
  },
});

export const sanitizeOriginalFilename = (rawName) => {
  const value = String(rawName || '').trim();
  if (!value || value.includes('\0')) {
    throw new AppError('Invalid file name.', 400, 'INVALID_FILENAME');
  }
  if (value.includes('..') || /[\\/]/.test(value)) {
    throw new AppError(
      'File name must not contain path traversal or directory separators.',
      400,
      'INVALID_FILENAME',
    );
  }
  const base = path.basename(value);
  const ext = path.extname(base).toLowerCase();
  const stem = path
    .basename(base, ext)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  if (!ext) {
    throw new AppError('Uploaded file must include a valid file extension.', 400, 'INVALID_FILE_EXTENSION');
  }

  return {
    fileName: `${stem || 'document'}${ext}`.slice(0, 140),
    extension: ext,
  };
};

export const validateUploadedFile = (file, presetKey) => {
  const preset = MEDIA_PRESETS[presetKey];
  if (!preset) {
    throw new AppError(`Unknown media preset: ${presetKey}`, 500, 'INTERNAL_ERROR');
  }

  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new AppError(`No ${preset.label.toLowerCase()} file provided.`, 400, 'FILE_REQUIRED');
  }

  if (file.buffer.length > preset.maxBytes) {
    throw new AppError(
      `${preset.label} exceeds the ${Math.round(preset.maxBytes / (1024 * 1024))} MB size limit.`,
      400,
      'FILE_TOO_LARGE',
    );
  }

  const { fileName, extension } = sanitizeOriginalFilename(file.originalname);
  const declaredMime = String(file.mimetype || '').trim().toLowerCase();

  if (!preset.allowedMimeTypes.includes(declaredMime)) {
    throw new AppError(
      `Unsupported file type for ${preset.label.toLowerCase()}. Allowed: ${preset.hint}.`,
      400,
      'UNSUPPORTED_MEDIA_TYPE',
    );
  }

  const validExtensions = MIME_TO_EXTENSIONS[declaredMime] || [];
  if (!validExtensions.includes(extension)) {
    throw new AppError(
      `File extension '${extension}' does not match MIME type '${declaredMime}'.`,
      400,
      'MIME_EXTENSION_MISMATCH',
    );
  }

  const magicValidator = MAGIC_VALIDATORS[declaredMime];
  if (!magicValidator || !magicValidator(file.buffer)) {
    throw new AppError(
      `File content signature does not match declared ${declaredMime} format.`,
      400,
      'INVALID_FILE_CONTENT',
    );
  }

  const resourceType = declaredMime.startsWith('image/') ? 'image' : 'raw';

  return {
    buffer: file.buffer,
    fileName,
    extension,
    mimeType: declaredMime,
    sizeBytes: file.buffer.length,
    resourceType,
  };
};

export const sanitizeAssetMetadata = (asset) => {
  if (!asset) return null;
  return {
    assetId: asset.assetId || null,
    deliveryType: asset.deliveryType || 'authenticated',
    resourceType: asset.resourceType || (asset.mimeType?.startsWith('image/') ? 'image' : 'raw'),
    fileName: asset.fileName || '',
    mimeType: asset.mimeType || '',
    sizeBytes: asset.sizeBytes || null,
    uploadedAt: asset.uploadedAt || null,
    hasAsset: Boolean(asset.cloudinaryPublicId || asset.assetId),
  };
};

const getTokenSigningSecret = () =>
  env.cloudinaryApiSecret || env.jwtAccessSecret || 'dev_media_hmac_fallback_secret';

export const createSignedAssetToken = (payload) => {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getTokenSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
};

export const verifySignedAssetToken = (token) => {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    throw new AppError('Invalid verification asset token.', 400, 'INVALID_ASSET_TOKEN');
  }
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) {
    throw new AppError('Malformed verification asset token.', 400, 'INVALID_ASSET_TOKEN');
  }
  const expected = crypto
    .createHmac('sha256', getTokenSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new AppError('Verification asset token signature mismatch.', 403, 'INVALID_ASSET_TOKEN');
  }

  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    throw new AppError('Corrupted verification asset token.', 400, 'INVALID_ASSET_TOKEN');
  }
};
