import { Wordmark } from '@/components/Wordmark'

// Measured from the brand file (Enconvo.svg, 600 by 96): the mark's ink is 92.55 units tall, the
// wordmark's box 85.10, and the wordmark starts 26.67 units after the mark's ink ends.
const WORDMARK = 85.1 / 92.55
const GAP = 26.67 / 92.55
// Both mark files are cropped to the ink, 173 by 185 pixels.
const MARK_WIDTH = 173 / 185
const MARK = '/brand/enconvo-mark.webp'
const MARK_INK = '/brand/enconvo-mark-ink.webp'

const px = (n: number) => Math.round(n * 100) / 100

type BrandLockupProps = {
  /** The mark's height in px. The wordmark and the gap follow from it; 20 suits a page header. */
  size: number
  /**
   * light: the white mark, for the site's dark pages (the default). ink: the dark mark, for a
   * light page. auto: whichever suits the reader's color scheme, on a page that follows it.
   */
  tone?: 'light' | 'ink' | 'auto'
  className?: string
  /** Classes for the wordmark: its color (it fills with currentColor), or hiding it when narrow. */
  wordmarkClassName?: string
}

/**
 * The Enconvo logo as the brand file draws it: the mark, then the wordmark at 0.92 of the mark's
 * height and 0.29 of it away. It names nothing to a screen reader, so put it in a link that does.
 */
export function BrandLockup({
  size,
  tone = 'light',
  className = '',
  wordmarkClassName = '',
}: BrandLockupProps) {
  const height = px(size * WORDMARK)
  const mark = (src: string) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={173}
      height={185}
      className="block flex-none"
      style={{ width: px(size * MARK_WIDTH), height: size }}
    />
  )
  return (
    <span
      className={`inline-flex items-center ${className}`}
      style={{ columnGap: px(size * GAP) }}
    >
      {tone === 'auto' ? (
        <picture className="flex-none">
          <source srcSet={MARK} media="(prefers-color-scheme: dark)" />
          {mark(MARK_INK)}
        </picture>
      ) : (
        mark(tone === 'ink' ? MARK_INK : MARK)
      )}
      <Wordmark
        className={`flex-none ${wordmarkClassName}`}
        style={{ height, width: px((height * 200) / 35) }}
      />
    </span>
  )
}
