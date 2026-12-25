import { ComparisonPage } from '@/components/ComparisonPage'
import { multicaComparison } from '@/data/compare/multica'
import { i18nStaticProps } from '@/i18n/server'

export default function CompareMulticaPage() {
  return <ComparisonPage comparison={multicaComparison} />
}

export const getStaticProps = i18nStaticProps('/compare/multica')
