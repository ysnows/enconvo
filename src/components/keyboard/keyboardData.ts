import type { CSSProperties } from 'react'

const qwerty = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']

export type KeyboardLanguage = {
  id: string
  name: string
  /** What the space bar shows. */
  code: string
  /** The three letter rows. Without them the nine-key Pinyin pad is drawn. */
  rows?: string[]
}

export const keyboardLanguages: KeyboardLanguage[] = [
  { id: 'en', name: 'English', code: 'EN', rows: qwerty },
  {
    id: 'ja',
    name: '日本語',
    code: 'あ',
    rows: ['qwertyuiop', 'asdfghjklー', 'zxcvbnm'],
  },
  {
    id: 'ko',
    name: '한국어',
    code: '한',
    rows: ['ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ', 'ㅋㅌㅊㅍㅠㅜㅡ'],
  },
  { id: 'zh-CN', name: '中文（拼音）', code: '拼' },
  {
    id: 'es',
    name: 'Español',
    code: 'ES',
    rows: ['qwertyuiop', 'asdfghjklñ', 'zxcvbnm'],
  },
  {
    id: 'fr',
    name: 'Français',
    code: 'FR',
    rows: ['azertyuiop', 'qsdfghjklm', 'wxcvbn´'],
  },
  { id: 'it', name: 'Italiano', code: 'IT', rows: qwerty },
  { id: 'nl', name: 'Nederlands', code: 'NL', rows: qwerty },
  { id: 'pl', name: 'Polski', code: 'PL', rows: qwerty },
  {
    id: 'fi',
    name: 'Suomi',
    code: 'FI',
    rows: ['qwertyuiopå', 'asdfghjklöä', 'zxcvbnm'],
  },
  {
    id: 'ru',
    name: 'Русский',
    code: 'РУ',
    rows: ['йцукенгшщзх', 'фывапролджэ', 'ячсмитьбю'],
  },
  {
    id: 'uk',
    name: 'Українська',
    code: 'УК',
    rows: ['йцукенгшщзх', 'фівапролджє', 'ячсмитьбю'],
  },
]

/** The nine-key Pinyin pad, row by row on a grid of five columns. */
export const nineKeys: { label: string; kind?: 'side' | 'enter' | 'space' }[] =
  [
    { label: '123', kind: 'side' },
    { label: '，。?!' },
    { label: 'ABC' },
    { label: 'DEF' },
    { label: '⌫', kind: 'side' },
    { label: '#@¥', kind: 'side' },
    { label: 'GHI' },
    { label: 'JKL' },
    { label: 'MNO' },
    { label: '^^', kind: 'side' },
    { label: 'ABC', kind: 'side' },
    { label: 'PQRS' },
    { label: 'TUV' },
    { label: 'WXYZ' },
    { label: '换行', kind: 'enter' },
    { label: '☺︎', kind: 'side' },
    { label: '选拼音' },
    { label: '空格', kind: 'space' },
  ]

export type KeyboardSkin = {
  id: string
  name: string
  /** The color of the table the keyboard lies on. */
  table: string
  colors: CSSProperties
  /** Soda gives each letter row a color of its own. */
  rows?: string[]
}

/**
 * The keyboard's skins, with the values of its light look. The variables are read by
 * KeyboardKeys.module.css: the board, keys and their ink, function keys, Return, the
 * corner, the key's edge and shadow, and the AI button.
 */
function skin(
  id: string,
  name: string,
  table: string,
  colors: Record<string, string>,
  rows?: string[]
): KeyboardSkin {
  return {
    id,
    name,
    table,
    rows,
    colors: Object.fromEntries(
      Object.entries(colors).map(([key, value]) => [`--${key}`, value])
    ) as CSSProperties,
  }
}

const cap = (color: string) =>
  `0 0.8cqw 0 ${color}, 0 1.1cqw 1.4cqw rgba(30, 36, 42, 0.28)`

