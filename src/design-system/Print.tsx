/** Small two-ink cuts. Their silhouettes stay distinct even on a monochrome page. */
export function Print({ motif = 'boat' }: { motif?: 'boat' | 'sprig' | 'quill' | 'hill' }) {
  return (
    <svg
      className="cut"
      viewBox="0 0 120 72"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.5"
    >
      <circle cx="76" cy="29" r="20" fill="var(--sun)" stroke="none" opacity=".76" />
      {motif === 'sprig' ? (
        <g>
          <path d="M18 64Q49 54 81 9M43 50Q39 39 40 24M55 39Q70 43 84 36M30 58L24 42" />
          <path
            fill="currentColor"
            d="M40 32Q28 24 36 11Q44 20 40 32M47 46Q44 30 55 22Q58 36 47 46M35 55Q23 52 20 33Q32 35 35 55M58 39Q69 27 85 32Q80 41 58 39M38 54Q57 43 71 53Q53 59 38 54M68 26Q69 11 89 5Q83 18 68 26"
          />
          <path d="M30 61Q59 69 88 57M86 49L98 46M90 54L104 50" />
        </g>
      ) : motif === 'quill' ? (
        <g>
          <path d="M11 61Q31 63 57 60T101 61M21 54H37M72 56H106M39 59Q59 36 82 20" />
          <path
            fill="currentColor"
            d="M47 49Q46 29 59 23L58 30Q64 14 96 7L83 27L74 29L79 30Q74 41 52 45L87 14Z"
          />
          <path d="M24 46Q35 45 40 48M27 40Q38 37 42 40" />
        </g>
      ) : motif === 'hill' ? (
        <g>
          <path fill="var(--card-stock)" d="M5 55Q25 37 45 40L60 33L81 45L98 37L116 52" />
          <path fill="currentColor" d="M11 60L35 51L58 55L86 43L112 56Q57 51 11 60" />
          <path d="M4 63L51 60M46 65L110 60M29 26L36 29L42 24M13 32L19 34L23 30" />
        </g>
      ) : (
        <g>
          <path fill="currentColor" d="M28 50Q57 54 84 48L74 56H40Z" />
          <path d="M56 50V9L28 45L51 43L56 13M61 21L76 43L61 45ZM9 57H29M88 54H109M22 62Q50 60 69 62T102 60M51 66H71M18 24L24 27L31 22" />
        </g>
      )}
    </svg>
  );
}
