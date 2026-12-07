// Configuração centralizada da API
// Em produção, usa a variável de ambiente VITE_API_URL (OBRIGATÓRIO no Vercel)
// Em desenvolvimento local, usa localhost:3001 como fallback
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

if (!import.meta.env.VITE_API_URL) {
  console.warn('[API] VITE_API_URL não definido. Usando fallback:', API_URL);
}

export const API_ENDPOINTS = {
  auth: {
    login: `${API_URL}/api/auth/login`,
    register: `${API_URL}/api/auth/registrar`,
    verifyToken: `${API_URL}/api/auth/verify-token`,
    alterarSenha: `${API_URL}/api/auth/alterar-senha`,
    alterarNome: `${API_URL}/api/auth/alterar-nome`,
    alterarFoto: `${API_URL}/api/auth/alterar-foto`,
    forgotPassword: `${API_URL}/api/auth/forgot-password`,
    resetPassword: `${API_URL}/api/auth/reset-password`,
  },
  questoes: {
    list: `${API_URL}/api/questoes`,
    byId: (id) => `${API_URL}/api/questoes/${id}`,
    importJson: `${API_URL}/api/admin/questoes/importar-json`,
    converterTexto: `${API_URL}/api/admin/questoes/converter-texto`,
  },
  usuarios: {
    list: `${API_URL}/api/admin/usuarios`,
    detalhes: `${API_URL}/api/admin/users/detalhes`,
    promote: (id) => `${API_URL}/api/admin/usuarios/${id}/promote`,
    demote: (id) => `${API_URL}/api/admin/usuarios/${id}/demote`,
    delete: (id) => `${API_URL}/api/admin/usuarios/${id}`,
    update: (id) => `${API_URL}/api/admin/users/${id}`,
    estatisticas: (id) => `${API_URL}/api/admin/users/${id}/estatisticas`,
  },
  comentarios: {
    list: `${API_URL}/api/comentarios`,
    delete: (id) => `${API_URL}/api/comentarios/${id}`,
  },
  cadernos: {
    list: `${API_URL}/api/cadernos`,
    byId: (id) => `${API_URL}/api/cadernos/${id}`,
  },
};
