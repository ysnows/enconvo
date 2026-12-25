import { ComparisonPage } from '@/components/ComparisonPage'
import { raycastComparison } from '@/data/compare/raycast'
import { i18nStaticProps } from '@/i18n/server'

export default function CompareRaycastPage() {
  return <ComparisonPage comparison={raycastComparison} />
}

export const getStaticProps = i18nStaticProps('/compare/raycast')
