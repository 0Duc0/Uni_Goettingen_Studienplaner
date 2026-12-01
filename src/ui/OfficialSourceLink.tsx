import { useState, type MouseEvent } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

export function officialSourceUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "www.uni-goettingen.de" && !url.username && !url.password && !url.port ? url.href : null;
  } catch { return null; }
}

export function OfficialSourceLink({ url, label = "Originaldokument öffnen" }: { url: string; label?: string }) {
  const [error, setError] = useState(false);
  const safeUrl = officialSourceUrl(url);
  if (!safeUrl) return null;
  const open = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isTauri()) return;
    event.preventDefault();
    try { await openUrl(safeUrl); setError(false); } catch { setError(true); }
  };
  return <><a href={safeUrl} target="_blank" rel="noreferrer" onClick={open}>{label} ↗</a>{error ? <p role="alert">Das Dokument konnte nicht geöffnet werden. Öffne diesen Link im Browser: {safeUrl}</p> : null}</>;
}
