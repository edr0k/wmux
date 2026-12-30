import React, { useState } from 'react';
import { useT } from '../../i18n';
import { fitToViewport } from './fit-viewport';

export interface LoginChoice {
  key: string;
  label: string;
  selected: boolean;
  pick: () => void;
}

/**
 * Fork: "Login ▶" submenu shared by the project and workspace menus. Lists the
 * choices as radio items and can create a new profile inline (Electron has no
 * window.prompt). A new profile is picked right away.
 */
export default function LoginSubmenu({ choices, onCreate, onDone }: {
  choices: LoginChoice[];
  onCreate: (name: string) => void;
  /** Close the owning menu. */
  onDone: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const current = choices.find((c) => c.selected);

  const submit = () => {
    const name = draft?.trim();
    setDraft(null);
    if (name) onCreate(name);
    onDone();
  };

  return (
    <div
      className="ctx-menu__item ctx-menu__item--has-sub"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => { if (draft === null) setOpen(false); }}
      role="menuitem"
      aria-haspopup="true"
      title={t('sidebar.loginHint')}
    >
      {t('sidebar.login')}: {current?.label ?? '—'} ▶
      {open && (
        <div className="ctx-menu__submenu" ref={fitToViewport}>
          {choices.map((c) => (
            <div
              key={c.key}
              className="ctx-menu__item"
              role="menuitemradio"
              aria-checked={c.selected}
              onClick={(e) => { e.stopPropagation(); c.pick(); onDone(); }}
            >
              {c.selected ? '● ' : '○ '}{c.label}
            </div>
          ))}
          {draft === null ? (
            <div className="ctx-menu__item" role="menuitem" onClick={(e) => { e.stopPropagation(); setDraft(''); }}>
              {t('sidebar.newLogin')}
            </div>
          ) : (
            <div className="ctx-menu__rename-row" onClick={(e) => e.stopPropagation()}>
              <input
                autoFocus
                className="ctx-menu__rename-input"
                placeholder={t('sidebar.newLoginPlaceholder')}
                value={draft}
                maxLength={40}
                onChange={(e) => setDraft(e.target.value.replace(/[^\p{L}\p{N} _.-]/gu, ''))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submit();
                  if (e.key === 'Escape') { setDraft(null); onDone(); }
                }}
                onBlur={submit}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
