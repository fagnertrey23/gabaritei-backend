import { useContext } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';

const ProtectedRoute = () => {
  const { token, loading } = useContext(AuthContext);

  if (loading) {
    return <div>Carregando...</div>; // Ou um spinner
  }

  // Se não estiver logado, redireciona para a página de login
  return token ? <Outlet /> : <Navigate to="/login" replace />;
};

export default ProtectedRoute;