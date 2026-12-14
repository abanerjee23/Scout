type Props = { className?: string; working?: boolean };

export default function ScoutMascot({ className = '', working = false }: Props) {
  const classes = ['scout-mascot', className, working ? 'is-working' : ''].filter(Boolean).join(' ');
  return <svg className={classes} viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
    <path className="scout-trail" d="M9 30A24 24 0 0 1 34 7"/>
    <path className="scout-trail-head" d="m34 7 7 1-4 6"/>
    <path className="scout-body" d="M32 58C25 50 14 41 14 28a18 18 0 1 1 36 0c0 13-11 22-18 30Z"/>
    <path className="scout-needle" d="m32 18 5 14-5-3-5 3 5-14Z"/>
    <circle className="scout-eye" cx="25" cy="38" r="1.7"/>
    <circle className="scout-eye" cx="39" cy="38" r="1.7"/>
    <path className="scout-smile" d="M29 44q3 2.5 6 0"/>
  </svg>;
}
