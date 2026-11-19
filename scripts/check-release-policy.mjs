import { log } from 'node:console'
import { checkWorkspaceFamily } from './release-policy.mjs'
const result = await checkWorkspaceFamily()
log(JSON.stringify(result, null, 2))
