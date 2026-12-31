import Image from 'next/image'
import { useState, type CSSProperties, type ReactNode } from 'react'
import {
  ClipboardList,
  Hand,
  MoveHorizontal,
  SlidersHorizontal,
  Smile,
  SpellCheck,
  TextCursorInput,
  Timer,
  UnfoldVertical,
  Volume2,
  WifiOff,
  type LucideIcon,
} from 'lucide-react'
import { useI18n } from '@/i18n/I18nProvider'
import { I18nText } from '@/i18n/I18nText'
import { trackEvent } from '@/lib/analytics'
import styles from '@/styles/Keyboard.module.css'
import { BookA, MessageText } from './icons'
import {
  Board,
  LanguageKeys,
  LetterRows,
  Rows,
  SkinBoard,
  SkinChip,
} from './Keys'
import { keyboardLanguages, keyboardSkins } from './keyboardData'

/** The page's chapters in order. `feature` is the name analytics know them by. */
export const chapters = [
  { id: 'write', label: 'Write', feature: 'write' },
  { id: 'speak', label: 'Speak', feature: 'voice' },
  { id: 'translate', label: 'Translate', feature: 'translate' },
  { id: 'type', label: 'Type', feature: 'type' },
  { id: 'tools', label: 'Tools', feature: 'tools' },
  { id: 'skins', label: 'Skins', feature: 'skins' },
] as const

const commands = [
  {
    title: 'Edit & Proofread',
    names: [
      'AI Edit',
      'Proofread',
      'Rewrite',
      'Fix Spelling & Grammar',
      'Sound Native',
      'Improve Writing',
      'Polish',
      'Polish Email',
    ],
  },
  {
    title: 'Tone & Length',
    names: [
      'Friendly',
      'Professional',
      'Confident',
      'Casual',
      'Make Concise',
      'Make Shorter',
      'Make Longer',
    ],
  },
  {
    title: 'Translate & Format',
    names: [
      'Translate',
      'Emoji',
      'Polish for X',
      'Fit in 280 Characters',
      'Turn into a Thread',
      'Convert to List',
      'Convert to Table',
    ],
  },
]

const voiceFacts = [
  {
    icon: WifiOff,
    title: 'Offline in 14 languages',
    text: 'Download a speech model once and dictate with no connection.*',
  },
  {
    icon: SpellCheck,
    title: 'Proofread Voice Input',
    text: 'Filler words go and punctuation is tidied once you stop.',
  },
  {
    icon: BookA,
    title: 'Your names, spelled right',
    text: 'Add them to the Dictionary. It syncs with your other phones and your Mac.',
  },
  {
    icon: Timer,
    title: 'Stops when you do',
    text: 'Stop After Silence ends the recording for you.',
  },
]

// The languages live translation writes in, each by its own name.
const translationLanguages = [
  'English',
  '日本語',
  '한국어',
  '简体中文',
  '繁體中文',
  'Español',
  'Français',
  'Deutsch',
  'Русский',
  'Tiếng Việt',
  'ไทย',
  'Bahasa Indonesia',
  'हिन्दी',
  'العربية',
]

const typingFacts = [
  {
    title: 'Pinyin on 26 or 9 keys',
    text: 'Forgives slips, takes initials, and reads the words before it.',
  },
  {
    title: 'Names from your contacts',
    text: 'Chinese names come up as you type. They stay on your phone.',
  },
  {
    title: 'Smart Punctuation',
    text: 'Curly quotes and long dashes in English, on iPhone.',
  },
  {
    title: 'Double-Space Period',
    text: 'Tap space twice to end a sentence. Pair Brackets closes what you open.',
  },
  {
    title: 'Flick Up for Symbols',
    text: 'Digits and symbols from the letter keys, with or without Key Hints.',
  },
  {
    title: 'Swipe the space bar',
    text: 'English to Japanese to Korean, without looking for the globe.',
  },
]

