import { endpoint } from './client'
import { fixtures } from '../mocks/phase2'

export function createOffer(application_id:string, name:string, template_id:string, body:string, salary:number, start_date:string) {
  return endpoint('/draft/offers', () => {
    const document_url=URL.createObjectURL(new Blob([name+'\n'+body+'\nGaji: Rp'+salary.toLocaleString('id-ID')+'\nMulai: '+start_date],{type:'text/plain;charset=utf-8'}))
    const offer={id:crypto.randomUUID(),application_id,salary,start_date,document_url,sign_status:'belum' as const}
    fixtures.offers.unshift(offer)
    return offer
  },'POST',{application_id,template_id,salary,start_date})
}
export function sendOffer(id:string) {
  return endpoint('/draft/offers/'+id+'/send',() => {
    const offer=fixtures.offers.find((o) => o.id===id)
    if(!offer || offer.sign_status!=='belum') throw new Error('Penawaran sudah dikirim atau tidak tersedia.')
    offer.sign_status='terkirim'
  },'POST')
}
