import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, policyVersionLabel, type DemoSession, type Report } from '../api';

export type Expense = { supportingDocumentIds?: string[]; claimLimitGbp?: string | null; id: string; reportId: string; documentId: string; version: number; state: string; facts: Record<string, string | null>; lockedFields: string[]; confirmed: boolean; failureCode: string | null; originalUrl: string; question: { field: string; message: string } | null; calculation: { fullGbp: string; claimGbp: string; excessGbp: string; limitGbp: string | null; outcome: string; policyVersion: string; clauses: string[]; fx: { rate: string; provider: string; date: string } } | null };
type Evidence = { id: string; filename: string; mimeType: string; state: string };
const labels: Record<string, string> = { queued: 'Queued', processing: 'Reading evidence', needs_information: 'Needs information', policy_inactive: 'No applicable active policy', conversion_pending: 'Conversion pending', review: 'Prepared for employee review', approved: 'Approved · facts are immutable', failed: 'Processing stopped', unsupported: 'Category unsupported', unreadable: 'Receipt unreadable', excluded: 'Excluded from claim', conflict: 'Choose one receipt for this Meal', noncompliant: 'Does not meet policy', profile_incomplete: 'Employee profile incomplete' };
const fieldNames: Record<string, string> = { merchant: 'Merchant', receiptDate: 'Receipt date', originalAmount: 'Full receipt total', transactionCurrency: 'Original currency', vatAmount: 'VAT (optional)', category: 'Category', mealType: 'Meal type', journeyType: 'Journey type', origin: 'Origin', destination: 'Destination', departureDate: 'Departure date', returnDate: 'Return date', cabinClass: 'Cabin class', transportType: 'Transport type', businessJourney: 'Business journey', penaltyAmount: 'Cancellation / penalty amount (original currency)' };

