// SPDX-License-Identifier: Apache-2.0
// Run with the optional MCP SDK installed under this directory. No external server.
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {Server} from '@modelcontextprotocol/sdk/server/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {CallToolRequestSchema,ListToolsRequestSchema} from '@modelcontextprotocol/sdk/types.js'
import assert from 'node:assert/strict'
import {actionDemo} from '../../examples/actions.mjs'
import {mcpAction} from '../../proxy/gateway.mjs'

const server=new Server({name:'synthetic-receipts',version:'1.0.0'},{capabilities:{tools:{}}})
const client=new Client({name:'veilmark-check',version:'1.0.0'})
const calls=[]
server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:[{
 name:'send_receipt',description:'Simulate a receipt',inputSchema:{type:'object',
 properties:{recipient:{type:'string'},idempotencyKey:{type:'string'}},required:['recipient','idempotencyKey']}
}]}))
server.setRequestHandler(CallToolRequestSchema,async req=>{
 calls.push(req.params)
 return {content:[{type:'text',text:'not forwarded'}],structuredContent:{status:'completed'}}
})
const [left,right]=InMemoryTransport.createLinkedPair()
await server.connect(left)
await client.connect(right)
const app=await actionDemo({tools:{send_receipt:mcpAction(async()=>client,'send_receipt')}})
try{
 const opts={purpose:'support'}
 const {data}=await app.call('propose',{text:'Use demo@example.org for my receipt.',tools:['send_receipt']},opts)
 assert.equal(calls.length,0)
 const result=await app.call('decide',{id:data.id,decision:'approve'},opts)
 assert.deepEqual(result.data,{status:'completed'})
 assert.equal(calls.length,1)
 assert.equal(calls[0].name,'send_receipt')
 assert.deepEqual(calls[0].arguments,{recipient:'demo@example.org',idempotencyKey:data.id})
 console.log('In-memory MCP approval and tool exchange passed')
}finally{
 app.server.shutdown()
 await client.close()
 await server.close()
}
