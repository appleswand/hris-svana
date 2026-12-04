import {endpoint} from './client'
import {performance} from '../mocks/phase3'
import type {Review,ReviewCycle,OneOnOne,CalibrationEntry} from '../types/draft/phase3'
export const getPerformance=()=>endpoint('/performance/workspace',()=>structuredClone(performance))
export const saveCycle=(input:Omit<ReviewCycle,'id'>,id?:string)=>endpoint('/performance/cycles'+(id?'/'+id:''),()=>{
  if(input.end_date<input.start_date)throw new Error('Tanggal akhir harus setelah tanggal mulai.')
  const row={...input,id:id??crypto.randomUUID()}
  const existing=performance.cycles.findIndex(c=>c.id===id)
  if(existing>=0)performance.cycles[existing]=row
  else performance.cycles.unshift(row)
  return row
},id?'PATCH':'POST',input)
export const checkInKr=(objective:string,kr:string,current:number)=>endpoint('/objectives/'+objective+'/key-results/'+kr+'/check-ins',()=>{
  const row=performance.objectives.find(o=>o.id===objective)?.key_results.find(k=>k.id===kr)
  if(!row)throw new Error('Key result tidak tersedia.')
  row.current=current
},'POST',{current})
export const submitReview=(input:Omit<Review,'id'|'status'>)=>endpoint('/reviews',()=>{
  const row={...input,id:crypto.randomUUID(),status:'terkirim'}
  performance.reviews.unshift(row);return row
},'POST',input)
export const saveMeeting=(input:Omit<OneOnOne,'id'>)=>endpoint('/one-on-ones',()=>{
  const row={...input,id:crypto.randomUUID()};performance.notes.unshift(row);return row
},'POST',input)
export const saveCalibration=(cycle_id:string,entry:CalibrationEntry)=>endpoint('/review-cycles/'+cycle_id+'/calibration/'+entry.employee_id,()=>{
  const row=performance.calibration.find(r=>r.employee_id===entry.employee_id)
  if(!row)throw new Error('Karyawan belum tersedia pada kalibrasi.')
  Object.assign(row,entry)
},'PATCH',entry)
