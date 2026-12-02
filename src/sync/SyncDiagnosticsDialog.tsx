import { useMemo, useState } from "react";
import { clearSyncDiagnostics, diagnosticsJson, diagnosticsSummary, listSyncDiagnostics, type SyncDiagnosticReport } from "./diagnostics";

function formatTime(value: number) {
  return new Date(value).toLocaleString();
}

function candidateCounts(report: SyncDiagnosticReport, side: "local" | "remote") {
  const counts = new Map<string, number>();
  for (const candidate of report.candidates.filter((entry) => entry.side === side)) {
    const key = `${candidate.type}/${candidate.protocol}/${candidate.addressFamily}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([key, count]) => `${key} ×${count}`).join(", ") || "none";
}

export function SyncDiagnosticsDialog({ onClose }: { onClose: () => void }) {
  const [reports, setReports] = useState(listSyncDiagnostics);
  const [selectedId, setSelectedId] = useState(reports[0]?.id ?? "");
  const [copied, setCopied] = useState(false);
  const selected = useMemo(() => reports.find((report) => report.id === selectedId) ?? reports[0], [reports, selectedId]);

  const copy = async () => {
    if (!selected) return;
    await navigator.clipboard.writeText(diagnosticsJson(selected));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2_000);
  };
  const download = () => {
    if (!selected) return;
    const url = URL.createObjectURL(new Blob([diagnosticsJson(selected)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `opus-sync-diagnostics-${new Date(selected.startedAt).toISOString().replaceAll(":", "-")}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  return <div className="editor-overlay" role="presentation"><section className="deck-editor diagnostics-dialog" role="dialog" aria-modal="true" aria-label="Sync diagnostics"><header><div><p className="eyebrow">CONNECTION DIAGNOSTICS</p><h2>Nearby sync reports</h2></div><button className="icon-button" onClick={onClose} aria-label="Close sync diagnostics">×</button></header>
    {reports.length === 0 ? <div className="gift-copy"><p>No pairing attempts have been recorded yet. Reproduce the problem, keep both pairing screens open until the error appears, then return here.</p><p>Reports never include raw IP addresses, SDP, passphrases, or deck contents.</p></div> : <>
      <div className="diagnostic-layout"><aside className="diagnostic-list">{reports.map((report) => <button className={report.id === selected?.id ? "selected" : ""} onClick={() => setSelectedId(report.id)} key={report.id}><b>{report.mode === "trusted-sync" ? "Trusted sync" : report.mode === "deck-gift" ? "Deck Gift" : "Transport test"}</b><small>{formatTime(report.startedAt)} · {report.role} · {report.outcome}</small></button>)}</aside>
      {selected && <article className="diagnostic-report"><div className={`diagnostic-summary outcome-${selected.outcome}`}><b>{selected.outcome.toUpperCase()}</b><p>{diagnosticsSummary(selected)}</p></div>
        <dl><div><dt>Browser</dt><dd>{selected.environment.userAgent}</dd></div><div><dt>Secure context</dt><dd>{String(selected.environment.secureContext)}</dd></div><div><dt>Online</dt><dd>{String(selected.environment.online)}{selected.environment.effectiveType ? ` · ${selected.environment.effectiveType}` : ""}</dd></div><div><dt>Permissions</dt><dd>camera {selected.permissions.camera} · local-network {selected.permissions.localNetwork}</dd></div><div><dt>States</dt><dd>network {selected.states.connection} · ICE {selected.states.iceConnection}/{selected.states.iceGathering} · signaling {selected.states.signaling} · channel {selected.states.dataChannel}</dd></div><div><dt>Local candidates</dt><dd>{candidateCounts(selected, "local")}</dd></div><div><dt>Remote candidates</dt><dd>{candidateCounts(selected, "remote")}</dd></div><div><dt>Selected route</dt><dd>{selected.selectedRoute ? `${selected.selectedRoute.localType} → ${selected.selectedRoute.remoteType} · ${selected.selectedRoute.protocol}${selected.selectedRoute.localNetworkType ? ` · ${selected.selectedRoute.localNetworkType}` : ""}` : "none selected"}</dd></div>{selected.error && <div><dt>Error</dt><dd>{selected.error}</dd></div>}</dl>
        <details><summary>Timeline ({selected.timeline.length})</summary><ol className="diagnostic-timeline">{selected.timeline.slice().reverse().map((entry, index) => <li key={`${entry.at}-${index}`}><time>{new Date(entry.at).toLocaleTimeString()}</time><span>{entry.event}{entry.value ? ` · ${entry.value}` : ""}</span></li>)}</ol></details>
        <div className="qr-actions"><button className="text-button" onClick={() => void copy()}>{copied ? "Copied" : "Copy report"}</button><button className="primary" onClick={download}>Download JSON</button></div>
      </article>}</div>
      <button className="text-button diagnostic-clear" onClick={() => { clearSyncDiagnostics(); setReports([]); setSelectedId(""); }}>Clear reports</button>
    </>}
    <p className="diagnostic-privacy">Sanitized reports only. If local-network permission is “unsupported,” the browser simply does not expose that permission through the Permissions API.</p>
  </section></div>;
}
