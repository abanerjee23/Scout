import { useEffect, useRef, useState } from 'react';
import { ApiError, api, loadSession, gradeName, profileName, rememberSession, type DemoSession, type Persona, type Report } from './api';
import ScoutChat from './components/ScoutChat';
import ReportList from './components/ReportList';
import ReportWorkspace from './components/ReportWorkspace';
import ManagerWorkspace from './components/ManagerWorkspace';
import Inbox from './components/Inbox';
import PolicySources from './components/PolicySources';
import GmailPanel from './components/GmailPanel';
import SyntheticPreview from './SyntheticPreview';
import Icon from './components/Icon';
import '@fontsource-variable/inter';
import './workspace.css';

export default function App() {
  return new URLSearchParams(window.location.search).has('preview') ? <SyntheticPreview /> : <Workspace />;
}

function Workspace() {
  const [session, setSession] = useState<DemoSession | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [policyChats, setPolicyChats] = useState<{id: string; name: string; createdAt: string}[]>([]);
  const [selected, setSelected] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const [intakeKey, setIntakeKey] = useState(0);
  const [page, setPage] = useState<'chat' | 'inbox' | 'policy' | 'integrations'>(() => { const query = new URLSearchParams(window.location.search); const view = query.get('view'); return view === 'policy' || view === 'inbox' || view === 'integrations' ? view : query.has('gmail') ? 'integrations' : 'chat'; });
  const [menuOpen, setMenuOpen] = useState(false);
  const [evidenceRefresh, setEvidenceRefresh] = useState(0);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    sidebar.current?.querySelector<HTMLElement>('button')?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function keyboard(event: KeyboardEvent) {
      if (event.key === 'Escape') { setMenuOpen(false); return; }
      if (event.key !== 'Tab') return;
      const items = sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)');
      if (!items?.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    const media = window.matchMedia('(max-width: 700px)');
    const resized = () => { if (!media.matches) setMenuOpen(false); };
    document.addEventListener('keydown', keyboard); media.addEventListener('change', resized);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', keyboard); media.removeEventListener('change', resized); previouslyFocused?.focus(); };
  }, [menuOpen]);
  const epoch = useRef(0);
  const readSequence = useRef(0);

  const clearPrivateState = () => {
    epoch.current += 1; readSequence.current += 1;
    setReports([]); setPolicyChats([]); setSelected(null); setOpening(false); setPage('chat'); setIntakeKey(value => value + 1);
  };

  function failure(problem: unknown) {
    const message = problem instanceof Error ? problem.message : 'The request failed. Try again.';
    setError(message);
    if (problem instanceof ApiError && problem.status === 401) {
      clearPrivateState(); setSession(null); setExpired(true); setLoading(false);
    } else if (problem instanceof ApiError && problem.code === 'employee_required') {
      clearPrivateState();
      api<DemoSession>('/session').then(setSession).catch(failure);
    }
  }

  async function restart() {
    setLoading(true); setError('');
    try { setSession(await api<DemoSession>('/session', { method: 'POST', body: {} })); rememberSession(); setExpired(false); }
    catch (problem) { failure(problem); } finally { setLoading(false); }
  }

  useEffect(() => {
    let cancelled = false;
    loadSession().then(value => { if (!cancelled) { setSession(value); setLoading(false); } })
      .catch(problem => { if (!cancelled) { failure(problem); setLoading(false); } });
    return () => { cancelled = true; };
  }, []);

  async function openReport(id: string, reveal = true) {
    const generation = epoch.current, requestNumber = ++readSequence.current;
    setIntakeKey(value => value + 1); setOpening(true); setSelected(null); if (reveal) setPage('chat'); setMenuOpen(false); setError('');
    try {
      const report = await api<Report>(`/reports/${id}`);
      if (generation === epoch.current && requestNumber === readSequence.current) {
        setSelected(report);
        const query = new URLSearchParams(window.location.search);
        if (query.get('report') !== report.id) query.delete('expense');
        query.delete('chat'); query.set('report', report.id);
        if (reveal) query.delete('view');
        window.history.replaceState({}, '', `?${query}${reveal ? '' : window.location.hash}`);
        if (reveal) window.scrollTo(0, 0);
      }
    } catch (problem) { if (generation === epoch.current) failure(problem); }
    finally { if (generation === epoch.current && requestNumber === readSequence.current) setOpening(false); }
  }

  useEffect(() => {
    if (!session) return;
    if (session.persona !== 'employee') { setLoading(false); setPage(previous => previous === 'integrations' ? 'chat' : previous); return; }
    const controller = new AbortController(), generation = epoch.current;
    setLoading(true);
    api<{ reports: Report[] }>('/reports', { signal: controller.signal }).then(data => {
      if (controller.signal.aborted || generation !== epoch.current) return;
      setReports(data.reports);
      const requested = new URLSearchParams(window.location.search).get('report');
      const first = data.reports.find(report => report.id === requested);
      if (first) void openReport(first.id, false);
    }).catch(problem => { if (!controller.signal.aborted && generation === epoch.current) failure(problem); })
      .finally(() => { if (!controller.signal.aborted && generation === epoch.current) setLoading(false); });
    return () => { controller.abort(); };
  }, [session?.profile.id, session?.persona]);

  function loadPolicyChats() {
    const generation = epoch.current;
    api<{conversations: typeof policyChats}>('/policy-conversations').then(data => {
      if (generation === epoch.current) setPolicyChats(data.conversations);
    }).catch(problem => { if (generation === epoch.current) failure(problem); });
  }
  useEffect(() => { if (session?.persona === 'employee') loadPolicyChats(); }, [session?.profile.id]);
  function openPolicyChat(id: string) {
    readSequence.current++; setSelected(null); setOpening(false); setIntakeKey(value => value + 1);
    setPage('chat'); setMenuOpen(false); setError(''); window.history.replaceState({}, '', `?chat=${id}`);
  }
  function workspaceChanged() {
    loadPolicyChats();
    setEvidenceRefresh(value => value + 1);
    if (!selected || session?.persona !== 'employee') return;
    const id = selected.id, generation = epoch.current;
    api<Report>(`/reports/${id}`).then(report => {
      if (generation !== epoch.current) return;
      setSelected(previous => previous?.id === id ? report : previous);
      setReports(previous => previous.map(value => value.id === id ? report : value));
    }).catch(problem => { if (generation === epoch.current) failure(problem); });
  }

  async function switchPersona(persona: Persona) {
    if (!session || session.persona === persona) return;
    clearPrivateState(); setSwitching(true); setError(''); window.history.replaceState({}, '', '/');
    try { setSession(await api<DemoSession>('/session/persona', { method: 'PATCH', csrf: session.csrfToken, body: { persona } })); }
    catch (problem) { failure(problem); } finally { setSwitching(false); }
  }

  const generation = epoch.current;
  function saved(report: Report) {
    if (generation !== epoch.current) return;
    readSequence.current += 1; setOpening(false);
    setReports(previous => [report, ...previous.filter(item => item.id !== report.id)]);
    setSelected(report); setError(''); window.history.replaceState({}, '', `?report=${report.id}`);
  }

  function newChat() {
    readSequence.current += 1; setSelected(null); setOpening(false); setError('');
    setIntakeKey(value => value + 1); setPage('chat'); setMenuOpen(false);
    window.history.replaceState({}, '', '/');
  }
  const navigate = (next: typeof page) => {
    setPage(next); setMenuOpen(false);
    const query = new URLSearchParams(window.location.search);
    if (next === 'chat') query.delete('view'); else query.set('view', next);
    window.history.replaceState({}, '', query.size ? `?${query}` : '/');
    window.scrollTo(0, 0);
  };
  return <div className="w-app">
    <aside className={`w-sidebar ${menuOpen ? 'is-open' : ''}`} aria-label="Sidebar" ref={sidebar} role={menuOpen ? 'dialog' : undefined} aria-modal={menuOpen || undefined}>
      {menuOpen && <button className="w-drawer-close" aria-label="Close navigation" onClick={() => setMenuOpen(false)}>Close</button>}
      <a className="brand" href="/" aria-label="Scout home">Scout</a>
      <nav className="w-navigation" aria-label="Main navigation">
        <button aria-current={page === 'chat' ? 'page' : undefined} onClick={() => navigate('chat')}><Icon name="chat"/>{session?.persona === 'manager' ? 'Review' : 'Chat'}</button>
        <button disabled={!session || switching} aria-current={page === 'inbox' ? 'page' : undefined} onClick={() => navigate('inbox')}><Icon name="inbox"/>Inbox</button>
        {session?.persona === 'employee' && <button aria-current={page === 'integrations' ? 'page' : undefined} onClick={() => navigate('integrations')}><Icon name="plug"/>Integrations</button>}
      </nav>
      {session?.persona === 'employee' && <ReportList policyChats={policyChats} onPolicySelect={openPolicyChat} selectedChatId={new URLSearchParams(window.location.search).get('chat')} reports={reports} selectedId={selected?.id} loading={loading} onSelect={id => void openReport(id)}/>}
      <div className="w-sidebar-bottom">
        <button className="w-policy-link" onClick={() => navigate('policy')}><Icon name="book"/>Company policy</button>
        <div className="w-personas" role="group" aria-label="Workspace role">{(['employee', 'manager'] as Persona[]).map(persona => <button key={persona} aria-pressed={session?.persona === persona} disabled={!session || switching} onClick={() => { setMenuOpen(false); void switchPersona(persona); }}>{persona === 'employee' ? 'Employee' : 'Manager'}</button>)}</div>
        {session && <div className="w-identity"><span className="w-avatar">{profileName(session.profile.displayName).split(' ').map(part => part[0]).slice(0, 2).join('')}</span><span>{profileName(session.profile.displayName)}<small>{session.persona === 'employee' ? gradeName(session.profile.grade) : 'Manager'}</small></span></div>}
        <small className="w-session-expiry">{session ? `Session until ${new Date(session.expiresAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Your workspace'}</small>
      </div>
    </aside>
    {menuOpen && <button className="w-menu-scrim" tabIndex={-1} aria-hidden="true" onClick={() => setMenuOpen(false)}/>}
    <div className="w-content" inert={menuOpen}>
      <header className="w-topbar">
        <button className="w-menu-button" ref={menuButton} aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}><Icon name="menu"/></button>
        {page !== 'chat' && <span className="w-topbar-label">{page === 'inbox' ? 'Inbox' : page === 'policy' ? 'Policy' : 'Integrations'}</span>}
        {session?.persona === 'employee' && <button className="w-new-chat" onClick={newChat} disabled={switching}><Icon name="plus"/>New Chat</button>}
      </header>
      <main className="w-main">
        {error && <div className="w-error" role="alert"><p>{error}</p>{!expired && <button className="w-text-button" onClick={() => window.location.reload()}>Reload workspace</button>}</div>}
        {page === 'policy' && <PolicySources refresh={evidenceRefresh}/>}
        {page === 'inbox' && session && <Inbox key={session.profile.id} session={session} refresh={evidenceRefresh}/>}
        {page === 'integrations' && session?.persona === 'employee' && <section className="w-page w-integrations"><h1>Integrations</h1><p className="w-page-lead">Bring your receipts together.</p><GmailPanel key={session.profile.id} report={selected} session={session} onImported={workspaceChanged} onError={failure}/></section>}
        <div hidden={page !== 'chat'}>{!session ? <section className="w-unavailable">{loading ? <p role="status">Opening your workspace…</p> : expired ? <><h2>Start a new session</h2><p>Your previous session has expired. Start again with an empty workspace.</p><button className="w-primary" onClick={() => void restart()}>Start new session</button></> : <><h2>Workspace unavailable</h2><p>Check the API connection and try again.</p><button className="w-primary" onClick={() => window.location.reload()}>Try again</button></>}</section> : switching ? <p role="status">Switching persona…</p> : session.persona === 'manager' ?
          <ManagerWorkspace key={session.profile.id} session={session} onChanged={() => setEvidenceRefresh(value => value + 1)}/> :
          <div className={`w-layout ${selected || opening ? 'has-report' : 'is-new'}`}>
            <ScoutChat key={`${session.profile.id}:${intakeKey}`} active={page === 'chat' && !opening} onPolicy={() => navigate('policy')} session={session} report={selected} refresh={evidenceRefresh} onUploaded={workspaceChanged} onSaved={saved} onError={problem => { if (generation === epoch.current) failure(problem); }}/>
            {(selected || opening) && <ReportWorkspace report={selected} loading={opening} session={session} refresh={evidenceRefresh} onUploaded={workspaceChanged} onError={failure}/>}</div>}</div>
      </main>
    </div>
  </div>;
}
