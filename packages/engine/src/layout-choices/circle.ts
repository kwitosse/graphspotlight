import { createCircularLayout } from '@graphspotlight/layouts'

import { withGroups } from './with-groups.js'

export const createCircle = () =>
  withGroups(createCircularLayout({ circles: 'parts' }))
