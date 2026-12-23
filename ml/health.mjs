// SPDX-License-Identifier: Apache-2.0
// A small binary classifier over mentions of known health terms. Disease
// vocabulary restricts the domain; training learns contextual disambiguation.
import {healthFeatures} from '../proxy/features.mjs'
const terms='diabetes asthma pneumonia depression cancer hiv migraine anxiety hypertension arthritis dementia epilepsy tuberculosis insomnia malaria anemia eczema covid hepatitis influenza bronchitis glaucoma hypothyroidism obesity autism dyslexia adhd copd stroke pregnancy'.split(' ')
const personal=[
 'his _ treatment','my _ medication','her _ test','their _ results','with _ since','for _ at',
 'my _ symptoms','has _ and','have _ for','his _ is','her _ has','his _ prescription',
 'his _ report','my _ has','my _ started','had _ before','managing _ with','diagnosed _ yesterday',
 'my _ checkup','my _ care','her _ therapy','my _ was','his _ diagnosis','my _ history',
 'mera _ hai','mujhe _ hai','my _','patient _ record','tested _ positive'
]
const general=[
 'about _ treatment','explain _ symptoms','what _ means','the _ statistics','a _ study',
 'on _ research','about _ medication','of _ cases','how _ works','what is _','prevent _ with',
 'understanding _','national _ campaign','about _','_ awareness','is _ common','_',
 'a _ charity','the _ conference','_ treatment','the _ test','of _ diagnosis','_ research','of _ therapy'
]
export function trainHealth(){
 const samples=[],weights=new Map()
 for(const [y,templates] of [[1,personal],[0,general]]){
  for(const pattern of templates){
   const words=pattern.split(' '),i=words.indexOf('_')
   samples.push([healthFeatures(words[i-1],words[i+1]),y])
  }
 }
 for(let epoch=0;epoch<80;epoch++){
  for(const [features,gold] of samples){
   const score=features.reduce((s,k)=>s+(weights.get(k)||0),0)
   const step=0.15*(gold-1/(1+Math.exp(-score)))
   for(const feature of features)weights.set(feature,(weights.get(feature)||0)*0.999+step)
  }
 }
 return {terms,rows:[...weights].map(([k,v])=>[k,Math.round(v*1000)])}
}
