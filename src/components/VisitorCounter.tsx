import { useEffect, useState } from "react";

function getVisitorId(): string {
  if (typeof window === "undefined") return "";
  let vid = localStorage.getItem("pwb_vid");
  if (!vid) {
    vid = "v_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
    try {
      localStorage.setItem("pwb_vid", vid);
    } catch {}
  }
  return vid;
}

export default function VisitorCounter({ className = "" }: { className?: string }) {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let isMounted = true;
    const vid = getVisitorId();

    async function recordVisit() {
      try {
        const res = await fetch("/api/visits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            path: window.location.pathname,
            referrer: document.referrer || "Direct",
            visitorId: vid,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (isMounted && typeof data.totalVisits === "number") {
            setCount(data.totalVisits);
          }
        }
      } catch {
        // Fallback to fetching count if POST blocked
        try {
          const res = await fetch("/api/visits/count");
          if (res.ok) {
            const data = await res.json();
            if (isMounted && typeof data.totalVisits === "number") {
              setCount(data.totalVisits);
            }
          }
        } catch {}
      }
    }

    recordVisit();

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 backdrop-blur-md border border-cyan-300/30 text-xs shadow-inner transition-colors ${className}`}
      title="Live website visitor counter"
    >
      <span className="flex h-2 w-2 relative">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
      </span>
      <span className="text-cyan-100 font-medium tracking-wide">Visits:</span>
      <span className="font-mono font-bold text-white bg-black/30 px-2 py-0.5 rounded tracking-wider">
        {count !== null ? count.toLocaleString() : "..."}
      </span>
    </div>
  );
}
