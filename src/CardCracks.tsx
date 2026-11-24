export function CardCracks({ strain, spreading = false }: { strain: number; spreading?: boolean }) {
  const stage = Math.min(4, strain);
  if (stage === 0) return null;
  return <svg className={`card-cracks strain-${stage} ${spreading ? "is-spreading" : ""}`} viewBox="0 0 370 500" aria-hidden="true">
    <g className="crack crack-one"><path d="M370 96 329 122 301 158 276 169 252 205" /><path d="m301 158 17 30 2 35" /></g>
    {stage >= 2 && <g className="crack crack-two"><path d="m252 205-33 25-14 42-39 31" /><path d="m219 230-35-8-27 14" /><path d="m205 272 26 28 4 33" /></g>}
    {stage >= 3 && <g className="crack crack-three"><path d="m166 303-28 32-45 10-31 37-62 18" /><path d="m138 335 5 45-19 34" /><path d="m93 345-17-31-31-18" /></g>}
    {stage >= 4 && <g className="crack crack-four"><path d="m235 333 31 25 9 41 42 34 53 15" /><path d="m275 399-28 27-7 42" /><path d="m317 433 17-31 30-19" /></g>}
  </svg>;
}
