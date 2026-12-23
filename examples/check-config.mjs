// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs'
import {configure,parseOverlay} from '../proxy/config.mjs'
const read=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
try{
 const cfg=configure(read(process.env.VEILMARK_CONFIG),process.env)
 if(process.env.VEILMARK_POLICY_FILE)cfg.applyPolicy(parseOverlay(readFileSync(process.env.VEILMARK_POLICY_FILE)))
 console.log('Gateway configuration accepted. No external connections made.')
}catch{
 console.error('Configuration refused. Check keys, client permissions, provider settings and policy file.')
 process.exitCode=1
}
