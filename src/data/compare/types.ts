// A comparison page's copy. Each string is an English catalog key. A claim about either product
// names the pages it was read on, and `checked` is the day all of them were last read.
export type Claim = { text: string; sources: string[] }

export type Comparison = {
  route: string
  /** Also the page heading and the footer link. */
  name: string
  title: string
  description: string
  other: string
  /** ISO date the source pages were last read. Change it only after reading them again. */
  checked: string
  answer: string
  chooseOther: string[]
  chooseEnconvo: string[]
  rows: { topic: string; enconvo: Claim; other: Claim }[]
  note: { heading: string; text: string; sources: string[] }
  sources: { enconvo: Record<string, string>; other: Record<string, string> }
}