const tools: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: ClipboardList,
    title: 'Clipboard',
    text: 'What you copied lately, ready to paste.',
  },
  {
    icon: MessageText as LucideIcon,
    title: 'Phrases',
    text: 'Lines you send often, saved once.',
  },
  {
    icon: Smile,
    title: 'Emoji and symbols',
    text: 'Every panel a tap from the letters.',
  },
  {
    icon: TextCursorInput,
    title: 'Text Edit',
    text: 'Move, select, copy and paste with buttons.',
  },
  {
    icon: SlidersHorizontal,
    title: 'Your own toolbar',
    text: 'Choose which tools sit above the keys.',
  },
  {
    icon: Hand,
    title: 'One-Handed Mode',
    text: 'Keys move to your thumb’s side, on iPhone.',
  },
  {
    icon: UnfoldVertical,
    title: 'Keyboard height',
    text: 'Taller or shorter, to fit your hands.',
  },
  {
    icon: Volume2,
    title: 'Sound and vibration',
    text: 'A click, a tap, or nothing at all.',
  },
]

const qwerty = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']

/** A picture on a colored table: its color, where the light falls, its two heights. */
function Picture({
  tone,
  light = '20% 0%',
  height,
  phone,
  className = '',
  children,
}: {
  tone: string
  light?: string
  height: number
  phone: number
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={`${styles.picture} ${className}`}
      dir="ltr"
      style={
        {
          '--tone': tone,
          '--light': light,
          '--height': `${height}px`,
          '--phone-height': `${phone}px`,
        } as CSSProperties
      }
    >
      {children}
    </div>
  )
}

function Shot({
  name,
  alt,
  className,
  height = 839,
}: {
  name: string
  alt: string
  className: string
  height?: number
}) {
  const { t } = useI18n()
  return (
    <Image
      className={`${styles.shot} ${className}`}
      src={`/keyboard/${name}.webp`}
      width={1178}
      height={height}
      alt={t(alt)}
    />
  )
}

function Caption({ title, text }: { title: string; text: string }) {
  const { t } = useI18n()
  return (
    <div className={styles.caption}>
      <h3>{t(title)}</h3>
      <p>{t(text)}</p>
    </div>
  )
}

function Fact({ title, text }: { title: string; text: string }) {
  const { t } = useI18n()
  return (
    <>
      <h3>{t(title)}</h3>
      <p>{t(text)}</p>
    </>
  )
}

