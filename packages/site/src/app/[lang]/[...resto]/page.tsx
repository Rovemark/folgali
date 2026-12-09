import { notFound } from 'next/navigation'
import { generateMetadata } from '../endereco-inexistente/page'

export { generateMetadata }

// Without a loading boundary above this page, Next can send the localized layout with HTTP 404.
export default function UnknownPage() {
  notFound()
}
