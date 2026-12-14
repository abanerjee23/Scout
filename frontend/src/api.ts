export type Persona = 'employee' | 'manager';
export type DemoSession = {
  persona: Persona; profile: { id: string; displayName: string; grade?: string };
  csrfToken: string; expiresAt: string;
};
export function policyVersionLabel(value: string): string {
  const match = value.match(/^(?:synthetic-(?:te|meals)|travel-expense)-(\d+\.\d+):(\d{4}-\d{2}-\d{2})$/i);
  return match ? `Policy ${match[1]} · effective ${new Date(`${match[2]}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}` : value;
}
export function gradeName(grade?: string): string {
  const names: Record<string, string> = { A: 'Analyst', B: 'Senior Analyst', C: 'Manager' };
  return grade ? names[grade] ?? `Grade ${grade}` : 'Employee';
}
export function profileName(value: string): string {
  const name = value.replace(/^(?:demo|sample|test)\s+/i, '').trim();
  if (/^employee$/i.test(name)) return 'Maya Chen';
  if (/^manager$/i.test(name)) return 'Jordan Ellis';
  return name;
}
export function policyDisplayText(value: string): string {
  return value
    .replace(/\bunloop\b/gi, 'Scout')
    .replaceAll('Synthetic Travel & Expense Policy', 'Travel & Expense Policy')
    .replace(/\n\nThe demo uses an Employee\/Manager toggle[^]*$/, '')
    .replace(
      /^Cabin entitlement is determined[^]*?(?=\n\nIf the profile)/m,
      'Cabin entitlement uses the employee grade stored in the profile associated with the expense. The grade cannot be changed in the expense workflow. A connected Gmail address, typed email or role selection does not establish an employee grade.',
    )
    .replace('in the POC.', 'under this policy.')
    .replace(
      'No additional amount cap applies to eligible Taxi or Public Transport in this synthetic demo. This rule requires explicit owner approval before activation.',
      'No additional amount cap applies to eligible Taxi or Public Transport under this policy.',
    );
}
export type Header = { name: string; startDate: string; endDate: string; businessPurpose: string };
export type Report = Header & { id: string; status: 'draft' | 'submitted' | 'partially_approved' | 'approved'; version: number; currency: 'GBP'; createdAt: string };
export type Proposal = {
  header: Header; proposalToken: string; message: string; questions: string[];
  ready: boolean; parser: 'deterministic-v1';
};

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields: { field: string; message: string }[] = []) {
    super(message);
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; csrf?: string; signal?: AbortSignal } = {}): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), options.body instanceof Blob ? 45000 : options.body instanceof FormData ? 180000 : 10000);
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) controller.abort();
  try {
    const response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET', credentials: 'same-origin', cache: 'no-store',
      headers: { ...(options.body instanceof Blob ? { 'Content-Type': options.body.type } : options.body !== undefined && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(options.csrf ? { 'X-CSRF-Token': options.csrf } : {}) },
      body: options.body === undefined ? undefined : options.body instanceof FormData || options.body instanceof Blob ? options.body : JSON.stringify(options.body), signal: controller.signal,
    });
    const data = await response.json();
    if (!response.ok) throw new ApiError(response.status, data.error?.code ?? 'request_failed',
      data.error?.message ?? 'The request failed. Try again.', data.fields ?? []);
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (options.signal?.aborted) throw error;
    throw new ApiError(0, 'connection_failed', 'Cannot reach the workspace. Check the connection and try again.');
  } finally {
    window.clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
}

let bootstrap: Promise<DemoSession> | null = null;
const SESSION_STARTED = 'unloop-demo-started';
export function rememberSession() { window.sessionStorage.setItem(SESSION_STARTED, 'true'); }
export function loadSession(): Promise<DemoSession> {
  // React StrictMode can mount twice; share bootstrap to avoid orphan sessions.
  if (!bootstrap) bootstrap = api<DemoSession>('/session').catch(error => {
    if (error instanceof ApiError && error.code === 'session_required') {
      if (window.sessionStorage.getItem(SESSION_STARTED) === 'true')
        throw new ApiError(401, 'session_expired', 'Your session ended. Start a new one to continue.');
      return api<DemoSession>('/session', { method: 'POST', body: {} });
    }
    throw error;
  }).then(value => { rememberSession(); return value; }).finally(() => { bootstrap = null; });
  return bootstrap;
}

export const dateLabel = (value: string) => new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${value}T00:00:00Z`));
