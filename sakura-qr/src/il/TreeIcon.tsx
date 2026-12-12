import type { ReactElement } from 'react';
import type { SpeciesId } from './species.ts';

/** 10×10 pixel portraits of each tree, in the diorama's voxel spirit. '.' is empty. */
const ICONS: Record<SpeciesId, { rows: string[]; colors: Record<string, string> }> = {
  olive: {
    rows: [
      '..........',
      '..ss.sss..',
      '.sSSsSSSs.',
      'sSSsSSsSSs',
      '.sSo.sSos.',
      '...b..b...',
      '....bb....',
      '...b.b....',
      '...bbb....',
      '..bbbbb...',
    ],
    colors: { s: '#7e8f64', S: '#a3b088', o: '#3d3141', b: '#7a6f62' },
  },
  oak: {
    rows: [
      '...gggg...',
      '..gGGGGg..',
      '.gGGgGGGg.',
      'gGgGGgGgGg',
      'gGGGGGGGGg',
      '.gggaggg..',
      '....bb....',
      '....bb....',
      '...bbbb...',
      '..........',
    ],
    colors: { g: '#36532a', G: '#5b7d47', a: '#8c6032', b: '#5c4634' },
  },
  almond: {
    rows: [
      '.p..pP..p.',
      'pPp.Pp.pPp',
      '.p.b.pb.p.',
      '..b..b.b..',
      'p..b.bb..p',
      'Pp..bb..pP',
      '.p..b.....',
      '....b.....',
      '...bbb....',
      '..........',
    ],
    colors: { p: '#e98fae', P: '#f6bfd0', b: '#4a3830' },
  },
  carob: {
    rows: [
      '..........',
      '...cccc...',
      '.cCCccCCc.',
      'cCCcCCcCCc',
      'cCcCCCCcCc',
      'cnCCCCCnCc',
      '.n..bb..n.',
      '....bb....',
      '...bbbb...',
      '..........',
    ],
    colors: { c: '#2c4625', C: '#4b6c3b', n: '#5f3a24', b: '#6a5747' },
  },
  palm: {
    rows: [
      '.ggg..ggg.',
      'g...gg...g',
      '...gGGg...',
      '.gg.dbd.gg',
      'g...db...g',
      '....b.....',
      '....b.....',
      '....b.....',
      '...bbb....',
      '..........',
    ],
    colors: { g: '#678a41', G: '#86a356', d: '#cf7a24', b: '#8e7350' },
  },
  cypress: {
    rows: [
      '....c.....',
      '...cCc....',
      '...cCc..c.',
      '.c.cCc.cCc',
      'cCccCCccCc',
      'cCccCCccCc',
      'cCccCCccCc',
      '.cc.cc.cc.',
      '.b..bb..b.',
      '..........',
    ],
    colors: { c: '#2b4a32', C: '#4a7350', b: '#584436' },
  },
  pomegranate: {
    rows: [
      '...gggg...',
      '..gGrGGg..',
      '.gGGGGrGg.',
      '.grGGGGGg.',
      '.gGGgrGGg.',
      '..gggggg..',
      '...b.b.b..',
      '....bbb...',
      '....b.....',
      '..........',
    ],
    colors: { g: '#5a8a35', G: '#76a548', r: '#c8352d', b: '#7a6a58' },
  },
  fig: {
    rows: [
      '..........',
      '.ggggggg..',
      'gGGgGGGgGg',
      'gGpGGgGGGg',
      '.gGGGGpGg.',
      '..g.bb.g..',
      '....bb....',
      '...b..b...',
      '..bb..bb..',
      '..........',
    ],
    colors: { g: '#699841', G: '#8bb65a', p: '#6e3358', b: '#9a958b' },
  },
};

export function TreeIcon({ id, size = 18 }: { id: SpeciesId; size?: number }) {
  const icon = ICONS[id];
  const rects: ReactElement[] = [];
  icon.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      rects.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={icon.colors[ch]} />);
    }
  });
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
      {rects}
    </svg>
  );
}
