import { type Report } from '../api';

type Props = { policyChats: {id: string; name: string; createdAt: string}[]; onPolicySelect: (id: string) => void; selectedChatId: string | null; reports: Report[]; selectedId?: string; loading: boolean; onSelect: (id: string) => void };
export default function ReportList({ policyChats, onPolicySelect, selectedChatId, reports, selectedId, loading, onSelect }: Props) {
  const chats = [...reports.map(report => ({ ...report, kind: 'report' })), ...policyChats.map(chat => ({...chat, kind: 'policy'}))].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return <aside className="w-report-list" aria-label="Your reports">
    <h2>Past Chats</h2>
    {loading ? <p role="status">Loading…</p> : chats.length === 0 ? <p className="w-list-empty">No saved reports yet.</p> :
      <ul>{chats.map(report => <li key={report.id}><button className="w-report-link" title={report.name} aria-pressed={report.kind === 'report' ? selectedId === report.id : selectedChatId === report.id} onClick={() => report.kind === 'report' ? onSelect(report.id) : onPolicySelect(report.id)}>{report.name}</button></li>)}</ul>}
  </aside>;
}
