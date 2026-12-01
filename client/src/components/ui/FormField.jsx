const baseFieldStyles =
  'w-full rounded-xl border bg-background/40 px-3.5 py-2.5 text-sm text-dark placeholder:text-dark/45 transition focus:bg-surface focus:outline-none focus:ring-2';

function FieldWrapper({ id, label, required, error, helperText, children }) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-dark">
          {label}
          {required && <span className="ml-1 text-red-600">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-xs text-dark/55">{helperText}</p>
      ) : null}
    </div>
  );
}

export function Input({
  id,
  label,
  required,
  error,
  helperText,
  icon: Icon,
  rightElement,
  className = '',
  ...props
}) {
  const stateClass = error
    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20'
    : 'border-dark/15 focus:border-primary focus:ring-primary/20';

  return (
    <FieldWrapper id={id} label={label} required={required} error={error} helperText={helperText}>
      <div className="relative">
        {Icon && (
          <Icon
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-dark/45"
            aria-hidden="true"
          />
        )}
        <input
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${baseFieldStyles} ${stateClass} ${Icon ? 'pl-10' : ''} ${
            rightElement ? 'pr-10' : ''
          } ${className}`}
          {...props}
        />
        {rightElement && (
          <div className="absolute top-1/2 right-3 -translate-y-1/2">{rightElement}</div>
        )}
      </div>
    </FieldWrapper>
  );
}

export function Select({ id, label, required, error, helperText, children, className = '', ...props }) {
  const stateClass = error
    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20'
    : 'border-dark/15 focus:border-primary focus:ring-primary/20';

  return (
    <FieldWrapper id={id} label={label} required={required} error={error} helperText={helperText}>
      <select
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${baseFieldStyles} ${stateClass} ${className}`}
        {...props}
      >
        {children}
      </select>
    </FieldWrapper>
  );
}

export function Textarea({ id, label, required, error, helperText, rows = 4, className = '', ...props }) {
  const stateClass = error
    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20'
    : 'border-dark/15 focus:border-primary focus:ring-primary/20';

  return (
    <FieldWrapper id={id} label={label} required={required} error={error} helperText={helperText}>
      <textarea
        id={id}
        rows={rows}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${baseFieldStyles} ${stateClass} resize-y ${className}`}
        {...props}
      />
    </FieldWrapper>
  );
}
