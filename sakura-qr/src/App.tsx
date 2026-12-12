import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { shareLink } from './share.ts';
import { linkFromQuery, useReducedMotion } from './hooks.ts';
import { encodeQR } from './qr.ts';
import { parseUrlInput } from './url.ts';
import { LEAF_SWATCHES, SEASONS, scenePalette, type Season } from './palettes.ts';
import { Ambience } from './audio.ts';
import type { View } from './scene/SakuraScene.ts';
import { Stage } from './components/Stage.tsx';
import { RadioGroup } from './components/RadioGroup.tsx';
import { BlossomMark, LinkIcon, ShareIcon, SpeakerIcon, TapIcon } from './components/icons.tsx';

/** The creator's profile: only a demo seed, replaced by whatever link is entered. */
export const DEMO_URL = 'https://www.instagram.com/abdou.designn/';
const CREDIT_URL = 'https://www.instagram.com/abdou.designn/';

export default function App() {
  const [url, setUrl] = useState(() => linkFromQuery(parseUrlInput, DEMO_URL));
  const [draft, setDraft] = useState(url);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [season, setSeason] = useState<Season>('autumn');
  const [leafId, setLeafId] = useState(LEAF_SWATCHES[0].id);
  const [view, setView] = useState<View>('tree');
  const [sound, setSound] = useState(false);
  const reducedMotion = useReducedMotion();
  const ambience = useRef<Ambience | null>(null);
  const noticeTimer = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const matrix = useMemo(() => encodeQR(url), [url]);
  const palette = useMemo(() => scenePalette(season, leafId), [season, leafId]);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2400);
  }, []);

  const commit = useCallback(() => {
    const res = parseUrlInput(draft);
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    setError(null);
    setDraft(res.value);
    if (res.value !== url) {
      setUrl(res.value);
      flash(view === 'qr' ? 'New code grown — scan away' : 'New tree grown');
    }
    return true;
  }, [draft, url, view, flash]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (commit()) inputRef.current?.blur();
  };

  const toggleView = useCallback(() => {
    const next: View = view === 'tree' ? 'qr' : 'tree';
    ambience.current?.whoosh(next === 'qr');
    setView(next);
  }, [view]);

  const share = async () => {
    const result = await shareLink('Sakura QR', url);
    if (result === 'copied') flash('Link copied');
    else if (result === 'failed') flash('Couldn’t copy — select the link and copy it');
  };

  const toggleSound = () => {
    if (!ambience.current) ambience.current = new Ambience();
    const next = !sound;
    setSound(next);
    if (next) {
      ambience.current.setSeason(season);
      ambience.current.start();
    } else ambience.current.stop();
  };

  useEffect(() => ambience.current?.setSeason(season), [season]);
  useEffect(() => () => ambience.current?.dispose(), []);

  const stageLabel =
    view === 'tree'
      ? `Sakura tree grown from ${url}. Activate to look down on it as a scannable QR code.`
      : `QR code for ${url}, seen from above. Activate to return to the tree.`;

  return (
    <div className="app">
      <header className="top">
        <span className="wordmark">
          <BlossomMark />
          SAKURA QR
        </span>
        <a className="credit" href={CREDIT_URL} target="_blank" rel="noreferrer">
          after <span>@abdou.designn</span>
        </a>
      </header>

      <main className="main">
        <Stage
          matrix={matrix}
          palette={palette}
          view={view}
          reducedMotion={reducedMotion}
          onToggle={toggleView}
          label={stageLabel}
        />

        <section className="controls" aria-label="Controls">
          <button type="button" className="hint" onClick={toggleView}>
            <TapIcon />
            {view === 'tree' ? 'Tap the tree to see its QR code' : 'Scan it from here — tap to see the tree'}
          </button>
          <p className="sr-only" aria-live="polite">
            {view === 'qr' ? `Top view. The QR code opens ${url}.` : 'Tree view.'}
          </p>

          <form className={`url-field${error ? ' has-error' : ''}`} onSubmit={onSubmit} noValidate>
            <span className="url-icon">
              <LinkIcon />
            </span>
            <label className="sr-only" htmlFor="url-input">
              Link to grow into a QR tree
            </label>
            <input
              ref={inputRef}
              id="url-input"
              type="url"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              placeholder="https://your-link.com"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (error) setError(null);
              }}
              onBlur={commit}
              aria-invalid={!!error}
              aria-describedby="url-msg"
            />
            <button type="button" className="share" onClick={share} aria-label="Share link">
              <ShareIcon />
            </button>
          </form>
          <p id="url-msg" className={`url-msg${error ? ' is-error' : ''}`} role="status" aria-live="polite">
            {error ?? notice ?? ''}
          </p>

          <div className="season-row">
            <RadioGroup
              label="Season"
              className="segmented"
              itemClassName="segment"
              options={SEASONS}
              value={season}
              onChange={setSeason}
            />
            <button
              type="button"
              className="speaker"
              onClick={toggleSound}
              aria-pressed={sound}
              aria-label={sound ? 'Sound on' : 'Sound off'}
            >
              <SpeakerIcon on={sound} />
            </button>
          </div>

          <div className={`leaves${season === 'spring' ? '' : ' is-hidden'}`} aria-hidden={season !== 'spring'} inert={season !== 'spring'}>
            <span className="leaves-label" id="leaves-label">
              LEAVES
            </span>
            <RadioGroup
              label="Leaf colour"
              className="swatches"
              itemClassName="swatch"
              options={LEAF_SWATCHES.map((s) => ({
                id: s.id,
                label: s.name,
                render: () => <span className="swatch-dot" style={{ background: s.swatch }} />,
              }))}
              value={leafId}
              onChange={setLeafId}
              disabled={season !== 'spring'}
            />
          </div>
        </section>
      </main>
    </div>
  );
}
