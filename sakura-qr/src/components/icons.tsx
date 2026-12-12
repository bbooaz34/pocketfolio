const common = {
  'aria-hidden': true,
  focusable: false,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export const LinkIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" {...common}>
    <path d="M10 13.5a4.5 4.5 0 0 0 6.36.04l2.8-2.8a4.5 4.5 0 0 0-6.37-6.36l-1.2 1.2" />
    <path d="M14 10.5a4.5 4.5 0 0 0-6.36-.04l-2.8 2.8a4.5 4.5 0 0 0 6.37 6.36l1.19-1.19" />
  </svg>
);

export const ShareIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" {...common} strokeWidth={2}>
    <path d="M12 15V3.5" />
    <path d="M7.5 8 12 3.5 16.5 8" />
    <path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16" />
  </svg>
);

export const SpeakerIcon = ({ on }: { on: boolean }) => (
  <svg width="19" height="19" viewBox="0 0 24 24" {...common}>
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" stroke="currentColor" />
    {on ? (
      <>
        <path d="M15.5 9a4 4 0 0 1 0 6" />
        <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
      </>
    ) : (
      <>
        <path d="m16 9.5 5 5" />
        <path d="m21 9.5-5 5" />
      </>
    )}
  </svg>
);

export const TapIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" {...common}>
    <path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11" />
    <path d="M12 10.5v-1a1.5 1.5 0 0 1 3 0v1.5" />
    <path d="M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.6-2.2L4.3 15.6a1.5 1.5 0 0 1 2.2-2L9 15.5V11" />
  </svg>
);

/** A five-petal pixel blossom for the wordmark. */
export const BlossomMark = () => (
  <svg width="16" height="16" viewBox="0 0 8 8" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
    <rect x="3" y="0" width="2" height="2" fill="#e98bb0" />
    <rect x="0" y="2" width="2" height="2" fill="#e98bb0" />
    <rect x="6" y="2" width="2" height="2" fill="#e98bb0" />
    <rect x="1" y="5" width="2" height="2" fill="#e98bb0" />
    <rect x="5" y="5" width="2" height="2" fill="#e98bb0" />
    <rect x="2" y="2" width="4" height="3" fill="#f5b9d0" />
    <rect x="3" y="3" width="2" height="1" fill="#b8475f" />
  </svg>
);