type Props = { report: Report; session: DemoSession; refresh: number; onError: (error: unknown) => void; onChanged: () => void };
export default function ExpensePanel({ report, session, refresh, onError, onChanged }: Props) {
  const [rows, setRows] = useState<Expense[]>([]), [documents, setDocuments] = useState<Evidence[]>([]);
  const [selected, setSelected] = useState<string | null>(new URLSearchParams(window.location.search).get('expense')), [document, setDocument] = useState('');
  const [facts, setFacts] = useState<Record<string, string | null>>({}), [confirmed, setConfirmed] = useState(false), [claimLimit, setClaimLimit] = useState('');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [reload, setReload] = useState(0), [total, setTotal] = useState('0.00');
  const [reused, setReused] = useState<{ reportId: string; expenseId: string } | null>(null);
  const editor = useRef<HTMLDivElement>(null), announced = useRef('');
  const active = rows.find(row => row.id === selected);
  useEffect(() => {
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const [data, evidence] = await Promise.all([api<{ expenses: Expense[]; preparedClaimGbp: string }>(`/reports/${report.id}/expenses`, { signal: controller.signal }), api<{ documents: Evidence[] }>(`/reports/${report.id}/evidence`, { signal: controller.signal })]);
        if (controller.signal.aborted) return;
        setRows(data.expenses); setTotal(data.preparedClaimGbp); setDocuments(evidence.documents); setError('');
        const affected = data.expenses.find(row => row.question && !['queued', 'processing', 'excluded'].includes(row.state));
        if (affected && announced.current !== `${affected.id}:${affected.version}:${affected.state}`) {
          announced.current = `${affected.id}:${affected.version}:${affected.state}`; setSelected(affected.id);
          window.dispatchEvent(new CustomEvent('scout-expense-question', { detail: { reportId: report.id, expenseId: affected.id, ...affected.question } }));
        }
        if (!affected && announced.current) {
          announced.current = '';
          window.dispatchEvent(new CustomEvent('scout-expense-question-cleared', { detail: { reportId: report.id } }));
        }
        if (data.expenses.some(row => ['queued', 'processing'].includes(row.state)) || evidence.documents.some(row => ['queued', 'processing'].includes(row.state))) timer = setTimeout(() => void read(), 1500);
      } catch (problem) { if (!controller.signal.aborted) { setError(problem instanceof Error ? problem.message : 'Expenses unavailable.'); if (problem instanceof ApiError && [401, 403].includes(problem.status)) onError(problem); } }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void read(); return () => { controller.abort(); clearTimeout(timer); };
  }, [report.id, refresh, reload]);
  useEffect(() => {
    if (active) { setFacts(active.facts); setConfirmed(active.confirmed); setClaimLimit(active.claimLimitGbp || ''); }
  }, [active?.id, active?.version, active?.state]);
  useEffect(() => {
    function open(event: Event) { const value = (event as CustomEvent).detail; if (value.reportId === report.id) { setSelected(value.expenseId); requestAnimationFrame(() => editor.current?.scrollIntoView({ block: 'start' })); } }
    window.addEventListener('scout-open-expense', open); return () => window.removeEventListener('scout-open-expense', open);
  }, [report.id]);
  useEffect(() => { if (active?.question) { documentElementFocus(active.question.field); if (window.matchMedia('(max-width: 700px)').matches) editor.current?.scrollIntoView({ block: 'start' }); } }, [active?.id, active?.version, active?.state]);
  function documentElementFocus(field: string) { window.document.getElementById(`expense-${field}`)?.focus({ preventScroll: true }); }
  async function action(path: string, body: unknown, method = 'POST') {
    setBusy(true); setError('');
    try { const result = await api<{ expense?: Expense } & Partial<Expense>>(path, { method, csrf: session.csrfToken, body }); if (result.expense) { if (result.expense.reportId !== report.id) { setReused({ reportId: result.expense.reportId, expenseId: result.expense.id }); } else { setSelected(result.expense.id); setReused(null); } } setReload(value => value + 1); onChanged(); }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Expense update failed.'); if (problem instanceof ApiError && [401, 403].includes(problem.status)) onError(problem); }
    finally { setBusy(false); }
  }
  function save(event: FormEvent) { event.preventDefault(); if (active) void action(`/expenses/${active.id}`, { version: active.version, facts: Object.fromEntries(Object.entries(facts).filter(([key]) => visible.includes(key))), confirmed, claimLimitGbp: facts.category === 'meals' ? claimLimit || null : null }, 'PATCH'); }
  const options: Record<string, string[]> = { category: ['meals', 'air', 'groundTransport'], mealType: ['breakfast', 'lunch', 'dinner'], journeyType: ['oneWay', 'return'], cabinClass: ['economy', 'premiumEconomy', 'business'], transportType: ['taxi', 'publicTransport'], businessJourney: ['yes', 'no'] };
  const specific: Record<string, string[]> = { meals: ['mealType'], air: ['journeyType', 'origin', 'destination', 'departureDate', ...(facts.journeyType === 'return' ? ['returnDate'] : []), 'cabinClass'], groundTransport: ['transportType', 'origin', 'destination', 'businessJourney', 'penaltyAmount'] };
  const visible = ['category', 'merchant', 'receiptDate', 'originalAmount', 'transactionCurrency', 'vatAmount', ...(specific[facts.category || ''] || [])];
  const receipt = documents.find(item => item.id === active?.documentId);
  return <section className="w-expenses" aria-label="Expense workspace">
    <h3>Expenses</h3><p className="w-muted">Select a receipt to prepare an expense. Check the extracted facts against the original before confirming your claim.</p>
    {reused && <p role="status">This original already belongs to an expense in another report. No second expense or claim was created. <a href={`/?report=${encodeURIComponent(reused.reportId)}&expense=${encodeURIComponent(reused.expenseId)}`}>Open existing expense</a></p>}
    {loading && <p role="status">Loading saved expenses…</p>}
    {error && <p role="alert">{error} <button onClick={() => setReload(value => value + 1)}>Reload saved data</button></p>}
    <label htmlFor="expense-receipt-select">Selected receipt</label><select id="expense-receipt-select" value={document} onChange={event => setDocument(event.target.value)} disabled={busy}><option value="">Choose validated evidence</option>{documents.filter(item => item.state === 'validated').map(item => <option key={item.id} value={item.id}>{item.filename}</option>)}</select>
    <button disabled={busy || !document} onClick={() => void action(`/reports/${report.id}/expenses`, { documentId: document })}>Prepare selected receipt</button>
    {!loading && !rows.length && <p>No expenses yet. Originals remain private and retained.</p>}
    <ul className="w-expense-lines">{rows.map(row => <li key={row.id}><button onClick={() => { setSelected(row.id); window.dispatchEvent(new CustomEvent('scout-expense-selected', { detail: { reportId: report.id, expenseId: row.id } })); }} aria-pressed={row.id === selected}><span className="w-line-description"><strong>{row.facts.merchant || 'Receipt awaiting facts'}</strong><small>{labels[row.state] || row.state}</small></span>{row.calculation && <span className="w-line-amount">Claim £{row.calculation.claimGbp}</span>}</button></li>)}</ul>
    <p className="w-draft-total">Prepared claim total: £{total} — approval is recorded separately.</p>
    {active && <div className="w-expense-editor" ref={editor}><a className="w-mobile-return" href="#scout-chat">Back to Scout and your question</a>
      <div className="w-receipt-view"><h4>Original receipt</h4>{receipt?.mimeType.startsWith('image/') ? <img src={active.originalUrl.replace('/original', '/preview')} alt="Selected original receipt"/> : receipt?.mimeType === 'application/pdf' ? <p>PDF originals are retained unchanged. Inline PDF viewing is unavailable here; download the original PDF to inspect it in your browser or PDF reader beside these facts.</p> : <p>Original retained.</p>}<a href={active.originalUrl}>Download original receipt</a></div>
      <form onSubmit={save} aria-label="Correct expense facts"><fieldset disabled={active.state === 'approved'}><h4>{labels[active.state] || active.state}</h4>{active.question && <p className="w-scout-message">Scout: {active.question.message}</p>}{active.failureCode && <p role="status">{active.failureCode}. Your original and saved corrections are retained.</p>}
        {Object.entries(fieldNames).filter(([key]) => visible.includes(key)).map(([key, label]) => <div key={key}><label htmlFor={`expense-${key}`}>{label}{active.lockedFields.includes(key) ? ' · human locked' : ''}</label>{key in options ? <select id={`expense-${key}`} value={facts[key] ?? ''} onChange={event => { setFacts(previous => ({ ...previous, [key]: event.target.value || null })); setConfirmed(false); }} disabled={busy}><option value="">Confirm from receipt</option>{options[key].map(option => <option key={option} value={option}>{option}</option>)}</select> : <input id={`expense-${key}`} type={['receiptDate', 'departureDate', 'returnDate'].includes(key) ? 'date' : 'text'} value={facts[key] ?? ''} maxLength={200} onChange={event => { setFacts(previous => ({ ...previous, [key]: event.target.value || null })); setConfirmed(false); }} disabled={busy}/>}</div>)}
        <label><input id="expense-confirm-facts" type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy}/>I checked these facts against the original receipt, including uncertainty{facts.category === 'meals' ? ', and this is one final restaurant receipt.' : '. Supporting evidence establishes required travel details.'}</label>
        {facts.category === 'meals' && <label>Optional reduced claim (GBP)<input inputMode="decimal" value={claimLimit} onChange={event => setClaimLimit(event.target.value)} placeholder="Blank uses the policy calculation"/><span>The claim stays within the policy limit. The original receipt total is preserved.</span></label>}
        <button disabled={busy}>Save corrections</button><button type="button" disabled={busy} onClick={() => void action(`/expenses/${active.id}/recheck`, { version: active.version })}>Recheck saved facts</button><button type="button" disabled={busy} onClick={() => void action(`/expenses/${active.id}/extract`, { version: active.version })}>Retry extraction</button>
        <button type="button" disabled={busy} onClick={() => void action(`/expenses/${active.id}`, { version: active.version, facts: {}, confirmed: active.confirmed, excluded: active.state !== 'excluded' }, 'PATCH')}>{active.state === 'excluded' ? 'Restore candidate' : 'Exclude from claim'}</button>
        {active.state === 'conflict' && <button type="button" disabled={busy} onClick={() => void action(`/expenses/${active.id}/choose`, { version: active.version })}>Choose this receipt and exclude conflicting Meals</button>}
        {facts.category !== 'meals' && <fieldset><legend>Supporting evidence</legend><p>A booking confirmation can establish journey or cabin details. The selected receipt remains required.</p>{documents.filter(value => value.state === 'validated' && value.id !== active.documentId).map(value => <label key={value.id}><input type="checkbox" checked={active.supportingDocumentIds?.includes(value.id) || false} disabled={busy} onChange={event => void action(`/expenses/${active.id}/supporting-evidence`, { version: active.version, documentIds: event.target.checked ? [...(active.supportingDocumentIds || []), value.id] : (active.supportingDocumentIds || []).filter(id => id !== value.id) }, 'PUT')}/>{value.filename} <a href={`/api/documents/${value.id}/original`}>Inspect original</a></label>)}</fieldset>}
        {active.calculation && <dl><dt>Full receipt GBP</dt><dd>£{active.calculation.fullGbp}</dd><dt>Claim</dt><dd>£{active.calculation.claimGbp}</dd><dt>Excess</dt><dd>£{active.calculation.excessGbp}</dd><dt>Outcome</dt><dd>{active.calculation.outcome} · {active.calculation.clauses.join(', ')}</dd><dt>FX</dt><dd>{active.calculation.fx.provider} · {active.calculation.fx.rate} · {active.calculation.fx.date}</dd><dt>Policy version</dt><dd>{policyVersionLabel(active.calculation.policyVersion)}</dd></dl>}
      </fieldset></form></div>}
  </section>;
}
