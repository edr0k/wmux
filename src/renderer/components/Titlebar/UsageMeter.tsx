import React, { useEffect, useState } from 'react';
import type { ProviderUsage } from '../../../shared/types';

const NAMES: Record<ProviderUsage['provider'], string> = { claude: 'Claude', codex: 'Codex' };
const POLL_MS = 60_000;

/** Fork: plan usage of each connected provider (Claude, Codex), always visible in the titlebar. */
export default function UsageMeter() {
  const [usage, setUsage] = useState<ProviderUsage[]>([]);

  useEffect(() => {
    let alive = true;
    const load = () => {
      window.wmux?.system?.getUsage?.()
        .then((u: ProviderUsage[]) => { if (alive && Array.isArray(u)) setUsage(u); })
        .catch(() => { /* keep the last reading */ });
    };
    load();
    const timer = setInterval(load, POLL_MS);
    window.addEventListener('focus', load);
    return () => { alive = false; clearInterval(timer); window.removeEventListener('focus', load); };
  }, []);

  if (usage.length === 0) return null;
  return (
    <div className="usage-meter">
      {usage.map((u) => (
        <span
          key={u.provider}
          className="usage-meter__provider"
          title={u.windows.map((w) => `${NAMES[u.provider]} ${w.label}: ${Math.round(w.usedPercent)}%`
            + (w.resetsAt ? ` (reinicia ${new Date(w.resetsAt * 1000).toLocaleString()})` : '')).join('\n')}
        >
          <span className="usage-meter__name">{NAMES[u.provider]}</span>
          {u.windows.map((w) => (
            <span
              key={w.label}
              className={`usage-meter__window${w.usedPercent >= 90 ? ' usage-meter__window--hot' : w.usedPercent >= 70 ? ' usage-meter__window--warm' : ''}`}
            >
              {w.label} {Math.round(w.usedPercent)}%
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}
