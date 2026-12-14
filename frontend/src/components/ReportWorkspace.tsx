import { dateLabel, type Report, type DemoSession } from '../api';
import EvidencePanel from './EvidencePanel';
import ExpensePanel from './ExpensePanel';
import Icon from './Icon';
import SubmissionPanel from './SubmissionPanel';

export default function ReportWorkspace({ report, loading, session, refresh, onUploaded, onError }: { report: Report | null; loading: boolean; session: DemoSession; refresh: number; onUploaded: () => void; onError: (error: unknown) => void }) {
  return <section className="w-report-workspace" id="selected-report" aria-label="Selected report">
    {loading ? <p role="status">Opening report…</p> : report ? <>
      <div className="w-paper-title"><span className="w-draft-badge">{report.status.replaceAll('_', ' ')}</span><h2>{report.name}</h2><p>{dateLabel(report.startDate)} – {dateLabel(report.endDate)}</p></div>
      <dl className="w-saved-details"><div><dt>Business purpose</dt><dd>{report.businessPurpose}</dd></div><div><dt>Report currency</dt><dd>GBP</dd></div></dl>
      <ExpensePanel key={`expenses:${report.id}`} report={report} session={session} refresh={refresh} onChanged={onUploaded} onError={onError}/>
      <EvidencePanel key={report.id} report={report} session={session} source="workspace" refresh={refresh} onUploaded={onUploaded} onError={onError}/>
      <SubmissionPanel key={`submission:${report.id}`} report={report} session={session} refresh={refresh} onChanged={onUploaded}/>
    </> : <div className="w-workspace-empty"><div className="w-paper-symbol"><Icon name="report" style={{ width: 30, height: 30 }}/></div>
      <h2>Your report starts here</h2><p>Start the conversation with Scout. Your report, receipts and policy checks will come together in this workspace.</p><ol className="w-start-steps"><li><span>1</span>Describe your trip and confirm the details</li><li><span>2</span>Add receipts and review the facts</li><li><span>3</span>Choose the claims to submit</li></ol>
    </div>}
  </section>;
}
