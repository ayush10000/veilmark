export type Kind = 'Secret'|'Card'|'Name'|'Email'|'UPI'|'PAN'|'Account'|'Aadhaar'|'Phone'|'IFSC'|'GSTIN'|'ABHA'|'DrivingLicence'|'Vehicle'|'VoterID'|'Passport'|'PostalCode'|'Address'|'Custom'
export interface Policy {block?:Kind[]; terms?:string[]; mode?:'tokens'|'solid'}
export interface Entity {type:Kind; start:number; end:number; token:string; blocked:boolean}
export type Result = {counts:Partial<Record<Kind,number>>;entities:Entity[]} & ({decision:'blocked';text:null}|{decision:'masked'|'unchanged';text:string})
export declare const types: readonly Kind[]
export declare function redact(input:string,policy?:Policy):Result
declare const api:{redact:typeof redact;types:typeof types}
export default api
