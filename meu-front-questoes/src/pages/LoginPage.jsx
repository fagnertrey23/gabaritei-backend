import { useState, useContext } from 'react';
import { Link } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { Toaster } from 'react-hot-toast';

const LoginPage = () => {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const { login } = useContext(AuthContext);

  const handleSubmit = (e) => {
    e.preventDefault();
    login(email, senha);
  };

  return (
    <div className="auth-container">
      
      <form onSubmit={handleSubmit} className="auth-form">
        <h2>Meu Sistema de Questões</h2>
        <p>Acesse sua conta para continuar.</p>
        <div className="form-group">
          <label htmlFor="email">Email</label>
          <input type="email" id="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="form-group">
          <label htmlFor="senha">Senha</label>
          <input type="password" id="senha" value={senha} onChange={(e) => setSenha(e.target.value)} required />
        </div>
        <button type="submit" className="btn-auth">Entrar</button>
        <div className="auth-link">
          Não tem uma conta? <Link to="/registrar">Registre-se</Link>
        </div>
        <div className="auth-link">
          <Link to="/esqueci-senha">Esqueci minha senha</Link>
        </div>
      </form>
    </div>
  );
};

export default LoginPage;