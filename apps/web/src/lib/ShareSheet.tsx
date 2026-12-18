import { useEffect, useRef, useState } from 'react';
import { Loading } from './Shimmer';

/**
 * A dialog that shows a share image and the ways to send it:
 * the phone's own share menu (image + text), WhatsApp, Telegram, X, download, copy link.
 */
export function ShareSheet({ heading, make, text, url, fileName, onClose }: {
  heading: string; make: () => Promise<Blob>; text: string; url: string; fileName: string; onClose: () => void;
}) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [src, setSrc] = useState('');
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true, href = '';
    make().then((b) => { if (!live) return; href = URL.createObjectURL(b); setBlob(b); setSrc(href); })
      .catch(() => live && setErr('Could not make the image. You can still share the link.'));
    return () => { live = false; if (href) URL.revokeObjectURL(href); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- one image per opening
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    box.current?.focus();
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const file = blob ? new File([blob], fileName, { type: 'image/png' }) : null;
  const canShareFile = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const full = `${text} ${url}`;
  const flash = (m: string) => { setNote(m); setTimeout(() => setNote(''), 2200); };

  const shareNative = async () => {
    try {
      if (canShareFile) await navigator.share({ files: [file!], text: full });
      else await navigator.share({ text, url });
    } catch (e) { if ((e as Error).name !== 'AbortError') flash('Sharing did not work here. Try download instead.'); }
  };
  const download = () => {
    if (!src) return;
    const a = document.createElement('a'); a.href = src; a.download = fileName; a.click();
    flash('Image saved. Attach it to your post or story.');
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(full); flash('Copied.'); } catch { flash('Could not copy.'); }
  };
  const enc = encodeURIComponent;

  return (
    <div className="sh-back" onClick={onClose}>
      <div className="sh" role="dialog" aria-modal="true" aria-label={heading} tabIndex={-1} ref={box} onClick={(e) => e.stopPropagation()}>
        <div className="sh-head"><h3>{heading}</h3><button className="sh-x" onClick={onClose} aria-label="Close">×</button></div>
        <div className="sh-img">{src ? <img src={src} alt="Share image preview" /> : err ? <span className="muted">{err}</span> : <Loading as="span" text="Making your image…" />}</div>
        <div className="sh-acts">
          {'share' in navigator && <button className="btn primary" onClick={shareNative} disabled={!blob && !err}>Share{canShareFile ? ' image' : ''}</button>}
          <a className="btn sh-wa" href={`https://wa.me/?text=${enc(full)}`} target="_blank" rel="noreferrer">WhatsApp</a>
          <a className="btn" href={`https://t.me/share/url?url=${enc(url)}&text=${enc(text)}`} target="_blank" rel="noreferrer">Telegram</a>
          <a className="btn" href={`https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`} target="_blank" rel="noreferrer">X</a>
          <button className="btn" onClick={download} disabled={!src}>Download image</button>
          <button className="btn" onClick={copy}>Copy text</button>
        </div>
        <p className="muted sh-note" role="status">{note || 'WhatsApp, Telegram and X share the text and link. To post the picture, use Share image on your phone, or download it and attach it.'}</p>
      </div>
    </div>
  );
}
