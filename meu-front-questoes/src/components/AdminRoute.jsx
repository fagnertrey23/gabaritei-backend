import React, { useContext } from 'react';
import { Navigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import toast from 'react-hot-toast';

function AdminRoute({ children }) {
  const { user, loading } = useContext(AuthContext);

  if (loading) {
    return <div>Carregando...</div>; // Ou um spinner de carregamento
  }

  // Se o usuário não está logado (user é null ou undefined), ou não é admin
  if (!user || user.role !== 'admin') {
    toast.error("Você não tem permissão para acessar esta página.");
    return <Navigate to="/" replace />;
  }

  return children;
}

export default AdminRoute;