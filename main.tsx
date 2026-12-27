import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'

// Cache the currency symbol locally so amounts stay readable while offline.
fetch('/api/settings')
  .then((r) => (r.ok ? r.json() : null))
  .then((s) => {
    if (s?.currency_symbol) localStorage.setItem('lp_currency_symbol', s.currency_symbol)
  })
  .catch(() => undefined)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
