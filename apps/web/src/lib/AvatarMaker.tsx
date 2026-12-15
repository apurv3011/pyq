import { useMemo, useState } from 'react';
import { avatarDataUri, decodeAvatar, DEFAULT_AVATAR, encodeAvatar, isAvatarCode, PARTS, randomAvatar, type AvatarPart, type AvatarSpec } from './avatar';

/** pick hair, face, colours and extras; returns the avatar code on save */
export function AvatarMaker({ initial, onSave, onCancel }: { initial?: string; onSave: (code: string) => void; onCancel: () => void }) {
  const [a, setA] = useState<AvatarSpec>(() => (isAvatarCode(initial) ? decodeAvatar(initial) : randomAvatar()));
  const [part, setPart] = useState<AvatarPart>('h');
  const cur = PARTS.find((p) => p.key === part)!;
  const preview = useMemo(() => avatarDataUri(a), [a]);
  const set = (k: AvatarPart, v: number) => setA((x) => ({ ...x, [k]: v }));
  return (
    <div className="am" role="group" aria-label="Create your avatar">
      <div className="am-top">
        <img className="am-preview" src={preview} alt="Avatar preview" />
        <div className="am-actions">
          <button type="button" className="btn" onClick={() => setA(randomAvatar())}>🎲 Randomize</button>
          <button type="button" className="btn" onClick={() => setA(DEFAULT_AVATAR)}>Reset</button>
        </div>
      </div>
      <div className="am-parts" role="tablist">
        {PARTS.map((p) => (
          <button type="button" role="tab" aria-selected={p.key === part} key={p.key} className={p.key === part ? 'on' : ''} onClick={() => setPart(p.key)}>{p.label}</button>
        ))}
      </div>
      <div className={'am-opts ' + cur.kind} role="radiogroup" aria-label={cur.label}>
        {cur.options.map((o, i) => (
          <button type="button" role="radio" aria-checked={a[part] === i} key={i} className={a[part] === i ? 'on' : ''} onClick={() => set(part, i)}
            title={cur.kind === 'shape' ? o : undefined} aria-label={cur.kind === 'shape' ? o : `${cur.label} ${i + 1}`}>
            {cur.kind === 'color'
              ? <i style={{ background: o }} />
              : <img src={avatarDataUri({ ...a, [part]: i })} alt="" />}
          </button>
        ))}
      </div>
      <div className="row">
        <button type="button" className="btn primary" onClick={() => onSave(encodeAvatar(a))}>Use this avatar</button>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
