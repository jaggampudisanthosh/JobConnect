import multer from 'multer';
import { MAX_MEDIA_BYTES } from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';

const memoryStorage = multer.memoryStorage();

const uploader = multer({
  storage: memoryStorage,
  limits: {
    fileSize: MAX_MEDIA_BYTES,
    files: 1,
  },
});

export const singleFileUpload = (fieldName = 'file') => (req, res, next) => {
  const middleware = uploader.single(fieldName);
  middleware(req, res, (err) => {
    if (!err) {
      if (req.body && (req.body.remoteUrl || req.body.fileUrl || req.body.url)) {
        next(
          new AppError(
            'Remote URL uploads are not permitted. Upload a local file via multipart form data.',
            400,
            'REMOTE_UPLOAD_FORBIDDEN',
          ),
        );
        return;
      }
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new AppError('File size exceeds the 5 MB maximum limit.', 400, 'FILE_TOO_LARGE'));
        return;
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
        next(
          new AppError(
            `Only a single file in field '${fieldName}' is allowed per upload request.`,
            400,
            'INVALID_UPLOAD_FIELD',
          ),
        );
        return;
      }
      next(new AppError(err.message || 'Upload parsing failed.', 400, 'UPLOAD_ERROR'));
      return;
    }

    next(err);
  });
};
