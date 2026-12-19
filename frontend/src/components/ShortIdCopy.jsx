import { useState } from "react";
import { Copy, Check } from "lucide-react";

export function formatShortId(id) {
  if (!id || id.length <= 14) return id || "";
  return `${id.slice(0, 8)}…${id.slice(-5)}`;
}

export default function ShortIdCopy({
  id,
  showFull = false,
  className = "",
}) {
  const [copied, setCopied] = useState(false);

  if (!id) return null;

  const handleCopy = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-600 ${className}`}
      title={id}
    >
      <span className={showFull ? "break-all" : "whitespace-nowrap"}>
        {showFull ? id : formatShortId(id)}
      </span>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={copied ? "ID copied" : "Copy full ID"}
        className="p-1 rounded-md text-slate-400 hover:text-teal-700 hover:bg-teal-50 transition-colors shrink-0"
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-teal-700" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </button>
    </span>
  );
}
