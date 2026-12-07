import { useContext, useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { ThemeContext } from './context/ThemeContext';
import { AuthContext } from './context/AuthContext';
import { API_ENDPOINTS } from './config/api';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import QuestoesPage from './pages/QuestoesPage';
import EstatisticasPage from './pages/EstatisticasPage';
import CadernosPage from './pages/CadernosPage';
import CadernoQuestoesPage from './pages/CadernoQuestoesPage';
import CadernoErrosPage from './pages/CadernoErrosPage';
import SimuladosPage from './pages/SimuladosPage';
import SimuladoExecucaoPage from './pages/SimuladoExecucaoPage';
import ProtectedRoute from './components/ProtectedRoute';
import AdminRoute from './components/AdminRoute';
import AdminPage from './pages/AdminPage';
import PerfilPage from './pages/PerfilPage';
import StreakBar from './components/StreakBar';
import './App.css';

// ... rest of imports stay same, then update the header nav:"

function App() {
  const { theme, toggleTheme } = useContext(ThemeContext);
  const { token, logout, user } = useContext(AuthContext);
  const location = useLocation();
  const [fotoPerfil, setFotoPerfil] = useState('');

  useEffect(() => {
    if (token && user && user.email) {
      const foto = localStorage.getItem(`gab_foto_url_${user.email}`);
      if (foto) setFotoPerfil(foto);
    } else {
      setFotoPerfil('');
    }
  }, [token, user]);

  // Sincroniza a foto de perfil do servidor (persistida entre dispositivos)
  useEffect(() => {
    if (!token || !user || !user.email) return;
    const carregarFotoServidor = async () => {
      try {
        const response = await fetch(API_ENDPOINTS.auth.verifyToken, {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
        if (response.ok) {
          const data = await response.json();
          if (data.user && data.user.foto_url) {
            const chave = `gab_foto_url_${user.email}`;
            localStorage.setItem(chave, data.user.foto_url);
            setFotoPerfil(data.user.foto_url);
          }
        }
      } catch (err) {
        console.warn('Não foi possível sincronizar a foto do servidor.', err);
      }
    };
    carregarFotoServidor();
  }, [token, user]);

  // Nao mostra o header nas paginas de login e registro
  const showHeader = !['/login', '/registrar', '/esqueci-senha', '/redefinir-senha'].some(path => location.pathname.startsWith(path));

  return (
    <div className="app-wrapper">
      <Toaster position="top-right" />
      {showHeader && (
        <header className="header-sistema">
          <h1>
            <Link to="/">
              <svg
                className="logo-raio"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M13 2l-6 12h4l-3 6 6-6h-4l3-6z"
                  fill="currentColor"
                />
              </svg>
              Gabaritei
            </Link>
          </h1>
          <div className="header-central">
            <nav className="main-nav">
              <Link to="/" className={location.pathname === '/' ? 'active' : ''}>Questões</Link>
              <Link to="/cadernos" className={location.pathname.startsWith('/cadernos') ? 'active' : ''}>Cadernos</Link>
              <Link to="/simulados" className={location.pathname.startsWith('/simulados') ? 'active' : ''}>Simulados</Link>
              <Link to="/estatisticas" className={location.pathname === '/estatisticas' ? 'active' : ''}>Estatísticas</Link>
              {user && user.role === 'admin' && (
                <Link to="/admin" className={location.pathname === '/admin' ? 'active' : ''}>Admin</Link>
              )}
            </nav>
          </div>
          <div className="header-actions">
            {token && <StreakBar />}
            <button onClick={toggleTheme} className="btn-tema" title="Mudar tema">
              {theme === 'light' ? '🌙' : '☀️'}
            </button>
            {token && (
              <Link to="/perfil" className="btn-perfil-header" title="Meu Perfil">
                {fotoPerfil ? (
                  <img src={fotoPerfil} alt="Foto de perfil" className="perfil-header-foto" />
                ) : (
                  '👤'
                )}
              </Link>
            )}
          </div>
        </header>
      )}
      <main>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/registrar" element={<RegisterPage />} />
          <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
          <Route path="/redefinir-senha/:token" element={<ResetPasswordPage />} />
          <Route path="/" element={<ProtectedRoute />}>
            <Route index element={<QuestoesPage />} />
            <Route path="estatisticas" element={<EstatisticasPage />} />
            <Route path="cadernos" element={<CadernosPage />} />
            <Route path="cadernos/erros" element={<CadernoErrosPage />} />
            <Route path="cadernos/:id" element={<CadernoQuestoesPage />} />
            <Route path="simulados" element={<SimuladosPage />} />
            <Route path="simulados/:id" element={<SimuladoExecucaoPage />} />
            <Route path="admin" element={<AdminRoute><AdminPage /></AdminRoute>} />
          <Route path="perfil" element={<PerfilPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
