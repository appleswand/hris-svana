import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('mengirim aduan tanpa identitas sesi dan tanpa referrer', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false')
  localStorage.setItem('hris_token', 'token-contoh')
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({id:'kode-acak'}), {status:201}))
  vi.stubGlobal('fetch', fetcher)
  const {submitGrievance} = await import('./engagement')
  await expect(submitGrievance('Fasilitas', 'Lampu perlu diganti')).resolves.toEqual({id:'kode-acak'})
  const [url, options] = fetcher.mock.calls[0]
  expect(url).toBe('/api/v1/grievances')
  expect(options).toMatchObject({method:'POST', credentials:'omit', referrerPolicy:'no-referrer'})
  expect(new Headers(options.headers).has('Authorization')).toBe(false)
  expect(JSON.parse(options.body)).toEqual({category:'Fasilitas',message:'Lampu perlu diganti'})
})

it('menggunakan POST SSE terautentikasi dan menunggu bingkai akhir', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false')
  localStorage.setItem('hris_token','token-contoh')
  const final={id:'uji',role:'assistant',content:'Jawaban',sources:[],proposed_actions:[],created_at:new Date().toISOString()}
  const response=new Response('event: delta\ndata: {"text":"Jawaban"}\n\nevent: done\ndata: '+JSON.stringify(final)+'\n\n',{headers:{'Content-Type':'text/event-stream'}})
  const fetcher=vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch',fetcher)
  const {sendMessage}=await import('./assistant')
  const update=vi.fn()
  await expect(sendMessage('Pertanyaan',update,new AbortController().signal)).resolves.toEqual(final)
  expect(update).toHaveBeenCalledTimes(2)
  expect(fetcher.mock.calls[0][0]).toBe('/api/v1/assistant/messages')
  expect(fetcher.mock.calls[0][1]).toMatchObject({method:'POST',headers:{Accept:'text/event-stream',Authorization:'Bearer token-contoh'}})
})

it('mengambil seluruh halaman radar untuk ringkasan tingkat keparahan', async () => {
  vi.stubEnv('VITE_USE_MOCK','false')
  const fetcher=vi.fn()
  for(const page of [1,2])fetcher.mockResolvedValueOnce(new Response(JSON.stringify({data:[{id:'item-'+page}],meta:{page,per_page:1,total:2}})))
  vi.stubGlobal('fetch',fetcher)
  const {getCompliance}=await import('./compliance')
  expect(await getCompliance()).toEqual([{id:'item-1'},{id:'item-2'}])
  expect(fetcher.mock.calls[1][0]).toBe('/api/v1/compliance/items?page=2')
})
