import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = (
    process.env.VITE_DEV_API_PROXY_TARGET ||
    process.env.VITE_API_BASE_URL ||
    env.VITE_DEV_API_PROXY_TARGET ||
    env.VITE_API_BASE_URL ||
    'http://127.0.0.1:8000'
  ).replace(
    /\/+$/,
    '',
  )

  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/outputs': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  }
})