function Write() {
  const { t } = useI18n()
  return (
    <section id="write" className={styles.chapter}>
      <div className={styles.head}>
        <h2>
          <I18nText
            source="{write} it better."
            values={{ write: <em>{t('Write')}</em> }}
          />
        </h2>
        <p>
          {t(
            'Tap the feather and pick a command. It works on the sentence or the whole paragraph, and you see the result before it goes in.'
          )}
        </p>
      </div>
      <div className={styles.card}>
        <Picture tone="#ddd3c3" height={400} phone={262}>
          <Shot
            name="commands"
            alt="Six writing commands above the text"
            className={styles.commandsShot}
          />
        </Picture>
        <div className={styles.commands}>
          {commands.map(({ title, names }) => (
            <section key={title}>
              <h3>{t(title)}</h3>
              <ul>
                {names.map((name) => (
                  <li key={name}>{t(name)}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
      <div className={styles.grid}>
        <article className={styles.seven}>
          <Picture tone="#93a598" height={372} phone={270}>
            <Shot
              name="describe"
              height={989}
              alt="Typing “Add a thank-you” as the instruction"
              className={styles.describeShot}
            />
          </Picture>
          <Caption
            title="Ask in your own words"
            text="Type the change you want, or say it."
          />
        </article>
        <article className={styles.five}>
          <Picture tone="#d3ccc0" light="90% 10%" height={372} phone={270}>
            <Shot
              name="versions"
              alt="A friendlier version, 1 of 2, with Insert and Replace Paragraph"
              className={styles.versionsShot}
            />
          </Picture>
          <Caption
            title="Keep every version"
            text="Step back to any of them or to the original. Undo works after it’s in, too."
          />
        </article>
        <article className={styles.five}>
          <Picture tone="#a3adad" light="50% 0%" height={372} phone={270}>
            <Shot
              name="start"
              alt="Follow Up, Say Thanks, Apologize and other starts"
              className={styles.startShot}
            />
          </Picture>
          <Caption
            title="Start from an empty field"
            text="Pick a reason to write, or say what the message is for."
          />
        </article>
        <article className={styles.seven}>
          <Picture tone="#c9bba9" light="80% 0%" height={372} phone={260}>
            <div aria-hidden="true">
              <Board className={styles.hotkeyBoard}>
                <Rows>
                  <LetterRows
                    rows={qwerty}
                    held={{
                      letter: 'f',
                      tip: (
                        <>
                          <Smile strokeWidth={1.8} />
                          {t('Friendly')}
                        </>
                      ),
                    }}
                  />
                </Rows>
              </Board>
            </div>
          </Picture>
          <Caption
            title="Hold a letter to run a command"
            text="Bind any command or tool to a letter with Letter Hotkeys."
          />
        </article>
      </div>
    </section>
  )
}

function Speak() {
  const { t } = useI18n()
  return (
    <section id="speak" className={styles.chapter}>
      <div className={styles.head}>
        <h2>
          <I18nText
            source="{speak}, and it types."
            values={{ speak: <em>{t('Speak')}</em> }}
          />
        </h2>
        <p>
          {t(
            'Hold the space bar, talk, and let go. Slide up instead to look it over as a draft first.'
          )}
        </p>
      </div>
      <div className={styles.grid}>
        <article className={styles.six}>
          <Picture tone="#50675b" light="50% 0%" height={480} phone={344}>
            <p className={styles.field} lang="en">
              Can I get an iced latte with whole milk?
              <i className={styles.caret} />
            </p>
            <Shot
              name="listening"
              alt="Listening, with Cancel and Newline above the space bar"
              className={styles.listeningShot}
            />
          </Picture>
          <Caption
            title="Hold Space to Talk"
            text="Or tap the microphone and keep your hands free."
          />
        </article>
        <article className={styles.six}>
          <Picture tone="#d9cdbb" light="85% 0%" height={480} phone={300}>
            <Shot
              name="correct"
              alt="Whole milk changed to oat milk by voice"
              className={styles.correctShot}
            />
          </Picture>
          <Caption
            title="Correct by Voice"
            text="Say what to change, check it, and keep talking until it’s right."
          />
        </article>
      </div>
      <ul className={styles.facts}>
        {voiceFacts.map(({ icon: Icon, title, text }) => (
          <li key={title}>
            <Icon size={22} strokeWidth={1.6} aria-hidden="true" />
            <Fact title={title} text={text} />
          </li>
        ))}
      </ul>
      <p className={styles.note}>
        * {t('On iPhones and Android phones that can run the model.')}
      </p>
    </section>
  )
}

function Translate() {
  const { t } = useI18n()
  return (
    <section id="translate" className={styles.chapter}>
      <div className={styles.pair}>
        <div className={styles.head}>
          <h2>
            <I18nText
              source="{translate} as you type."
              values={{ translate: <em>{t('Translate')}</em> }}
            />
          </h2>
          <p>
            {t(
              'Write in your language and the other one appears underneath. Insert it, or replace the paragraph you’re in.'
            )}
          </p>
          <ul className={styles.scripts} aria-label={t('14 languages')}>
            {translationLanguages.map((name) => (
              <li key={name} dir="auto">
                {name}
              </li>
            ))}
          </ul>
        </div>
        <Picture tone="#b4aa9b" light="30% 0%" height={480} phone={330}>
          <Shot
            name="translated"
            height={1256}
            alt="“They’ll be ready today at 4 PM.” in English, with the Spanish underneath"
            className={styles.translatedShot}
          />
        </Picture>
      </div>
    </section>
  )
}

function Type({ onPick }: { onPick: (choice: string) => void }) {
  const { t } = useI18n()
  const [language, setLanguage] = useState(keyboardLanguages[0])
  return (
    <section id="type" className={styles.chapter}>
      <div className={styles.head}>
        <h2>
          <I18nText
            source="{type} in twelve languages."
            values={{ type: <em>{t('Type')}</em> }}
          />
        </h2>
        <p>
          {t(
            'Turn on the ones you use. Each brings its own keys, and its own suggestions.'
          )}
        </p>
      </div>
      <div className={styles.picker}>
        <div className={styles.languages}>
          {keyboardLanguages.map((item) => (
            <button
              key={item.id}
              type="button"
              lang={item.id}
              aria-pressed={item === language}
              onClick={() => {
                if (item === language) return
                setLanguage(item)
                onPick(item.id)
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
        <Picture tone="#c8c9bd" height={460} phone={286}>
          <div className={styles.center} aria-hidden="true">
            <Board className={styles.languageBoard}>
              <LanguageKeys language={language} />
            </Board>
          </div>
        </Picture>
      </div>
      <div className={styles.grid}>
        <article className={styles.four}>
          <Picture tone="#a9b7ac" height={300} phone={210}>
            <div aria-hidden="true">
              <Board className={styles.swipeBoard}>
                <Rows>
                  <LetterRows rows={qwerty} />
                </Rows>
                <svg viewBox="0 0 100 44" className={styles.trail}>
                  <path d="M50 23.5C49 17.5 39.3 9.7 35.3 9.7C31.3 9.1 28.6 9.1 25.6 9.7C17.6 10.7 7.6 18.5 10.6 23.5C19.6 30.5 39.1 18.6 45.1 13" />
                  <circle cx="45.1" cy="13" r="1.9" />
                </svg>
              </Board>
            </div>
          </Picture>
          <Caption
            title="Swipe to type"
            text="In English, Pinyin, Russian and Ukrainian."
          />
        </article>
        <article className={styles.four}>
          <Picture tone="#cfc4b2" light="80% 0%" height={300} phone={210}>
            <div className={styles.typo} lang="en" aria-hidden="true">
              <p>
                I’ll <u>recieve</u>
              </p>
              <div>
                <span>“recieve”</span>
                <b>receive</b>
                <span>received</span>
              </div>
            </div>
          </Picture>
          <Caption
            title="Typos fixed, words finished"
            text="The next word is suggested, too, by a model on your phone."
          />
        </article>
        <article className={styles.four}>
          <Picture tone="#9ba6a6" light="10% 0%" height={300} phone={210}>
            <div className={styles.cursor} lang="en" aria-hidden="true">
              <p>
                See you <i className={styles.caret} />
                at seven
              </p>
              <div>
                <MoveHorizontal size={34} strokeWidth={1.6} />
              </div>
            </div>
          </Picture>
          <Caption
            title="Space moves the cursor"
            text="Slide along the bar to land where you mean to."
          />
        </article>
      </div>
      <ul className={`${styles.facts} ${styles.settings}`}>
        {typingFacts.map((fact) => (
          <li key={fact.title}>
            <Fact {...fact} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function Tools() {
  const { t } = useI18n()
  return (
    <section id="tools" className={styles.chapter}>
      <div className={`${styles.pair} ${styles.toolbox}`}>
        <Picture
          tone="#8b9a99"
          light="15% 0%"
          height={540}
          phone={300}
          className={styles.toolsPicture}
        >
          <Shot
            name="tools"
            alt="The Tools page with eight round buttons"
            className={styles.toolsShot}
          />
        </Picture>
        <div className={styles.head}>
          <h2>
            <I18nText
              source="{tools}, one tap away."
              values={{ tools: <em>{t('Tools')}</em> }}
            />
          </h2>
          <p>
            {t('They open where the keys were, and close when you’re done.')}
          </p>
        </div>
        <ul className={styles.tools}>
          {tools.map(({ icon: Icon, title, text }) => (
            <li key={title}>
              <Icon size={24} strokeWidth={1.6} aria-hidden="true" />
              <div>
                <Fact title={title} text={text} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Skins({ onPick }: { onPick: (choice: string) => void }) {
  const { t } = useI18n()
  const [skin, setSkin] = useState(
    () => keyboardSkins.find(({ id }) => id === 'celadon')!
  )
  return (
    <section id="skins" className={styles.chapter}>
      <div className={styles.head}>
        <h2>
          <I18nText
            source="Eight {skins}, all free."
            values={{ skins: <em>{t('skins')}</em> }}
          />
        </h2>
        <p>
          {t(
            'They follow your phone’s light and dark mode, and Night Flight stays dark. Pick one to try it on.'
          )}
        </p>
      </div>
      <Picture tone={skin.table} light="25% 0%" height={600} phone={330}>
        <div className={styles.center} aria-hidden="true">
          <SkinBoard skin={skin} className={styles.skinBoard} />
        </div>
      </Picture>
      <div className={styles.swatches}>
        {keyboardSkins.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item === skin}
            onClick={() => {
              if (item === skin) return
              setSkin(item)
              onPick(item.id)
            }}
          >
            <SkinChip skin={item} />
            {t(item.name)}
          </button>
        ))}
      </div>
    </section>
  )
}

export function Chapters() {
  const pick = (feature: string) => (choice: string) =>
    trackEvent('keyboard_feature_view', { feature, trigger: 'pick', choice })
  return (
    <>
      <Write />
      <Speak />
      <Translate />
      <Type onPick={pick('type')} />
      <Tools />
      <Skins onPick={pick('skins')} />
    </>
  )
}
