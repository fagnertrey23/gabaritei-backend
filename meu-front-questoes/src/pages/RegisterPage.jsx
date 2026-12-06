import { useState, useContext } from 'react';
import { Link } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { Toaster } from 'react-hot-toast';

const RegisterPage = () => {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const { registrar } = useContext(AuthContext);

  const handleSubmit = (e) => {
    e.preventDefault();
    registrar(email, senha);
  };

  return (
    <div className="auth-container">
      
      <form onSubmit={handleSubmit} className="auth-form">
        <h2>Criar Conta</h2>
        <p>Crie sua conta para salvar seu progresso.</p>
        <div className="form-group">
          <label htmlFor="email">Email</label>
          <input type="email" id="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="form-group">
          <label htmlFor="senha">Senha (mín. 6 caracteres)</label>
          <input type="password" id="senha" value={senha} onChange={(e) => setSenha(e.target.value)} required />
        </div>
        <button type="submit" className="btn-auth">Registrar</button>
        <div className="auth-link">
          Já tem uma conta? <Link to="/login">Faça login</Link>
        </div>
      </form>
    </div>
  );
};

export default RegisterPage;