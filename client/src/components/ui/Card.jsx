export function Card({ children, className = '', hover = false }) {
  return (
    <div
      className={`rounded-2xl border border-dark/10 bg-surface shadow-sm ${
        hover ? 'transition hover:border-primary/35 hover:shadow-md' : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className = '' }) {
  return <div className={`border-b border-dark/10 px-6 py-4 ${className}`}>{children}</div>;
}

export function CardTitle({ children, className = '' }) {
  return (
    <h2 className={`font-display text-lg font-bold text-dark ${className}`}>{children}</h2>
  );
}

export function CardDescription({ children, className = '' }) {
  return <p className={`mt-1 text-sm text-dark/65 ${className}`}>{children}</p>;
}

export function CardContent({ children, className = '' }) {
  return <div className={`p-6 ${className}`}>{children}</div>;
}

export function CardFooter({ children, className = '' }) {
  return (
    <div className={`border-t border-dark/10 bg-background/40 px-6 py-4 rounded-b-2xl ${className}`}>
      {children}
    </div>
  );
}
