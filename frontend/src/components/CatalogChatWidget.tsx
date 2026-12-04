import { useId, useLayoutEffect, useRef, useState } from "react";
import { CatalogChat } from "../pages/CatalogChat";

function ReadingRobot() {
  return (
    <svg viewBox="0 0 48 48" className="size-11" fill="none" aria-hidden="true" focusable="false">
      <path d="M24 8v5M10 22H7m31 0h3" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="24" cy="6" r="2.5" fill="#f7d893" />
      <rect x="10" y="12" width="28" height="20" rx="7" fill="#fff8e9" />
      <path d="M16 22q2-3 4 0m8 0q2-3 4 0" stroke="#244536" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M24 31c-4-4-9-5-16-4v12c7-1 12 0 16 4 4-4 9-5 16-4V27c-7-1-12 0-16 4Z" fill="#f7d893" stroke="#244536" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M24 32v10m-12-9c3 0 5 0 8 2m8 0c3-2 5-2 8-2" stroke="#79552b" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function CatalogChatWidget() {
  const id = useId();
  const launcher = useRef<HTMLButtonElement>(null);
  const minimize = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState<"idle" | "open" | "minimized">("idle");
  const isOpen = view === "open";

  useLayoutEffect(() => {
    if (view === "open") minimize.current?.focus();
    if (view === "minimized") launcher.current?.focus();
  }, [view]);

  return (
    <aside className="pointer-events-none fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-30" aria-label="Catalog assistant">
      <button ref={launcher} type="button" aria-label={isOpen ? "Minimize catalog chat" : "Open catalog chat"}
        aria-haspopup="dialog" aria-expanded={isOpen} aria-controls={id}
        onClick={() => setView(isOpen ? "minimized" : "open")}
        className="pointer-events-auto grid size-16 place-items-center rounded-full bg-accent text-white shadow-lg hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
        <ReadingRobot />
      </button>
      <section id={id} role="dialog" aria-label="Catalog chat" hidden={!isOpen}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            setView("minimized");
          }
        }}
        className="pointer-events-auto absolute bottom-20 right-0 w-[min(26rem,calc(100vw-2rem))] max-h-[min(36rem,calc(100dvh-7rem))] overflow-auto rounded-2xl border border-ink/10 bg-paper shadow-xl">
        <div className="sticky top-0 flex justify-end bg-paper px-4 pt-3">
          <button ref={minimize} type="button" aria-label="Minimize chat panel" title="Minimize chat panel"
            className="btn-secondary grid size-11 place-items-center p-0 text-xl leading-none"
            onClick={() => setView("minimized")}>
            <span aria-hidden="true">−</span>
          </button>
        </div>
        <div className="px-4 pb-4">{view !== "idle" && <CatalogChat />}</div>
      </section>
    </aside>
  );
}
