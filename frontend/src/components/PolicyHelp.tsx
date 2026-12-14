import { useEffect, useRef, useState } from 'react';
import { api, policyDisplayText, policyVersionLabel, type DemoSession, type Report } from '../api';

export type Question = { id: string; state: string; question: string; policyVersion: string; expenseId: string | null; failureCode: string | null; message: string | null; result: { state: string; answer: string; citations: { clauseId: string; quote: string }[]; passages: { id: string; title: string; text: string }[] } | null };
export function usePolicyConversation(session: DemoSession, reportId?: string, selectedLineId: string | null = null) {
  const [conversationId] = useState(() => { const id = new URLSearchParams(window.location.search).get('chat'); return id && /^[0-9a-f-]{36}$/i.test(id) ? id : crypto.randomUUID(); });
  const [hasAsked, setHasAsked] = useState(false);
  const [expenseId, setExpenseId] = useState<string | null>(null);
  const [rows, setRows] = useState<Question[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false), [refresh, setRefresh] = useState(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const pending = useRef<{ fingerprint: string; id: string } | null>(null);
  const path = reportId ? `/reports/${reportId}/policy-questions` : '/policy-questions';
  const readPath = reportId ? path : `${path}?conversationId=${conversationId}`;
  const scope = useRef(path); scope.current = path;
  useEffect(() => {
    setRows([]); setExpenseId(null); setError('');
    function opened(event: Event) { const value = (event as CustomEvent).detail; if (value.reportId === reportId) setExpenseId(value.expenseId); }
    const events = ['scout-open-expense', 'scout-expense-selected', 'scout-expense-question']; events.forEach(name => window.addEventListener(name, opened)); return () => events.forEach(name => window.removeEventListener(name, opened));
  }, [reportId]);
  useEffect(() => {
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try { const data = await api<{ questions: Question[] }>(readPath, { signal: controller.signal }); if (controller.signal.aborted) return; setRows(data.questions); setError(''); if (data.questions.some(value => ['queued', 'processing'].includes(value.state))) timer = setTimeout(() => void read(), 1500); }
      catch (value) { if (!controller.signal.aborted) { setError(value instanceof Error ? value.message : 'Saved guidance unavailable.'); timer = setTimeout(() => void read(), 5000); } }
    }
    void read(); return () => { controller.abort(); clearTimeout(timer); };
  }, [readPath, refresh]);
  async function ask(question: string) {
    if (!question.trim() || busy) return false;
    setHasAsked(true); setBusy(true); setError(''); const fingerprint = JSON.stringify([path, question.trim(), expenseId, selectedLineId]);
    if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, id: crypto.randomUUID() };
    try {
      await api(path, { method: 'POST', csrf: session.csrfToken, body: { conversationId: reportId ? null : conversationId, requestId: pending.current.id, question: question.trim(), expenseId: session.persona === 'employee' ? expenseId : null, submittedLineId: session.persona === 'manager' ? selectedLineId : null } });
      if (!mounted.current || scope.current !== path) return false;
      if (!reportId) window.history.replaceState({}, '', `?chat=${conversationId}`);
      pending.current = null; setRefresh(value => value + 1); return true;
    } catch (value) { if (mounted.current && scope.current === path) setError(value instanceof Error ? value.message : 'Guidance unavailable. Inspect the policy sources and retry.'); return false; }
    finally { if (mounted.current) setBusy(false); }
  }
  return { rows, error, busy, hasAsked, expenseId, setExpenseId, ask };
}

export function PolicyAnswers({ rows, reportId }: { rows: Question[]; reportId?: string }) {
  return <div className="w-policy-conversation" aria-label="Policy conversation">{rows.map(value => <article key={value.id}>
    <p className="w-user-message">{value.question}</p><div className="w-scout-message"><small className="w-muted">{policyVersionLabel(value.policyVersion)}</small>
      {value.expenseId && <button className="w-text-button" onClick={() => window.dispatchEvent(new CustomEvent('scout-open-expense', { detail: { reportId, expenseId: value.expenseId } }))}>View expense</button>}
      {value.result ? <><p>{policyDisplayText(value.result.answer)}</p>{value.result.citations.length > 0 && <details className="w-citations"><summary>Sources · {value.result.citations.length}</summary>{value.result.citations.map((citation, index) => <div key={index}><strong>{citation.clauseId}</strong><blockquote>{policyDisplayText(citation.quote)}</blockquote><a href={`?view=policy#policy-${citation.clauseId}`}>Read current policy</a></div>)}</details>}</> : value.message ? <p>{policyDisplayText(value.message)}</p> : <p role="status">Checking the policy…</p>}
      <a className="w-policy-answer-link" href={`?view=policy${value.result?.citations[0] ? `#policy-${value.result.citations[0].clauseId}` : ''}`}>Company policy</a>
    </div></article>)}</div>;
}

export default function PolicyHelp({ report, session, selectedLineId = null }: { report: Pick<Report, 'id'>; session: DemoSession; selectedLineId?: string | null }) {
  const [question, setQuestion] = useState('');
  const policy = usePolicyConversation(session, report.id, selectedLineId);
  return <section className="w-evidence" aria-label="Policy help"><h3>Ask about policy</h3>
    <PolicyAnswers rows={policy.rows} reportId={report.id}/>
    <form onSubmit={event => { event.preventDefault(); void policy.ask(question).then(sent => { if (sent) setQuestion(''); }); }}><label htmlFor="policy-question">Your policy question</label><textarea placeholder="What does the policy say about…" rows={2} id="policy-question" maxLength={800} value={question} onChange={event => setQuestion(event.target.value)} disabled={policy.busy}/>{session.persona === 'manager' && selectedLineId && <p className="w-muted">Using the selected submitted line.</p>}<button disabled={policy.busy || !question.trim()}>{policy.busy ? 'Sending…' : 'Ask policy'}</button></form>
    {policy.error && <p role="alert">{policy.error}{policy.hasAsked && <> <a href="?view=policy">Company policy</a></>}</p>}
  </section>;
}
