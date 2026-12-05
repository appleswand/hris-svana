import { translate } from '../i18n'
import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createPolicy, deletePolicy, getPolicies, getPolicy } from '../api/policy'
import { useSession } from '../components/session'
import { Data, Failure, Field, Heading } from '../components/ui'

/** Peraturan Perusahaan dan SOP: dibaca semua karyawan, dijadikan sumber jawaban Vana. */
export function Policies() {
  const me = useSession()
  const client = useQueryClient()
  const list = useQuery({ queryKey: ['policies'], queryFn: getPolicies })
  const [open, setOpen] = useState('')
  const doc = useQuery({ queryKey: ['policy', open], queryFn: () => getPolicy(open), enabled: !!open })
  const refresh = () => client.invalidateQueries({ queryKey: ['policies'] })
  const create = useMutation({ mutationFn: createPolicy, onSuccess: refresh })
  const remove = useMutation({ mutationFn: deletePolicy, onSuccess: () => { setOpen(''); void refresh() } })
  const admin = me.role === 'admin_hr'
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const file = data.get('file')
    // File .txt dibaca di browser; PDF/Word: salin isinya lalu tempel.
    const content = file instanceof File && file.size ? await file.text() : String(data.get('content') ?? '')
    create.mutate({ title: String(data.get('title')), content }, { onSuccess: () => form.reset() })
  }
  return <><Heading title="Peraturan dan SOP" description="Peraturan Perusahaan, SOP, dan kebijakan. Vana memakai teks ini untuk menjawab pertanyaan karyawan." />
    {admin && <section className="panel section"><h2>{translate('Tambah dokumen')}</h2><form className="form-grid" onSubmit={(e) => void submit(e)}>
      <Field label="Judul" field="title" error={create.error}><input name="title" required maxLength={150} placeholder={translate('Contoh: Peraturan Perusahaan 2026')} /></Field>
      <Field label="Berkas teks (.txt, opsional)"><input name="file" type="file" accept=".txt,text/plain" /></Field>
      <Field label="Atau tempel isi dokumen" field="content" error={create.error}><textarea name="content" rows={8} placeholder={translate('Salin isi Peraturan Perusahaan dari PDF/Word lalu tempel di sini.')} /></Field>
      {create.error && <Failure error={create.error} />}
      {create.data && <p role="status" className="wide">{translate(create.data.vectors ? 'Tersimpan dan siap dipakai AI.' : 'Tersimpan. Vana akan menampilkan kutipan yang relevan.')}</p>}
      <div className="actions"><button className="primary" disabled={create.isPending}>{translate('Simpan')}</button></div>
    </form></section>}
    <section className="panel section"><Data query={list} empty="Belum ada peraturan atau SOP">{({ data }) => <div className="actions">
      {data.map((d) => <button key={d.id} aria-pressed={open === d.id} onClick={() => setOpen(d.id)}>{d.title}</button>)}
    </div>}</Data></section>
    {open && <section className="panel section"><Data query={doc}>{(d) => <>
      <div className="section-head"><h2>{d.title}</h2>{admin && <button disabled={remove.isPending} onClick={() => remove.mutate(d.id)}>{translate('Hapus')}</button>}</div>
      <p style={{ whiteSpace: 'pre-wrap' }}>{d.content}</p>
    </>}</Data></section>}
  </>
}
