import { fixtures } from '../mocks/phase2'
import { endpoint } from './client'

export const sendDocument = (template_id: string, employee_id: string) =>
  endpoint(
    '/draft/signatures',
    () => {
      const template = fixtures.templates.find((t) => t.id === template_id)
      if (!template) throw new Error('Template tidak tersedia.')
      const doc = {
        id: crypto.randomUUID(),
        document_url: URL.createObjectURL(
          new Blob([template.title + '\n\n' + template.body], { type: 'text/plain;charset=utf-8' }),
        ),
        status: 'terkirim',
        signers: [{ employee_id, status: 'menunggu' }],
      }
      fixtures.signatures.unshift(doc)
      return doc
    },
    'POST',
    { template_id, employee_id },
  )
