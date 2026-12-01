import { FileUp, RefreshCw } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from './Button.jsx';

const MAX_DEFAULT_BYTES = 5 * 1024 * 1024;

export function FileUploadField({
  id = 'file-upload',
  label = 'Select File',
  hint = 'Maximum size: 5 MB',
  accept = '',
  allowedExtensions = [],
  maxBytes = MAX_DEFAULT_BYTES,
  disabled = false,
  uploading = false,
  progress = 0,
  error = '',
  lastFailedFileName = '',
  onSelectFile,
  onRetry,
  buttonLabel = 'Choose File & Upload',
}) {
  const inputRef = useRef(null);
  const [localError, setLocalError] = useState('');

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const ext = file.name.includes('.')
      ? `.${file.name.split('.').pop().toLowerCase()}`
      : '';
    if (allowedExtensions.length > 0 && !allowedExtensions.includes(ext)) {
      setLocalError(`Unsupported file extension (${ext || 'none'}). Allowed: ${hint}.`);
      return;
    }
    if (file.size === 0) {
      setLocalError('Selected file is empty (0 bytes).');
      return;
    }
    if (file.size > maxBytes) {
      setLocalError(`File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
      return;
    }

    setLocalError('');
    onSelectFile?.(file);
  };

  const displayError = localError || error;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-primary/25 bg-background/60 px-5 py-7 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <FileUp className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="mt-3 text-sm font-semibold text-dark">{label}</p>
        <p className="mt-1 max-w-md text-xs text-dark/65">{hint}</p>

        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          disabled={disabled || uploading}
          onChange={handleFileChange}
          className="sr-only"
        />

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            size="sm"
            loading={uploading}
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? `Uploading (${progress}%)` : buttonLabel}
          </Button>

          {displayError && typeof onRetry === 'function' && lastFailedFileName && !uploading && (
            <Button type="button" size="sm" variant="outline" onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry {lastFailedFileName}
            </Button>
          )}
        </div>
      </div>

      {uploading && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs font-medium text-dark/70">
            <span>Uploading securely...</span>
            <span>{progress}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 w-full overflow-hidden rounded-full bg-dark/10"
          >
            <div
              className="h-full rounded-full bg-primary transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {displayError && <p className="text-xs font-medium text-red-700">{displayError}</p>}
    </div>
  );
}
