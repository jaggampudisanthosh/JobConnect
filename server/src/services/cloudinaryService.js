import { v2 as cloudinary } from 'cloudinary';
import path from 'node:path';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { generateSecureToken } from '../utils/cryptoTokens.js';

const MIME_TO_FORMAT = Object.freeze({
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
});

export const createCloudinaryService = ({
  cloudName = env.cloudinaryCloudName,
  apiKey = env.cloudinaryApiKey,
  apiSecret = env.cloudinaryApiSecret,
  uploadFolder = env.cloudinaryUploadFolder || 'jobconnect',
  signedUrlTtlSeconds = env.mediaSignedUrlTtlSeconds || 60,
  sdk = cloudinary,
  fetchImpl = globalThis.fetch,
} = {}) => {
  const isConfigured = () => Boolean(cloudName && apiKey && apiSecret);

  const ensureConfigured = () => {
    if (!isConfigured()) {
      throw new AppError(
        'Cloudinary credentials are not configured on the server. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in server/.env to enable live uploads.',
        503,
        'CLOUDINARY_NOT_CONFIGURED',
      );
    }
    sdk.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
  };

  const buildScopedPublicId = ({ category, ownerId, assetId }) => {
    const cleanCat = String(category || 'assets').replace(/[^a-zA-Z0-9_-]/g, '');
    const cleanOwner = String(ownerId || 'shared').replace(/[^a-zA-Z0-9_-]/g, '');
    const cleanAsset = String(assetId || generateSecureToken(12)).replace(/[^a-zA-Z0-9_-]/g, '');
    const baseFolder = String(uploadFolder || 'jobconnect').replace(/^\/+|\/+$/g, '');
    return `${baseFolder}/${cleanCat}/${cleanOwner}/${cleanAsset}`;
  };

  const generateUploadAuthorization = ({
    category,
    ownerId,
    resourceType = 'raw',
    deliveryType = 'authenticated',
  }) => {
    ensureConfigured();
    const assetId = generateSecureToken(12);
    const publicId = buildScopedPublicId({ category, ownerId, assetId });
    const folder = path.posix.dirname(publicId);
    const shortId = path.posix.basename(publicId);
    const timestamp = Math.floor(Date.now() / 1000);

    const paramsToSign = {
      folder,
      public_id: shortId,
      timestamp,
      type: deliveryType,
    };

    const signature = sdk.utils.api_sign_request(paramsToSign, apiSecret);

    return {
      cloudName,
      apiKey,
      timestamp,
      signature,
      folder,
      publicId: shortId,
      fullPublicId: publicId,
      resourceType,
      deliveryType,
    };
  };

  const uploadBuffer = async ({
    buffer,
    category,
    ownerId,
    resourceType = 'raw',
    deliveryType = 'authenticated',
  }) => {
    ensureConfigured();
    const assetId = generateSecureToken(12);
    const publicId = buildScopedPublicId({ category, ownerId, assetId });

    try {
      const result = await new Promise((resolve, reject) => {
        const stream = sdk.uploader.upload_stream(
          {
            public_id: publicId,
            resource_type: resourceType,
            type: deliveryType,
            overwrite: false,
            use_filename: false,
            unique_filename: false,
            access_mode: 'authenticated',
          },
          (error, uploaded) => {
            if (error) reject(error);
            else resolve(uploaded);
          },
        );
        stream.end(buffer);
      });

      return {
        assetId,
        cloudinaryPublicId: result.public_id || publicId,
        cloudinaryAssetId: result.asset_id || undefined,
        resourceType: result.resource_type || resourceType,
        deliveryType: result.type || deliveryType,
        bytes: result.bytes || buffer.length,
      };
    } catch {
      throw new AppError(
        'Cloud media storage rejected or failed the upload. No database changes were saved.',
        502,
        'CLOUDINARY_UPLOAD_FAILED',
      );
    }
  };

  const deleteAsset = async ({
    cloudinaryPublicId,
    resourceType = 'raw',
    deliveryType = 'authenticated',
  }) => {
    if (!cloudinaryPublicId || !isConfigured()) return { result: 'skipped' };
    ensureConfigured();
    try {
      return await sdk.uploader.destroy(cloudinaryPublicId, {
        resource_type: resourceType,
        type: deliveryType,
        invalidate: true,
      });
    } catch {
      // Compensating cleanup must never leak secrets or crash caller after error handling
      return { result: 'error' };
    }
  };

  const generateSignedDeliveryUrl = ({
    cloudinaryPublicId,
    resourceType = 'raw',
    deliveryType = 'authenticated',
    expiresInSeconds = signedUrlTtlSeconds,
  }) => {
    ensureConfigured();
    const expiresAt = Math.floor(Date.now() / 1000) + Math.max(15, Number(expiresInSeconds) || 60);

    return sdk.url(cloudinaryPublicId, {
      resource_type: resourceType,
      type: deliveryType,
      sign_url: true,
      secure: true,
      expires_at: expiresAt,
    });
  };

  const fetchAssetBuffer = async ({
    cloudinaryPublicId,
    resourceType = 'raw',
    deliveryType = 'authenticated',
    mimeType,
    fileName,
  }) => {
    const signedUrl = generateSignedDeliveryUrl({
      cloudinaryPublicId,
      resourceType,
      deliveryType,
      mimeType,
      fileName,
    });

    const response = await fetchImpl(signedUrl);
    if (!response.ok) {
      throw new AppError(
        'Unable to retrieve private media asset from storage.',
        502,
        'MEDIA_DELIVERY_FAILED',
      );
    }
    const arrayBuf = await response.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      contentType: mimeType || response.headers.get('content-type') || 'application/octet-stream',
    };
  };

  return {
    isConfigured,
    buildScopedPublicId,
    generateUploadAuthorization,
    uploadBuffer,
    deleteAsset,
    generateSignedDeliveryUrl,
    fetchAssetBuffer,
  };
};

export const cloudinaryService = createCloudinaryService();
