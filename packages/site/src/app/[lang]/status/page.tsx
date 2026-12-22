import { institutionalMetadata, institutionalPage } from '@/components/editorial/Institutional'
import { ExtraStatus, StatusNow } from '@/components/editorial/extras'

export const generateMetadata = institutionalMetadata('status')
export default institutionalPage('status', { top: StatusNow, extra: ExtraStatus, extraBefore: true })
