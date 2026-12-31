import type { CSSProperties, ReactNode } from 'react'
import {
  ArrowBigUp,
  ClipboardList,
  CornerDownLeft,
  Delete,
  Feather,
  Languages,
  LayoutGrid,
  Mic,
  Smile,
  Wand,
} from 'lucide-react'
import { AudioLines } from './icons'
import {
  celadon,
  nineKeys,
  type KeyboardLanguage,
  type KeyboardSkin,
} from './keyboardData'
import styles from '@/styles/KeyboardKeys.module.css'

/** A keyboard drawn from a skin's values. Every length inside follows its width. */
export function Board({
  colors = celadon,
  className,
  style,
  children,
}: {
  colors?: CSSProperties
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <div
      className={`${styles.board} ${className ?? ''}`}
      style={{ ...colors, ...style }}
    >
      {children}
    </div>
  )
}

export function Rows({ children }: { children: ReactNode }) {
  return <div className={styles.rows}>{children}</div>
}

export function LetterRows({
  rows,
  tones = [],
  held,
}: {
  rows: string[]
  tones?: string[]
  /** One key drawn pressed, with what it shows above it. */
  held?: { letter: string; tip: ReactNode }
}) {
  const [first, second, third] = rows.map((row, index) =>
    [...row].map((letter) => (
      <span
        key={letter}
        className={held?.letter === letter ? styles.held : styles.key}
        style={tones[index] ? { background: tones[index] } : undefined}
      >
        {letter}
        {held?.letter === letter && (
          <span className={styles.tip}>{held.tip}</span>
        )}
      </span>
    ))
  )
  return (
    <>
      <div className={styles.row}>{first}</div>
      <div
        className={`${styles.row} ${second.length < 10 ? styles.inset : ''}`}
      >
        {second}
      </div>
      <div className={styles.row}>
        <span className={`${styles.side} ${styles.edge}`}>
          <ArrowBigUp strokeWidth={1.8} />
        </span>
        <span className={styles.middle}>{third}</span>
        <span className={`${styles.side} ${styles.edge}`}>
          <Delete strokeWidth={1.8} />
        </span>
      </div>
    </>
  )
}

function BottomRow({ code }: { code: string }) {
  return (
    <div className={styles.row}>
      <span className={`${styles.side} ${styles.small}`}>123</span>
      <span className={`${styles.side} ${styles.small}`}>
        <Smile strokeWidth={1.7} />
      </span>
      <span className={styles.key}>
        <AudioLines />
        <i>{code}</i>
      </span>
      <span className={`${styles.key} ${styles.switch}`}>
        <span>{code}</span>
        <span>{code === 'EN' ? 'ES' : 'EN'}</span>
      </span>
      <span className={styles.enter}>
        <CornerDownLeft />
      </span>
    </div>
  )
}

export function LanguageKeys({ language }: { language: KeyboardLanguage }) {
  if (language.rows)
    return (
      <Rows>
        <LetterRows rows={language.rows} />
        <BottomRow code={language.code} />
      </Rows>
    )
  return (
    <Rows>
      <div className={styles.nine}>
        {nineKeys.map(({ label, kind }, index) => (
          <span key={index} className={styles[kind ?? 'key']}>
            {label}
          </span>
        ))}
      </div>
    </Rows>
  )
}

const hills = [
  [
    '#b9cbd8',
    'M0 .5C.1 .44 .16 .36 .25 .38S.4 .5 .5 .43 .68 .27 .78 .33 .93 .47 1 .42V1H0z',
  ],
  [
    '#94afc1',
    'M0 .62C.08 .58 .18 .5 .3 .56S.52 .68 .64 .58 .84 .46 1 .56V1H0z',
  ],
  ['#6e90a6', 'M0 .7C.12 .66 .22 .74 .36 .72S.6 .62 .72 .7 .9 .76 1 .69V1H0z'],
  [
    '#4e7389',
    'M0 .86C.14 .8 .28 .83 .42 .87S.7 .88 .82 .82 .94 .82 1 .84V1H0z',
  ],
]

export function SkinBoard({
  skin,
  className,
}: {
  skin: KeyboardSkin
  className?: string
}) {
  return (
    <Board colors={skin.colors} className={className}>
      {skin.id === 'far-hills' && (
        <svg
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
          className={styles.hills}
        >
          {hills.map(([fill, d]) => (
            <path key={fill} fill={fill} d={d} />
          ))}
        </svg>
      )}
      <Rows>
        <div className={styles.toolbar}>
          {[LayoutGrid, ClipboardList, Languages, Wand, Feather, Mic].map(
            (Icon, index) => (
              <span
                key={index}
                className={Icon === Feather ? styles.pen : undefined}
              >
                <Icon strokeWidth={1.7} />
              </span>
            )
          )}
        </div>
        <LetterRows
          rows={['qwertyuiop', 'asdfghjkl', 'zxcvbnm']}
          tones={skin.rows}
        />
        <BottomRow code="EN" />
      </Rows>
    </Board>
  )
}

/** A skin at the size of a swatch. */
export function SkinChip({ skin }: { skin: KeyboardSkin }) {
  return (
    <span className={styles.chip} style={skin.colors}>
      {Array.from({ length: 8 }, (_, index) => (
        <b
          key={index}
          style={skin.rows && { background: skin.rows[index < 4 ? 0 : 1] }}
        />
      ))}
      <b />
      <b />
      <b />
    </span>
  )
}
