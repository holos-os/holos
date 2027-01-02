/** Two halves joined into a whole, which also read as an H. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M10 1.2V9.5h4V1.2a11 11 0 0 1 0 21.6V14.5h-4v8.3a11 11 0 0 1 0-21.6Z" />
    </svg>
  );
}
