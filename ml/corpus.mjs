// SPDX-License-Identifier: Apache-2.0
// Authored synthetic data. Braced slots identify the only labeled spans.
// No production text, contact lists or benchmark examples enter the trainer.
const first='Kavita Rohan Varun Noor Maya Hina Prakash Sandeep Rehan Amrita Kavya Kunal Farah Kiran Pranav Nitin Asha Divya Sarika Abhay Irfan Tara Simran Neeraj'.split(' ')
const last='Khanna Das Malhotra Shah Iyer Malik Dubey Patil Rai Joshi Reddy Mehta Nair Thakur Pillai Kaur Singh Bhat Rao Gupta Jain Yadav Verma Syed'.split(' ')
const cities='Mysuru|Noida|Kolkata|Panaji|Chennai|Agra|Lucknow|New Delhi|Navi Mumbai|Port Blair|Greater Noida|Bhopal|Pune|Kochi|Kanpur|Patna|Hyderabad|Goa|New Town|Ranchi'.split('|')
const roots='Harbor|Juniper|Azure|Maple|Meridian|Willow|Lakeview|Lotus|Hillside|Evergreen|Bright Valley|Silver Lake|North Star|Monsoon|River Bend|Clear Water'.split('|')
const endings='Hospital Clinic Foundation Bank University School College Labs Systems Technologies Institute Academy Limited Hospital Center Pharmacy Group Services Trust Medical'.split(' ')
const plain='Customer Support|Support Team|Payment History|July|Monday|Customer Care|Help Center|Billing Department|New Year|Order Status|Project Update|Finance Team|Account Settings|Technical Support|Internet Banking|Tax Department|Digital Payments|Privacy Policy|Credit Card|Bank Transfer|Annual Report|Order Details|Service Desk|November|Wednesday|January|March|Friday|English|Hindi|Terms and Conditions|Technical Team|Marketing Team|Customer Service|Operations Team|Project Mango|Invoice Details|Good Morning|Thank You|Human Resources|South Zone|Tutorial|Chat History|Email|Payments|Help|Support|April|Home|Control Panel|Reset Password|Account Balance|Team Lead|Sales|General Manager|Engineering|December|Sunday'.split('|')

