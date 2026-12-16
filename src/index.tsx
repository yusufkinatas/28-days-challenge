import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/figtree'
import '@fontsource-variable/bricolage-grotesque'
import 'tailwindcss/tailwind.css'
import './utils/animations.css'
import './utils/theme.css'

import './supabase/config' // Initialize Supabase
import App from './App'
import { ToastProvider } from './context/ToastContext'
import { registerServiceWorker } from './supabase/reminders'

registerServiceWorker()

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)

root.render(
  <React.StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </React.StrictMode>
)
