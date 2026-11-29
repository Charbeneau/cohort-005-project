// PROTOTYPE, throwaway. Floating variant switcher for UI prototypes.
import { useEffect } from "react";
import { useSearchParams } from "react-router";

export function PrototypeSwitcher({
  variants,
  names,
  state,
}: {
  variants: string[];
  names: Record<string, string>;
  state?: React.ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const current =
    params.get("variant") ??
    (typeof window !== "undefined" ? localStorage.getItem("proto-notification-variant") : null) ??
    variants[0];
  const idx = Math.max(variants.indexOf(current), 0);

  function go(delta: number) {
    const next = variants[(idx + delta + variants.length) % variants.length];
    setParams(
      (p) => {
        p.set("variant", next);
        p.delete("feed");
        return p;
      },
      { replace: true, preventScrollReset: true }
    );
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, [contenteditable]") || t.isContentEditable)) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (process.env.NODE_ENV === "production") return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-3 rounded-full bg-fuchsia-700 px-4 py-2 text-sm text-white shadow-xl ring-2 ring-fuchsia-300">
      <button onClick={() => go(-1)} className="px-1 font-bold" aria-label="Previous variant">
        ←
      </button>
      <span className="font-semibold">
        {variants[idx]} ({names[variants[idx]]})
      </span>
      <button onClick={() => go(1)} className="px-1 font-bold" aria-label="Next variant">
        →
      </button>
      {state && <span className="border-l border-fuchsia-300 pl-3 font-mono text-xs">{state}</span>}
    </div>
  );
}
