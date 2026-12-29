// Small inline icons in the text colour, instead of emoji or text glyphs whose
// look differs per OS and font. Same style as Free Game Claimer's: a 16-unit
// grid, 1.5 strokes, round ends; the heart path is shared with it.
const PATHS = {
    heart: 'M8 13.5S2.5 10.2 2.5 6.3A2.9 2.9 0 0 1 8 5a2.9 2.9 0 0 1 5.5 1.3c0 3.9-5.5 7.2-5.5 7.2Z',
    info: 'M14.25 8a6.25 6.25 0 1 1-12.5 0 6.25 6.25 0 0 1 12.5 0ZM8 7.5v3.75M8 4.75v.1',
    gift: 'M2.5 5.5h11V8h-11ZM3.5 8v5.5h9V8M8 5.5v8M8 5.5C8 3.8 7 2.5 5.8 2.5a1.5 1.5 0 0 0 0 3M8 5.5c0-1.7 1-3 2.2-3a1.5 1.5 0 0 1 0 3',
    phone: 'M5 1.5h6a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1ZM7.25 12h1.5',
    clock: 'M14.25 8a6.25 6.25 0 1 1-12.5 0 6.25 6.25 0 0 1 12.5 0ZM8 4.5V8l2.25 1.5',
} as const;

export type IconName = keyof typeof PATHS;

interface IconProps {
    name: IconName;
    className?: string;
    size?: number;
}

// Decorative: every use sits beside or inside text (or an aria-label) that says what it is.
export default function Icon({ name, className, size = 12 }: IconProps) {
    return (
        <svg className={className} width={size} height={size} viewBox="0 0 16 16" fill="none"
             stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"
             aria-hidden="true" focusable="false">
            <path d={PATHS[name]} />
        </svg>
    );
}
