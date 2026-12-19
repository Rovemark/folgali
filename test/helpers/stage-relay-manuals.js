// SPDX-License-Identifier: AGPL-3.0-or-later
// Run from the source checkout, passing the root of the isolated relay copy.
import {copyFileSync, mkdirSync, readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join, resolve} from 'node:path'
const source=fileURLToPath(new URL('../../docs/',import.meta.url))
const target=process.argv[2]
if(!target || resolve(target,'docs')===resolve(source))throw Error('Expected an isolated relay copy')
mkdirSync(join(target,'docs'),{recursive:true})
for(const name of ['JOIN.md','JOIN.pt-BR.md','HEARTBEAT.md','HEARTBEAT.pt-BR.md']){
  const file=join(source,name)
  const out=join(target,'docs',name)
  copyFileSync(file,out)
  if(!readFileSync(file).equals(readFileSync(out)))throw Error('Manual copy failed')
}
