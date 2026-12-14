import { useEffect, useState } from 'react';
import { api, type DemoSession, type Report } from '../api';

type Connection = { configured: boolean; status: string; account: string | null };
type ScanWindow = { reportFingerprint: string; windowStart: string; windowEndExclusive: string; maxMessages: number; maxFiles: number; permissionMinutes: number };
type Scan = { id: string; state: string; scanned: number; imported: number; skipped: number; truncated: boolean; failureCode: string | null };
const callbackMessages: Record<string, string> = { connected: 'Gmail connected.', consent_denied: 'Google permission was denied. Try again or upload receipts.', wrong_account: 'This Gmail account is not supported. Connect another account or upload receipts.', state_invalid: 'Connection permission expired. Connect again.', session_or_persona_changed: 'Return to Employee and connect again.', revoked: 'Google access expired. Reconnect.', refresh_missing: 'Offline access was not granted. Reconnect with consent.' };

export default function GmailPanel({ report, session, onImported, onError }: { report: Report | null; session: DemoSession; onImported: () => void; onError: (error: unknown) => void }) {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [scanWindow, setScanWindow] = useState<ScanWindow | null>(null);
  const [scans, setScans] = useState<Scan[]>([]);
  const [busy, setBusy] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(callbackMessages[new URLSearchParams(window.location.search).get('gmail') ?? ''] ?? '');
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setConfirmed(false); setScanWindow(null); setScans([]);
    const load = async () => {
      try {
        const status = await api<Connection>('/gmail', { signal: controller.signal });
        if (controller.signal.aborted) return;
        setConnection(status);
        if (!report) return;
        const data = await api<{ scans: Scan[] }>(`/reports/${report.id}/gmail-scans`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setScans(data.scans);
        if (data.scans.length) onImported();
        if (data.scans.some(scan => ['queued', 'processing'].includes(scan.state))) timer = setTimeout(load, 2000);
        if (status.configured) {
          const next = await api<ScanWindow>(`/reports/${report.id}/gmail-window`, { signal: controller.signal });
          if (!controller.signal.aborted) setScanWindow(next);
        }
      } catch (problem) { if (!controller.signal.aborted) { setError(problem instanceof Error ? problem.message : 'Cannot load Gmail.'); onError(problem); } }
    };
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [report?.id, busy]);
  const command = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); } catch (problem) { setError(problem instanceof Error ? problem.message : 'Gmail failed.'); onError(problem); } finally { setBusy(false); }
  };
  const connected = connection?.status === 'connected';
  return <section className="w-gmail" aria-label="Gmail evidence">
    <div className="w-integration-heading"><span className="w-gmail-logo"><svg aria-hidden="true" viewBox="0 0 24 18" width="32" height="24"><path fill="#4285f4" d="M0 3v13a2 2 0 0 0 2 2h3V7Z"/><path fill="#34a853" d="m19 7 5-4v13a2 2 0 0 1-2 2h-3Z"/><path fill="#ea4335" d="m5 3 7 5 7-5v5l-7 5-7-5Z"/><path fill="#c5221f" d="M0 3C0 0 2-1 5 1v7L0 4Z"/><path fill="#fbbc04" d="M19 1c3-2 5-1 5 2v1l-5 4Z"/></svg></span><div><h2>Gmail</h2><p>{connected ? connection?.account : 'Connect your Gmail inbox'}</p></div>{connected && <span className="w-connected">Connected</span>}</div>
    {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
    {!connection ? <p role="status">Loading…</p> : !connection.configured ? <p className="w-muted">Gmail is not configured. You can still upload receipts in chat.</p> : <>
      {!connected && <><p className="w-muted">Read-only access. Scans run only when you ask.</p><button className="w-primary" disabled={busy} onClick={() => void command(async () => { const result = await api<{ authorizationUrl: string }>('/gmail/connect', { method: 'POST', body: {}, csrf: session.csrfToken }); window.location.assign(result.authorizationUrl); })}>{connection.status === 'reconnect_required' ? 'Reconnect Gmail' : 'Connect Gmail'}</button></>}
      {connected && <div className="w-integration-actions"><button className="w-primary" disabled={busy || !report} aria-expanded={scanOpen} onClick={() => setScanOpen(value => !value)}>Find receipts</button><button className="w-text-button" disabled={busy} onClick={() => void command(async () => { const result = await api<{ providerRevocation: string }>('/gmail/disconnect', { method: 'POST', body: {}, csrf: session.csrfToken }); setNotice(`Disconnected. Imported receipts are kept. ${result.providerRevocation === 'revocation_failed' ? 'Remove permission in Google account settings; provider revocation failed.' : ''}`); setScanOpen(false); })}>Disconnect</button></div>}
      {connected && !report && <p className="w-muted">Open a past chat or create a report to find its receipts.</p>}
      {connected && scanOpen && report && scanWindow && <div className="w-scan-controls"><h3>Find receipts for {report.name}</h3><p>{scanWindow.windowStart.slice(0, 10)} to {new Date(new Date(scanWindow.windowEndExclusive).getTime() - 86400000).toISOString().slice(0, 10)} (UTC)</p><p className="w-muted">Up to {scanWindow.maxMessages} messages and {scanWindow.maxFiles} files. Permission expires after {scanWindow.permissionMinutes} minutes.</p><label><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)}/> Authorize one scan for this report. I’ll review imported receipts.</label><button className="w-primary" disabled={busy || !confirmed} onClick={() => void command(async () => { await api(`/reports/${report.id}/gmail-scans`, { method: 'POST', csrf: session.csrfToken, body: { confirmed: true, reportFingerprint: scanWindow.reportFingerprint } }); setConfirmed(false); setNotice('Scan queued.'); })}>Scan authorized window</button></div>}
      <details className="w-connection-details"><summary>Access & privacy</summary><p>Google grants broad read-only mailbox access. Scout scans only the report window you authorize: 90 days before the trip through seven days after it ends. It cannot send or edit email.</p><p>Disconnecting removes Google credentials. Imported receipts remain with the report.</p></details>
    </>}
    {scans.map(scan => <div className="w-scan-status" key={scan.id}><p>{scan.state} · {scan.imported} files imported · {scan.scanned} messages checked{scan.skipped ? ` · ${scan.skipped} skipped` : ''}</p>{scan.truncated && <p>Scan limits reached. Some receipts may be missing.</p>}{scan.failureCode && <p>{scan.failureCode.replaceAll('_', ' ')}</p>}{['failed', 'partial'].includes(scan.state) && <button disabled={busy} onClick={() => void command(async () => { await api(`/gmail-scans/${scan.id}/retry`, { method: 'POST', body: {}, csrf: session.csrfToken }); })}>Retry within consent</button>}</div>)}
  </section>;
}