export const keyboardSkins: KeyboardSkin[] = [
  skin('default', 'Default', '#d6d3cc', {
    board: '#e1e2e7',
    key: '#fff',
    ink: '#1a1a1a',
    side: '#fff',
    'side-ink': '#1a1a1a',
    enter: '#2563eb',
    'enter-ink': '#fff',
    corner: '1.9cqw',
    shadow: '0 1px 1px rgba(0, 0, 0, 0.16)',
  }),
  skin('crystal', 'Crystal', '#b7bfc4', {
    board: 'linear-gradient(160deg, #c3d8f4, #dde9f8 55%, #cbe3ea)',
    key: 'rgba(255, 255, 255, 0.66)',
    edge: '1px solid rgba(255, 255, 255, 0.95)',
    ink: '#12233d',
    side: 'rgba(255, 255, 255, 0.34)',
    'side-ink': '#12233d',
    enter: '#3567a6',
    'enter-ink': '#fff',
    corner: '2.3cqw',
    shadow: '0 1px 2px rgba(30, 60, 100, 0.12)',
  }),
  skin('ink', 'Ink', '#cfcac0', {
    board: '#f1f2f0',
    key: '#f1f2f0',
    edge: '1px solid #7f827e',
    ink: '#141514',
    side: '#dfe1dd',
    'side-ink': '#141514',
    enter: '#141514',
    'enter-ink': '#f1f2f0',
    corner: '1.1cqw',
    shadow: 'none',
  }),
  skin('keycap', 'Keycap', '#8b9297', {
    board: '#aeb7c0',
    key: 'linear-gradient(#fff, #f4f3ee)',
    ink: '#2b3138',
    weight: '600',
    side: '#526170',
    'side-ink': '#fff',
    enter: '#1d4d6c',
    'enter-ink': '#fff',
    corner: '1.6cqw',
    shadow: cap('#c9c8c1'),
    'side-shadow': cap('#414e5a'),
    'enter-shadow': cap('#12364e'),
  }),
  skin('celadon', 'Celadon', '#d5cbbb', {
    board: 'linear-gradient(#bfd5c8, #a6c4b5)',
    key: 'linear-gradient(#f6faf6, #e9f2eb)',
    ink: '#14332a',
    side: 'linear-gradient(#9cbdad, #8fb3a2)',
    'side-ink': '#0e2a22',
    enter: 'linear-gradient(#2b6b57, #1f5a48)',
    'enter-ink': '#f3f8f4',
    corner: '2.5cqw',
    shadow: '0 1px 2px rgba(8, 40, 30, 0.2)',
  }),
  skin('night-flight', 'Night Flight', '#4a4640', {
    board: '#000',
    key: '#141210',
    edge: '1px solid #3a2e20',
    ink: '#ffb24d',
    side: '#080706',
    'side-ink': '#d9953f',
    enter: '#c87c24',
    'enter-ink': '#160c00',
    'pen-ink': '#160c00',
    corner: '1.4cqw',
    shadow: 'none',
    glow: '0 0 1.6cqw rgba(255, 150, 40, 0.45)',
  }),
  skin('far-hills', 'Far Hills', '#c6beb2', {
    board: 'linear-gradient(#d3e0ea, #efe3dc)',
    key: 'rgba(255, 255, 255, 0.8)',
    ink: '#182b38',
    side: 'rgba(255, 255, 255, 0.56)',
    'side-ink': '#182b38',
    enter: '#1f4c66',
    'enter-ink': '#fff',
    corner: '2cqw',
    shadow: '0 1px 2px rgba(20, 40, 56, 0.14)',
  }),
  skin(
    'soda',
    'Soda',
    '#ddd5ca',
    {
      board: '#fff',
      key: '#cfe3ff',
      ink: '#2b2145',
      side: '#cfe3ff',
      'side-ink': '#2b2145',
      enter: '#7357b8',
      'enter-ink': '#fff',
      corner: '3.6cqw',
      shadow: 'none',
    },
    ['#ffd3dc', '#ffe7a8', '#c6efd2']
  ),
]

export const celadon = keyboardSkins[4].colors
