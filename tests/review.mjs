// A separate, hand-written challenge set. Keep misses visible, including known limits.
import {redact} from '../index.mjs'
const spans=[
 ['mobile','Callback: {+91-91234-56789} today'],
 ['mobile','WhatsApp {९८७६५ ४३२१०} ASAP'],
 ['mobile','Tel: {+91 99 88 77 66 55}'],
 ['mobile','Call me {nine eight seven six five four three two one zero}'],
 ['email','{billing+qa@example.test} sent this'],
 ['email','mail {alpha [at] example [dot] org}'],
 ['email','cc: {alex.smith@example.co.uk}'],
 ['email','ID {contact＠example.net}'],
 ['upi','VPA: {f.test-302@okaxis}'],
 ['upi','भुगतान {raj@bank} पर'],
 ['upi','ID {r_17@upi}'],
 ['pan','PAN is {a b c d e 9 8 7 6 z}.'],
 ['pan','Copy {MNO\u200bPQ5689A}'],
 ['pan','PAN {TESTX/9901/Q}'],
 ['aadhaar','आधार {१२३४ १२३४ १२३४}'],
 ['aadhaar','ID {4567–8901–2345}'],
 ['aadhaar','UID {೪೫೬೭ ೮೯೦೧ ೨೩೪೫}'],
 ['account','खाता नंबर {0123456789}'],
 ['account','A/C No: {4500 1234 5678 9900}'],
 ['account','Bank acct {91234567890}'],
 ['name','Hi, this is {Anika Sen}.'],
 ['name','Name: {Dev Joshi}'],
 ['name','My name is {Mary-Jane Doe}.'],
 ['name','Mera naam {aman verma} hai.'],
 ['name','नाम है {दीपक कुमार}।'],
 ['card','Test payment {4242 4242 4242 4242}'],
 ['card','Test card {378282246310005}'],
 ['ifsc','Route to {TEST0ABC123}.'],
 ['secret','{Your OTP is 002911}'],
 ['secret','{123456 is your OTP}'],
 ['secret','{password=exampleOnly}'],
 ['secret','{पासवर्ड: नमूना}'],
 ['secret','{code for login is 765442}']
]
const clean=['I am tired','I am Ready','Do you accept UPI?','OTP expired','Where is order 9090909090?', 'My postal PIN code is 560001','Ref ORD-913','₹1234.50','password reset instructions','Branch name: Finance Operations','Your balance is zero','Email me tomorrow','Please update PAN','IFSC lookup','Payment due 2027-05-13','Ticket #35451']
let missed=[],extra=[],covered=0,exact=0,blocks=0
for(const [type,s] of spans){
 const start=s.indexOf('{'),end=s.indexOf('}')-1
 const r=redact(s.replace(/[{}]/g,''))
 if(type==='secret'){
  if(r.decision==='blocked')blocks++
  else missed.push(type+': '+s)
 }else{
  if(r.entities.some(e=>e.start<=start&&e.end>=end))covered++
  else missed.push(type+': '+s)
  if(r.entities.some(e=>e.start===start&&e.end===end))exact++
 }
}
for(const s of clean)if(redact(s).decision!=='unchanged')extra.push(s)
console.log(JSON.stringify({sensitive:spans.length,covered,exact,blocks,missed,clean:clean.length,extra},null,2))


if(missed.length||extra.length>2||exact!==28||blocks!==5)process.exitCode=1
