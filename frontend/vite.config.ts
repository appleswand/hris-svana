import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build:{rolldownOptions:{output:{codeSplitting:{groups:[
    {name:'react-runtime',test:/node_modules\/(react|react-dom|scheduler)\//,includeDependenciesRecursively:false},
  ]}}}},
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'] },
})
