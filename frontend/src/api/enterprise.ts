import {endpoint,list,params} from './client'
import * as db from '../mocks/enterprise'
import type {Simulation,RoleDef,DataSubjectRequest,Branding,SsoSettings,Webhook} from '../types/draft/enterprise'
export const getEntities=()=>endpoint('/entities',()=>db.entities)
export const summary=(scope:string)=>endpoint('/consolidated-summary'+params({entity_id:scope}),()=>({
 entities:db.entities.filter(e=>scope==='all'||scope===e.id).map(e=>({entity_id:e.id,...db.metrics[e.id]})),totals:db.metrics[scope]}))
export const risk=(scope:string)=>endpoint('/analytics/attrition'+params({entity_id:scope}),()=>scope==='all'?Object.values(db.risks).flat():db.risks[scope]??[])
export const simulations=(scope:string)=>endpoint('/simulations'+params({entity_id:scope}),()=>db.simulations.filter(s=>s.inputs.some(i=>i.scope===scope)))
export const runSimulation=(name:string,inputs:Simulation['inputs'])=>endpoint('/simulations/preview',()=>db.simulate(name,inputs),'POST',{name,inputs})
export const saveSimulation=(s:Simulation)=>endpoint('/simulations',()=>{if(!db.simulations.some(x=>x.id===s.id))db.simulations.push(s);return s},'POST',{preview_id:s.id})
export const integrations=()=>endpoint('/integrations',()=>db.integrations.map(x=>({...x})))
export const connect=(id:string,active:boolean)=>endpoint('/integrations/'+id,()=>Object.assign(db.integrations.find(x=>x.id===id)!,{status:active?'tersambung':'putus',error_message:null,last_sync_at:active?new Date().toISOString():null}),'PATCH',{active})
export const getRoles=()=>endpoint('/role-definitions',()=>structuredClone(db.roles))
export const saveRole=(role:RoleDef)=>endpoint('/role-definitions'+(role.id?'/'+role.id:''),()=>{
 const index=db.roles.findIndex(r=>r.id===role.id)
 if(index<0) db.roles.push({...role,id:crypto.randomUUID()})
 else db.roles[index]=structuredClone(role)
 return true},role.id?'PUT':'POST',role)
export interface AuditFilters {actor?:string;action?:string;entity?:string;from?:string;to?:string;entity_id?:string}
export function getAudit(filters:AuditFilters,page:number){
 return endpoint('/audit-logs'+params({...filters,page,per_page:100}),()=>list(db.audit.filter(row=>
 (!filters.actor||row.actor_name.toLowerCase().includes(filters.actor.toLowerCase()))&&(!filters.entity||row.entity.includes(filters.entity))&&(!filters.action||row.action===filters.action)&&(!filters.entity_id||filters.entity_id==='all'||row.entity_id===filters.entity_id)&&(!filters.from||row.at.slice(0,10)>=filters.from)&&(!filters.to||row.at.slice(0,10)<=filters.to)),page,100))
}
export const privacy=(employee?:string)=>endpoint(employee?'/me/privacy':'/privacy',()=>({
 requests:db.requests.filter(r=>!employee||r.employee_id===employee),consents:db.consents.filter(c=>!employee||c.employee_id===employee),retention:employee?[]:structuredClone(db.retention),incidents:employee?[]:[...db.incidents]}))
export const submitRequest=(employee:string,kind:DataSubjectRequest['kind'],detail:string)=>endpoint('/me/privacy/requests',()=>{
 const due=new Date();due.setDate(due.getDate()+14)
 db.requests.unshift({id:crypto.randomUUID(),employee_id:employee,kind,status:'diajukan',due_date:due.toISOString().slice(0,10),handled_by:null});return true},'POST',{kind,detail})
export const handleRequest=(id:string,actor:string)=>endpoint('/privacy/requests/'+id,()=>Object.assign(db.requests.find(x=>x.id===id)!,{status:'ditangani',handled_by:actor}),'PATCH',{status:'ditangani'})
export const saveRetention=(category:string,years:number)=>endpoint('/privacy/retention',()=>Object.assign(db.retention.find(x=>x.data_category===category)!,{keep_years:years}),'PUT',{data_category:category,keep_years:years})
export const incident=(severity:string)=>endpoint('/privacy/incidents',()=>db.incidents.unshift({id:crypto.randomUUID(),severity,status:'tercatat',detected_at:new Date().toISOString(),notified_at:null}),'POST',{severity})
export const getSso=()=>endpoint('/sso/settings',()=>structuredClone(db.sso))
export const setSso=(data:SsoSettings)=>endpoint('/sso/settings',()=>Object.assign(db.sso,data),'PUT',data)
export const getBrand=()=>endpoint('/branding',()=>({...db.branding}))
export const setBrand=(data:Branding)=>endpoint('/branding',()=>Object.assign(db.branding,data),'PUT',data)
export const developer=()=>endpoint('/developer',()=>({keys:structuredClone(db.keys),hooks:structuredClone(db.hooks)}))
export const createKey=(name:string,scopes:string[])=>endpoint('/developer/keys',()=>{
 const secret='sv_'+crypto.randomUUID().replaceAll('-','')
 db.keys.push({id:crypto.randomUUID(),name,prefix:secret.slice(0,8),scopes,created_at:new Date().toISOString(),last_used_at:null});return {secret}},'POST',{name,scopes})
export const revokeKey=(id:string)=>endpoint('/developer/keys/'+id,()=>{const i=db.keys.findIndex(x=>x.id===id);if(i>=0)db.keys.splice(i,1)},'DELETE')
export const createHook=(url:string,events:string[])=>endpoint('/developer/webhooks',()=>db.hooks.push({id:crypto.randomUUID(),url,events,active:true,last_status:null}),'POST',{url,events})
export const updateHook=(hook:Webhook,test:boolean)=>endpoint('/developer/webhooks/'+hook.id+(test?'/test':''),()=>Object.assign(db.hooks.find(x=>x.id===hook.id)!,test?{last_status:'200 OK'}:{active:!hook.active}),test?'POST':'PATCH',test?{}:{active:!hook.active})
