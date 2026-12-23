// SPDX-License-Identifier: Apache-2.0
// Fixed vocabulary only. Do not label by user, session, route text or prompt.
export function metrics(){
 const totals=new Map()
 const actions={proposed:0,rejected:0,completed:0,pending:0,declined:0,not_found:0,unknown:0,refused:0}
 const evaluations={blocked:0,masked:0,unchanged:0}
 const bounds=[10,25,50,100,250,500,1000,2500,5000,10000,30000,Infinity]
 const buckets=bounds.map(()=>0)
 let count=0,sum=0,masked=0
 return {
  observe(event){
   count++
   if(event.actionOutcome)actions[event.actionOutcome]++
   else if(['propose','decide'].includes(event.operation))actions.refused++
   if(event.evaluation)evaluations[event.evaluation]++
   sum+=event.durationMs
   const outcome=event.status===200?'ok':event.status===429?'limited':
    ['input_blocked','output_blocked'].includes(event.code)?'blocked':
    event.status>=500?'failed':'rejected'
   totals.set(outcome,(totals.get(outcome)||0)+1)
   for(const side of [event.input,event.output]){
    if(side)for(const n of Object.values(side))masked+=n
   }
   bounds.forEach((limit,i)=>{if(event.durationMs<=limit)buckets[i]++})
  },
  render(active,state){
   return [
    '# TYPE veilmark_action_events_total counter',
    ...Object.entries(actions).map(([outcome,n])=>'veilmark_action_events_total{outcome="'+outcome+'"} '+n),
    '# TYPE veilmark_approvals_waiting gauge','veilmark_approvals_waiting '+state.pending,
    '# TYPE veilmark_actions_paused gauge','veilmark_actions_paused '+Number(state.paused),
    '# TYPE veilmark_evaluations_total counter',
    ...Object.entries(evaluations).map(([decision,n])=>'veilmark_evaluations_total{decision="'+decision+'"} '+n),
    '# TYPE veilmark_active gauge','veilmark_active '+active,
    '# TYPE veilmark_matches_total counter','veilmark_matches_total '+masked,
    '# TYPE veilmark_requests_total counter',
    ...['ok','blocked','limited','rejected','failed'].map(k=>
     'veilmark_requests_total{outcome="'+k+'"} '+(totals.get(k)||0)),
    '# TYPE veilmark_duration_seconds histogram',
    ...bounds.map((limit,i)=>'veilmark_duration_seconds_bucket{le="'+
      (limit===Infinity?'+Inf':limit/1000)+'"} '+buckets[i]),
    'veilmark_duration_seconds_sum '+sum/1000,
    'veilmark_duration_seconds_count '+count,''
   ].join('\n')
  }
 }
}
