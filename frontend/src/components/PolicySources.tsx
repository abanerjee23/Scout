import { useEffect, useState } from 'react';
import { api, policyDisplayText, policyVersionLabel } from '../api';
import PolicyText from './PolicyText';

type Clause = { id: string; title: string; text: string; source: string };
const sectionNames: Record<string, string> = { GEN: 'General requirements', AIR: 'Air travel', MEAL: 'Meals', CUR: 'Currency & conversion', GROUND: 'Ground transport' };
export default function PolicySources({ refresh }: { refresh: number }) {
  const [source, setSource] = useState<{ status: string; version: string | null; effectiveDate?: string; clauses: Clause[]; message?: string } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api<NonNullable<typeof source>>('/policy', { signal: controller.signal }).then(value => { if (!controller.signal.aborted) { setSource(value); setError(''); } }).catch(value => { if (!controller.signal.aborted) setError(value instanceof Error ? value.message : 'Policy unavailable.'); });
    return () => controller.abort();
  }, [refresh]);
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (source && /^policy-(?:section-)?[A-Z]+(?:-\d+)?$/.test(hash)) document.getElementById(hash)?.scrollIntoView();
  }, [source]);
  const sections = [...new Set(source?.clauses.map(clause => clause.id.split('-')[0]) ?? [])];
  return <section className="w-page w-policy" aria-label="Policy sources">
    <h1>Expense policy</h1><p className="w-page-lead">{source?.version ? policyVersionLabel(source.version) : 'Current policy'}</p>
    {error ? <p role="alert">{error}</p> : !source ? <p role="status">Loading policy…</p> : source.status !== 'active' ? <p>{source.message}</p> : <div className="w-policy-layout">
      <nav className="w-policy-index" aria-label="Policy sections"><span>On this page</span>{sections.map(section => <a key={section} href={`#policy-section-${section}`}>{sectionNames[section] ?? section}</a>)}</nav>
      <div className="w-policy-document">{sections.map(section => <section id={`policy-section-${section}`} key={section}><h2>{sectionNames[section] ?? section}</h2>{source.clauses.filter(clause => clause.id.startsWith(`${section}-`)).map(clause => <article id={`policy-${clause.id}`} key={clause.id}><h3><span>{clause.id}</span>{clause.title}</h3><PolicyText text={policyDisplayText(clause.text)}/></article>)}</section>)}<p className="w-policy-source">Source: {[...new Set(source.clauses.map(clause => policyDisplayText(clause.source)))].join(', ')}</p></div>
    </div>}
  </section>;
}
