import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './index.css'
import App from './App.tsx'
import { ColorConventionProvider } from './hooks/useColorConvention.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ColorConventionProvider>
      <App />
    </ColorConventionProvider>
  </StrictMode>,
)
