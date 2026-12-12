import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { encodeQR } from '../qr.ts';
import { MAX_URL_LENGTH, parseUrlInput, type UrlError } from '../url.ts';
import { Ambience, HIJAZ } from '../audio.ts';
import type { View } from '../scene/SakuraScene.ts';
import { ISRAEL_GARDEN } from '../scene/layout.ts';
import { Stage } from '../components/Stage.tsx';
import { RadioGroup } from '../components/RadioGroup.tsx';
import { LinkIcon, ShareIcon, SpeakerIcon, TapIcon } from '../components/icons.tsx';
import { shareLink } from '../share.ts';
import { linkFromQuery, useReducedMotion } from '../hooks.ts';
import { SPECIES, israelPalette, speciesById, type SpeciesId } from './species.ts';
import { TreeIcon } from './TreeIcon.tsx';

/** The creator's profile: only a demo seed, replaced by whatever link is entered. */
export const DEMO_URL = 'https://www.instagram.com/abdou.designn/';
const CREDIT_URL = 'https://www.instagram.com/abdou.designn/';

const ERRORS: Record<UrlError, string> = {
  empty: 'הזינו קישור כדי לגדל עץ.',
  spaces: 'קישור לא יכול להכיל רווחים.',
  scheme: 'רק קישורי http:// ו־https:// יכולים לגדל עץ.',
  invalid: 'זה לא נראה כמו קישור.',
  host: 'הוסיפו כתובת מלאה, למשל example.co.il.',
  long: `הקישור ארוך מדי לעץ אחד (עד ${MAX_URL_LENGTH} תווים).`,
};

function initialSpecies(): SpeciesId {
  const id = new URLSearchParams(window.location.search).get('tree');
  return speciesById(id ?? '').id;
}

export default function App() {
  const [url, setUrl] = useState(() => linkFromQuery(parseUrlInput, DEMO_URL));
  const [draft, setDraft] = useState(url);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [speciesId, setSpeciesId] = useState<SpeciesId>(initialSpecies);
  const [view, setView] = useState<View>('tree');
  const [sound, setSound] = useState(false);
  const reducedMotion = useReducedMotion();
  const ambience = useRef<Ambience | null>(null);
  const noticeTimer = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const species = speciesById(speciesId);
  const matrix = useMemo(() => encodeQR(url), [url]);
  const palette = useMemo(() => israelPalette(speciesId), [speciesId]);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2400);
  }, []);

  const commit = useCallback(() => {
    const res = parseUrlInput(draft);
    if (!res.ok) {
      setError(ERRORS[res.code]);
      return false;
    }
    setError(null);
    setDraft(res.value);
    if (res.value !== url) {
      setUrl(res.value);
      flash(view === 'qr' ? 'קוד חדש צמח — אפשר לסרוק' : 'עץ חדש צמח');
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
    const result = await shareLink('עץ QR', url);
    if (result === 'copied') flash('הקישור הועתק');
    else if (result === 'failed') flash('לא הצלחנו להעתיק — סמנו את הקישור והעתיקו');
  };

  const toggleSound = () => {
    if (!ambience.current) {
      ambience.current = new Ambience();
      ambience.current.setScale(HIJAZ);
      ambience.current.setSeason('spring');
    }
    const next = !sound;
    setSound(next);
    if (next) ambience.current.start();
    else ambience.current.stop();
  };

  useEffect(() => () => ambience.current?.dispose(), []);

  const stageLabel =
    view === 'tree'
      ? `${species.fullName} שצמח מהקישור ${url}. הפעילו כדי להביט עליו מלמעלה כקוד QR לסריקה.`
      : `קוד QR לקישור ${url}, במבט מלמעלה. הפעילו כדי לחזור לעץ.`;

  return (
    <div className="app il">
      <header className="top">
        <span className="wordmark">
          <TreeIcon id="olive" size={18} />
          עץ <span className="wordmark-latin">QR</span>
        </span>
        <a className="credit" href={CREDIT_URL} target="_blank" rel="noreferrer">
          בהשראת <bdi dir="ltr">@abdou.designn</bdi>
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
          tree={species.tree}
          garden={ISRAEL_GARDEN}
          fallbackText="המכשיר הזה לא יכול לצייר את העץ בתלת־ממד, אז הנה הקוד שלו."
          fallbackLabel={`קוד QR לקישור ${url}`}
        />

        <section className="controls" aria-label="פקדים">
          <button type="button" className="hint" onClick={toggleView}>
            <TapIcon />
            {view === 'tree' ? 'הקישו על העץ כדי לראות את קוד ה־QR' : 'סרקו מכאן · הקישו כדי לחזור לעץ'}
          </button>
          <p className="sr-only" aria-live="polite">
            {view === 'qr' ? `מבט מלמעלה. קוד ה־QR פותח את ${url}.` : `מבט על ה${species.name}.`}
          </p>

          <form className={`url-field${error ? ' has-error' : ''}`} onSubmit={onSubmit} noValidate>
            <span className="url-icon">
              <LinkIcon />
            </span>
            <label className="sr-only" htmlFor="url-input">
              קישור שיגדל לעץ QR
            </label>
            <input
              ref={inputRef}
              id="url-input"
              type="url"
              dir="ltr"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              placeholder="https://example.co.il"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (error) setError(null);
              }}
              onBlur={commit}
              aria-invalid={!!error}
              aria-describedby="url-msg"
            />
            <button type="button" className="share" onClick={share} aria-label="שיתוף הקישור">
              <ShareIcon />
            </button>
          </form>
          <p id="url-msg" className={`url-msg${error ? ' is-error' : ''}`} role="status" aria-live="polite">
            {error ?? notice ?? ''}
          </p>

          <RadioGroup
            label="סוג העץ"
            className="species"
            itemClassName="species-item"
            options={SPECIES.map((s) => ({
              id: s.id,
              label: s.name,
              render: () => (
                <>
                  <span className="species-icon">
                    <TreeIcon id={s.id} />
                  </span>
                  <span className="species-name">{s.name}</span>
                </>
              ),
            }))}
            value={speciesId}
            onChange={setSpeciesId}
          />

          <div className="species-row">
            <p className="species-caption" aria-live="polite">
              <span className="species-title">
                <strong>{species.fullName}</strong>
                <span aria-hidden="true"> · </span>
                <i lang="la" dir="ltr">
                  {species.latin}
                </i>
              </span>
              <span className="species-fact">{species.fact}</span>
            </p>
            <button
              type="button"
              className="speaker"
              onClick={toggleSound}
              aria-pressed={sound}
              aria-label={sound ? 'צליל פועל' : 'צליל כבוי'}
            >
              <SpeakerIcon on={sound} />
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
