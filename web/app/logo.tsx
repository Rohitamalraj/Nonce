// Nonce mark: a lowercase "n" drawn as one continuous stroke, with a yellow square
// on its shoulder: the one person, the one reward ("number used once").
export const N_PATH = "M14 50 V26 C14 15.5 21.5 10 31 10 C40.5 10 48 15.5 48 26 V50";

export function LogoMark({ size = 28, dot = true, className = "" }: { size?: number; dot?: boolean; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <path d={N_PATH} fill="none" stroke="currentColor" strokeWidth={11} strokeLinecap="square" />
      {dot && <rect x={44} y={2} width={14} height={14} fill="var(--yellow)" stroke="var(--ink)" strokeWidth={2.5} />}
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="brand">
      <LogoMark size={26} />
      <span>nonce</span>
    </span>
  );
}
