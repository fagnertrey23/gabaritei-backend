import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './context/AuthProvider.jsx'
import { ThemeProvider } from './context/ThemeProvider.jsx' // ADICIONE ESTA LINHA
import App from './App.jsx'
import './index.css' // ADICIONE ESTA LINHA, SE AINDA NÃO ESTIVER PRESENTE
import './App.css'
import './page-polish.css' // Estilização refinada (modais, cadernos, simulados, detalhes)

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ThemeProvider> {/* ENVOLVA <App /> COM <ThemeProvider> */}
          <App />
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
)