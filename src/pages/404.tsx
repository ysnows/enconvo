import NotFoundView from '@/components/NotFoundView'
import { i18nStaticProps } from '@/i18n/server'

export default function NotFound() {
  return <NotFoundView />
}
export const getStaticProps = i18nStaticProps('/404')
