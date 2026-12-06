import { useContext } from 'react';
import { Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { ThemeContext } from './context/ThemeContext';
import { AuthContext } from './context/AuthContext';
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
import StreakBar from './components/StreakBar';
import './App.css';

// ... rest of imports stay same, then update the header nav:"

function App() {
  const { theme, toggleTheme } = useContext(ThemeContext);
  const { token, logout, user } = useContext(AuthContext);
  const location = useLocation();

  // Nao mostra o header nas paginas de login e registro
  const showHeader = !['/login', '/registrar', '/esqueci-senha', '/redefinir-senha'].some(path => location.pathname.startsWith(path));

  return (
    <div className="app-wrapper">
      <Toaster position="top-right" />
      {showHeader && (
        <header className="header-sistema">
          <h1><Link to="/">Gabaritei</Link></h1>
          <nav className="main-nav">
            <Link to="/" className={location.pathname === '/' ? 'active' : ''}>Questões</Link>
            <Link to="/cadernos" className={location.pathname.startsWith('/cadernos') ? 'active' : ''}>Cadernos</Link>
            <Link to="/simulados" className={location.pathname.startsWith('/simulados') ? 'active' : ''}>Simulados</Link>
            <Link to="/estatisticas" className={location.pathname === '/estatisticas' ? 'active' : ''}>Estatísticas</Link>
            {user && user.role === 'admin' && (
              <Link to="/admin" className={location.pathname === '/admin' ? 'active' : ''}>Admin</Link>
            )}
          </nav>
          <div className="header-actions">
            {token && <StreakBar />}
            <button onClick={toggleTheme} className="btn-tema" title="Mudar tema">
              {theme === 'light' ? '🌙' : '☀️'}
            </button>
            {token && (
              <button onClick={logout} className="btn-logout">Sair</button>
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
          </Route>
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
