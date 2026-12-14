import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PolicyAnswers, usePolicyConversation } from './PolicyHelp';
import useDictation from '../audio/useDictation';
import ScoutMascot from './ScoutMascot';
import Icon from './Icon';
import { ApiError, api, type DemoSession, type Header, type Report, type Proposal } from '../api';

type Props = { active: boolean; onPolicy: () => void; session: DemoSession; onSaved: (report: Report) => void; onError: (error: unknown) => void; report: Report | null; refresh: number; onUploaded: () => void };

export default function ScoutChat({ active, onPolicy, session, onSaved, onError, report, onUploaded }: Props) {
  const [expenseQuestion, setExpenseQuestion] = useState<{ expenseId: string; message: string } | null>(null);
  useEffect(() => {
    setExpenseQuestion(null);
    function receive(event: Event) { const detail = (event as CustomEvent).detail; if (detail.reportId === report?.id) setExpenseQuestion(detail); }
    function clear(event: Event) { if ((event as CustomEvent).detail.reportId === report?.id) setExpenseQuestion(null); }
    window.addEventListener('scout-expense-question', receive); window.addEventListener('scout-expense-question-cleared', clear);
    return () => { window.removeEventListener('scout-expense-question', receive); window.removeEventListener('scout-expense-question-cleared', clear); };
  }, [report?.id]);
  const [message, setMessage] = useState('');
  const [description, setDescription] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [header, setHeader] = useState<Header>({ name: '', startDate: '', endDate: '', businessPurpose: '' });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [fields, setFields] = useState<{ field: string; message: string }[]>([]);

  const [mode, setMode] = useState<'report' | 'policy'>(() => new URLSearchParams(window.location.search).has('chat') ? 'policy' : 'report');
  const [files, setFiles] = useState<File[]>([]), [localError, setLocalError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null), input = useRef<HTMLTextAreaElement>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const policy = usePolicyConversation(session, report?.id);
  const policyMode = !!report || mode === 'policy';
  const voice = useDictation(session, active, text => {
    setMessage(previous => `${previous.trimEnd()}${previous.trim() ? ' ' : ''}${text}`);
    setFeedback('Transcript ready. Review it before sending.'); input.current?.focus();
  });
  const occupied = !active || busy || policy.busy || voice.state !== 'idle';
  const maxLength = policyMode ? 800 : 2000;

  function attach(incoming: File[]) {
    setLocalError('');
    const next = [...files, ...incoming];
    if (next.length > 10 || next.some(file => file.size > 10 * 1024 * 1024 || !['image/jpeg', 'image/png', 'application/pdf'].includes(file.type))) {
      setLocalError('Choose up to 10 JPEG, PNG or PDF receipts, 10 MiB each.'); return;
    }
    setFiles(next);
    if (!report) { setMode('report'); setFeedback('Add trip details, then confirm your report to save these receipts.'); }
  }
  async function upload(target: Report) {
    if (!files.length) return;
    const body = new FormData(); body.set('source', 'chat'); files.forEach(file => body.append('files', file));
    await api(`/reports/${target.id}/evidence`, { method: 'POST', csrf: session.csrfToken, body });
    if (!alive.current) return;
    setFiles([]); setFeedback(`${files.length} receipt${files.length === 1 ? '' : 's'} saved.`); onUploaded();
  }
  async function send(event: FormEvent) {
    event.preventDefault(); if (occupied) return;
    setLocalError(''); setFeedback('');
    if (message.length > maxLength) { setLocalError(`Keep this message within ${maxLength} characters.`); return; }
    if (policyMode) {
      if (report && files.length) {
        setBusy(true);
        try { await upload(report); } catch (error) { if (alive.current) setLocalError(error instanceof Error ? error.message : 'Upload failed. Your selected files are ready to retry.'); return; }
        finally { if (alive.current) setBusy(false); }
      }
      if (message.trim() && alive.current && await policy.ask(message)) { setMessage(''); onUploaded(); }
    } else if (message.trim()) await describe(event);
    else setFeedback('Add trip details, then confirm your report to save these receipts.');
  }

  async function describe(event: FormEvent) {
    event.preventDefault(); setBusy(true); setFeedback(''); setFields([]);
    try {
      const next = await api<Proposal>('/report-proposals', { method: 'POST', csrf: session.csrfToken, body: { message } });
      if (!alive.current) return;
      setDescription(message); setProposal(next); setHeader(next.header);
    } catch (error) { if (alive.current) onError(error); }
    finally { setBusy(false); }
  }

  async function confirm(event: FormEvent) {
    event.preventDefault(); if (!proposal) return;
    setBusy(true); setFields([]); setFeedback('');
    try {
      const report = await api<Report>('/reports', { method: 'POST', csrf: session.csrfToken,
        body: { proposalToken: proposal.proposalToken, confirmed: true, header } });
      if (!alive.current) return;
      onSaved(report); setProposal(null); setMessage(''); setDescription('');
      setFeedback(`Saved “${report.name}”.`);
      try { await upload(report); } catch (error) { if (alive.current) setLocalError(`Report saved; receipts still need uploading. ${error instanceof Error ? error.message : 'Try again.'}`); }
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) setFields(error.fields);
      else onError(error);
    } finally { setBusy(false); }
  }

  const change = (field: keyof Header, value: string) => setHeader(previous => ({ ...previous, [field]: value }));
  return <section className="w-scout" id="scout-chat" aria-label="Scout chat" tabIndex={-1}>
    {report && <div className="w-scout-title"><ScoutMascot className="w-scout-mark"/><h2>Scout</h2><a href="#selected-report">View report <Icon name="arrow"/></a></div>}
    {!report && <div className="w-chat-intro"><ScoutMascot className="w-intro-mark"/><h1>Unlearn traditional expenses.</h1><p>Receipts, reports and policy. Just ask.</p></div>}
    <PolicyAnswers rows={policy.rows} reportId={report?.id}/>
    {expenseQuestion && <div className="w-scout-message"><p>{expenseQuestion.message}</p><button onClick={() => window.dispatchEvent(new CustomEvent('scout-open-expense', { detail: { reportId: report?.id, expenseId: expenseQuestion.expenseId } }))}>Open expense</button></div>}
    {feedback && <p className="w-success" role="status">{feedback}</p>}
    {proposal && <>
      <p className="w-user-message">{description}</p><p className="w-scout-message" role="status">{proposal.message}</p>
      <form className="w-confirmation" onSubmit={confirm} aria-label="Review report header">
        <h3>Review report details</h3><p className="w-muted">Check the details before saving.</p>
        <label htmlFor="report-name">Report name</label><input id="report-name" value={header.name} onChange={event => change('name', event.target.value)} minLength={3} maxLength={120} required disabled={busy}/>
        <div className="w-date-fields"><div><label htmlFor="report-start">Start date</label><input id="report-start" type="date" value={header.startDate} onChange={event => change('startDate', event.target.value)} min="2000-01-01" max="2100-12-31" required disabled={busy}/></div><div><label htmlFor="report-end">End date</label><input id="report-end" type="date" value={header.endDate} onChange={event => change('endDate', event.target.value)} min="2000-01-01" max="2100-12-31" required disabled={busy}/></div></div>
        <label htmlFor="report-purpose">Business purpose</label><input id="report-purpose" value={header.businessPurpose} onChange={event => change('businessPurpose', event.target.value)} minLength={5} maxLength={500} required disabled={busy}/>
        {fields.length > 0 && <ul className="w-field-errors" role="alert">{fields.map((field, index) => <li key={index}>{field.field}: {field.message}</li>)}</ul>}
        <button className="w-primary" disabled={busy}>Confirm and create report</button>
      </form>
    </>}
    <form onSubmit={event => void send(event)} className="w-chat-composer" aria-busy={occupied}>
      {!report && <div className="w-composer-modes" role="group" aria-label="Message purpose"><button type="button" aria-pressed={mode === 'report'} disabled={occupied} onClick={() => setMode('report')}>Expense report</button><button type="button" aria-pressed={mode === 'policy'} disabled={occupied || files.length > 0} onClick={() => setMode('policy')}>Policy question</button></div>}
      {report && <div className="w-chat-scope"><span>{policy.expenseId ? 'Selected expense' : report.name}</span>{policy.expenseId && <button type="button" className="w-text-button" onClick={() => policy.setExpenseId(null)}>Clear</button>}</div>}
      <label className="w-sr-only" htmlFor="report-description">{policyMode ? 'Message Scout' : 'Describe your report'}</label>
      <textarea ref={input} id="report-description" value={message} onChange={event => setMessage(event.target.value)} maxLength={maxLength} disabled={occupied} rows={3} placeholder={policyMode ? 'Ask about policy…' : 'Where did you go, when, and what was it for?'} onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}/>
      {files.length > 0 && <ul className="w-attachment-list">{files.map((file, index) => <li key={`${file.name}:${index}`}><Icon name="paperclip"/><span>{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} disabled={occupied} onClick={() => setFiles(previous => previous.filter((_, cursor) => cursor !== index))}><Icon name="close"/></button></li>)}</ul>}
      {files.length > 0 && !report && <small className="w-muted">Receipts stay in this tab until you confirm a report.</small>}
      <div className="w-composer-bottom"><div className="w-composer-tools">
        <input className="w-sr-only" tabIndex={-1} ref={fileInput} type="file" accept="image/jpeg,image/png,application/pdf" multiple aria-label="Receipt files" disabled={occupied} onChange={event => { attach(Array.from(event.target.files ?? [])); event.target.value = ''; }}/>
        <button type="button" className="w-icon-button" title="Attach receipts" aria-label="Attach receipts" disabled={occupied} onClick={() => fileInput.current?.click()}><Icon name="paperclip"/></button>
        <button type="button" className={`w-icon-button ${voice.state === 'recording' ? 'is-recording' : ''}`} title={voice.available ? 'Dictate with ElevenLabs' : 'Dictation unavailable'} aria-label={voice.state === 'recording' ? 'Stop recording' : 'Dictate message'} disabled={!active || !voice.available || busy || policy.busy || ['starting', 'transcribing'].includes(voice.state)} onClick={() => void (voice.state === 'recording' ? voice.stop() : voice.start())}><Icon name={voice.state === 'recording' ? 'stop' : 'mic'}/></button>
        {voice.state !== 'idle' && <button type="button" className="w-text-button" onClick={voice.cancel}>Cancel</button>}
      </div><button className="w-send" aria-label={policyMode ? 'Send message' : 'Propose report'} title="Send" disabled={occupied || (!message.trim() && files.length === 0)}>{busy || policy.busy ? '…' : <Icon name="arrow"/>}</button></div>
      {voice.state !== 'idle' && <p className="w-voice-status" role="status">{voice.state === 'recording' ? `Recording · ${voice.seconds}s / 60s` : voice.state === 'starting' ? 'Waiting for microphone…' : 'Transcribing…'}</p>}
      {message.length > maxLength && <p role="alert">Transcript is too long. Edit it to {maxLength} characters before sending.</p>}
    </form>
    {(localError || policy.error || voice.error) && <p className="w-inline-error" role="alert">{localError || policy.error || voice.error}{policy.error && policy.hasAsked && <> <button type="button" className="w-text-button" onClick={onPolicy}>Company policy</button></>}</p>}
  </section>;
}
