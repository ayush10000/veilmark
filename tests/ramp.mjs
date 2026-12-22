// Local deterministic stages only. The child creates an isolated mock gateway.
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const entry=fileURLToPath(new URL('./gateway-load.mjs',import.meta.url))
for(const rate of [40,120,250,500,40]){
 console.log('Offered requests per second',rate)
 const p=spawnSync(process.execPath,[entry,'--soak'],{stdio:'inherit',timeout:120000,
  env:{...process.env,SOAK_SECONDS:'10',SOAK_RPS:String(rate)}})
 if(p.status!==0)process.exitCode=1
}
