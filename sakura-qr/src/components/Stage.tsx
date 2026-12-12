import { useEffect, useRef, useState } from 'react';
import type { QRMatrix } from '../qr.ts';
import type { ScenePalette } from '../palettes.ts';
import { SakuraScene, type View } from '../scene/SakuraScene.ts';
import type { TreeSpec } from '../scene/trees.ts';
import type { GardenStyle } from '../scene/layout.ts';

declare global {
  interface Window {
    __sakura?: SakuraScene;
  }
}

interface Props {
  matrix: QRMatrix;
  palette: ScenePalette;
  view: View;
  reducedMotion: boolean;
  onToggle: () => void;
  label: string;
  /** which tree grows from the code (the sakura when omitted) */
  tree?: TreeSpec;
  garden?: GardenStyle;
  /** shown and announced when WebGL is unavailable */
  fallbackText?: string;
  fallbackLabel?: string;
}

/**
 * The one and only 3D scene. It is created once on mount; URL, palette and
 * view changes are sent to it as calls, so toggling never remounts it.
 */
export function Stage({ matrix, palette, view, reducedMotion, onToggle, label, tree, garden, fallbackText, fallbackLabel }: Props) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const sceneRef = useRef<SakuraScene | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let scene: SakuraScene;
    try {
      scene = new SakuraScene(hostRef.current!, { reducedMotion });
    } catch (err) {
      console.error('Sakura QR: WebGL is not available', err);
      setFailed(true);
      return;
    }
    sceneRef.current = scene;
    window.__sakura = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
      if (window.__sakura === scene) delete window.__sakura;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => sceneRef.current?.setCode(matrix, tree, garden), [matrix, tree, garden]);
  useEffect(() => sceneRef.current?.setPalette(palette), [palette]);
  useEffect(() => sceneRef.current?.setView(view), [view]);
  useEffect(() => sceneRef.current?.setReducedMotion(reducedMotion), [reducedMotion]);

  if (failed) return <FlatCode matrix={matrix} text={fallbackText} label={fallbackLabel} />;

  return (
    <button type="button" className="stage" onClick={onToggle} aria-label={label} data-view={view}>
      <span ref={hostRef} className="stage-canvas" />
    </button>
  );
}

/** No WebGL: still give the person a code that scans, drawn from the same matrix. */
function FlatCode({ matrix, text, label }: { matrix: QRMatrix; text?: string; label?: string }) {
  const q = 4;
  const n = matrix.size + 2 * q;
  const rects: string[] = [];
  for (let r = 0; r < matrix.size; r++) {
    for (let c = 0; c < matrix.size; c++) {
      if (matrix.dark[r * matrix.size + c]) rects.push(`M${c + q} ${r + q}h1v1h-1z`);
    }
  }
  return (
    <div className="stage stage-fallback" role="img" aria-label={label ?? `QR code for ${matrix.text}`}>
      <svg viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges">
        <rect width={n} height={n} fill="#f7f4ee" />
        <path d={rects.join('')} fill="#3f6b33" />
      </svg>
      <p>{text ?? 'This device can’t draw the 3D tree, so here is its code.'}</p>
    </div>
  );
}
