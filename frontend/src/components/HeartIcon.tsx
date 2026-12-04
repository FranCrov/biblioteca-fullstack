export const heartControlClass = "group/heart inline-grid size-11 shrink-0 place-items-center rounded-full text-ink/70 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";

export function HeartIcon({ filled = false }: { filled?: boolean }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24"
      className={`size-5 motion-safe:transition-transform motion-safe:group-hover/heart:scale-110 ${filled ? "text-red-600" : ""}`}
      fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round">
      <path d="M12 21 3.7 13A5.3 5.3 0 0 1 11.2 5.5l.8.8.8-.8a5.3 5.3 0 0 1 7.5 7.5L12 21Z" />
    </svg>
  );
}
