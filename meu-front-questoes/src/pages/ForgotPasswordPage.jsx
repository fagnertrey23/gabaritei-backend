import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast, { Toaster } from 'react-hot-toast';
import { API_URL } from '../config/api';

const ForgotPasswordPage = () => {
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
        const response = await fetch(`${API_URL}/api/auth/forgot-password`, {
            method: 'POST',
            headers: {
            'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email }),
        });
  
        const data = await response.json();
  
        if (response.ok) {
            toast.success(data.message);
        } else {
            toast.error(data.message);
        }
    } catch (error) {
        toast.error('Erro ao solicitar redefinição de senha.');
    }
  };

  return (
    <div className="auth-container">
      <Toaster />
      <form onSubmit={handleSubmit} className="auth-form">
        <h2>Esqueceu sua senha?</h2>
        <p>Insira seu e-mail ou número de telefone para redefinir sua senha.</p>
        <div className="form-group">
          <label htmlFor="email">Email</label>
          <input type="email" id="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="form-group">
          <label htmlFor="phone">Telefone</label>
          <input type="tel" id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} disabled />
        </div>
        <button type="submit" className="btn-auth">Redefinir Senha</button>
        <div className="auth-link">
          Lembrou sua senha? <Link to="/login">Login</Link>
        </div>
      </form>
    </div>
  );
};

export default ForgotPasswordPage;
