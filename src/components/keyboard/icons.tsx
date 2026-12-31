import type { LucideProps } from 'lucide-react'
import type { ReactNode } from 'react'

// Lucide shapes that the pinned lucide-react doesn't have yet.
function icon(shape: ReactNode) {
  return function Icon({ size = 24, strokeWidth = 2, ...props }: LucideProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...props}
      >
        {shape}
      </svg>
    )
  }
}

export const AudioLines = icon(
  <path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3" />
)
export const BookA = icon(
  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20M8 13l4-7 4 7M9.1 11h5.7" />
)
export const MessageText = icon(
  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM13 8H7M17 12H7" />
)