const templates=[
 'There is a meeting at {O} tomorrow.', 'A statement from {O} was sent to me.',
 'Visit {O} on Tuesday.', 'Their office at {O} sent a package.',
 'I went to {O} last month.', 'Can you check with {O} about this?',
 'Please join {O} next week.', 'They selected {O} recently.',
 '{O} contacted our team.', 'Visit {L} this month.',
 'They shifted to {L} after graduation.', 'We went back to {L} last June.',
 '{N} signed the invoice.', '{N} booked an appointment.',
 'The request is for {N}.', 'Tell {N} I called.',
 'Have you seen {N} anywhere?', 'The new address in {L} is correct.',
 '{N} submitted a request.', 'Yesterday {N} visited {O} in {L}.',
 '{N} joined {O} in {L}.','The parcel for {N} was late.',
 'I spoke with {N} yesterday.', 'I just spoke to {N} today.',
 'Have you heard from {N} recently?', 'The file belongs to {N}.',
 'I sent the invoice to {N} for review.', 'We spoke about {N} on the call.',
 'Could {N} confirm this?', 'My colleague {N} works at {O}.',
 'Our new manager {N} moved to {L}.', 'I was assisted by {N}.',
 'Her sister {N} is waiting outside.', 'Please notify {N} immediately.',
 'Can you tell {N} about this?', 'I met {N} near {O}.', 'I met with {N} in {L}.',
 'Please contact {N} for more details.', 'Thanks to {N} for the update.',
 'Forward the message to {N}.', 'Please remind {N} to call.',
 'Email {N} the details.', 'I work with {N}.', 'Please call {N} tomorrow.',
 '{N} has a pending refund.', '{N} requested an invoice.',
 '{N} called me yesterday.', '{N} approved the transfer.',
 '{N} will visit {O} tomorrow.', '{N} confirmed the delivery.',
 '{N} said the order arrived.', '{N} wants a callback.',
 '{N} lives in {L}.', 'Today {N} paid the bill.',
 'According to {N}, it was delayed.', 'Hi {N}, welcome back.',
 'Dear {N}, we received your message.', 'The caller was {N}.',
 'My friend {N} needs a refund.', 'My mother {N} accompanied me.',
 'I am {N} from {L}.', 'This is {N} speaking.',
 'The form was signed by {N} today.', 'My name is {N}.',
 'The payment was made by {N}.','We reached out to {N} at {O}.',
 'A ticket was opened by {N}.', 'A message from {N} arrived.',
 'I saw {N} at {O}.', 'Send this to {N} please.',
 'Maine {N} se baat ki.', 'Kal {N} ne payment kiya.',
 '{N} ko refund chahiye.', 'Mujhe {N} ka phone aaya.',
 '{N} ke liye ticket banao.', '{N} ji se pooch lo.',
 'I live in {L}.','We are staying in {L} today.',
 'My family is based in {L}.','We moved from {L} to {L}.',
 'I flew to {L} last week.', 'Our office is in {L}.',
 'She relocated to {L}.', 'Please ship it to {L}.',
 'The order arrived in {L}.','A new branch near {L} opened.',
 'We are visiting {L}.','I was born in {L}.',
 'We travelled through {L}.','My train from {L} is delayed.',
 'Main {L} mein rehta hoon.', '{L} se order aaya hai.',
 'The appointment at {O} is confirmed.', 'I work for {O}.',
 'We visited {O} today.', 'She studies at {O}.',
 'Our partner is {O}.','{O} sent the report.', '{O} in {L} is open.',
 'My employer is {O}.', 'I was admitted to {O} yesterday.',
 'She called {O} to check.', 'This invoice is from {O}.',
 'Please visit {O} for help.', 'The account is with {O}.',
 'I contacted {O} regarding the payment.', 'My appointment with {O} is today.',
 'The nearest branch of {O} is in {L}.','{N} works for {O}.',
 'Please show {X}.', 'I spoke to {X} today.', 'Open {X} now.',
 'Please contact {X} for more details.', 'I visited {X}.',
 'The new {X} is ready.', 'Did you check {X} yesterday?',
 'Choose {X} to continue.', 'Try {X} instead.', 'It was sent by {X}.',
 'View my {X}.', 'I sent a request to {X}.', 'My issue is with {X}.',
 'Thanks to {X} for the help.', 'Send the message to {X}.',
 'We met on {X}.', 'I work in {X}.','Check in {X}.', 'See {X} for details.',
 'Please call {X} tomorrow.', 'Today I need help with {X}.',
 '{X} is available.', '{X} has been updated.', '{X} will be closed.',
 '{X} confirmed the delivery.', '{X} said it was late.', '{X}.',
 'Is {X} available in {L}?', 'Ask {N} to open {X}.',
 'My {X} failed.', 'My {X} is pending.', 'Can you tell me about {X}?'
]
export function* corpus(random){
 const pick=arr=>arr[Math.floor(random()*arr.length)]
 for(const template of templates){
  for(let i=0;i<64;i++){
   const labels=[]
   let text='',position=0
   for(const m of template.matchAll(/\{([NLOX])\}/g)){
    text+=template.slice(position,m.index)
    position=m.index+m[0].length
    const a=text.length
    switch(m[1]){
     case 'N':text+=pick(first)+(i%3?' '+pick(last):'');break
     case 'L':text+=pick(cities);break
     case 'O':text+=pick(roots)+' '+pick(endings);break
     case 'X':text+=pick(plain);break
    }
    if(m[1]!=='X')labels.push({start:a,end:text.length,type:{N:'Name',L:'Location',O:'Organization'}[m[1]]})
   }
   yield {text:text+template.slice(position),labels}
  }
 }
 for(const lead of ['Can you show','Could you update','Give me','Send me','Tell me about','Let me see',
  'Allow access to','Is there a problem with','Are there any updates to','Did you check',
  'Does the app support','Show me','Have you checked','May I see','When can I view',
  'What happened to','Where can I find','Who approved','How can I access','Why did you remove',
  'Which page shows','My question is about','Your team updated','We need','This affects',
  'That explains','The portal displays','Please correct','Should I save','Would you share',
  'Get me','Do I need','Use','It depends on']){
  for(const tail of ['my payment history','the signed invoice','the receipt','the status','my billing information']){
   yield {text:lead+' '+tail+'.',labels:[]}
  }
 }
 for(const text of ['Hello','Thanks','Hi','Say hello to [EMAIL_1].','Email [EMAIL_1]. Call [PHONE_1].',
  'Pay [UPI_1]','Email [EMAIL_1] about my refund.','Local mock received: Email [EMAIL_1] about my refund.',
  'Contact [EMAIL_1].','Use the dashboard.','Can I help you?','Hello World','Thank you for your interest.',
  'Customer Name:','Applicant Name:','Bank Account Number:','PIN Code:','Contact Number:',
  'Order reference:','My name is','Subject: Payment failed','Postal Code:','Phone Number:',
  'Incident Date','Vehicle Registration No:','Driving Licence No:','Residential Address:',
  'Please reply soon.','Agent: Hello','Name:','Account:','Happy Birthday','Today is Monday.']){
  for(let i=0;i<20;i++)yield {text,labels:[]}
 }
}
