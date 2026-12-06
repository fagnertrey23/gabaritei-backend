import { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import toast, { Toaster } from 'react-hot-toast';

const ResetPasswordPage = () => {
    const { token } = useParams();
    const navigate = useNavigate();
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    useEffect(() => {
        const verifyToken = async () => {
            try {
                const response = await fetch(`/api/auth/reset-password/${token}`);
                const data = await response.json();
                if (!data.valid) {
                    toast.error(data.erro || 'Token inválido ou expirado.');
                    navigate('/esqueci-senha');
                }
            } catch (error) {
                toast.error('Erro ao verificar o token.');
                navigate('/esqueci-senha');
            }
        };

        verifyToken();
    }, [token, navigate]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (password !== confirmPassword) {
            return toast.error('As senhas não coincidem.');
        }

        try {
            const response = await fetch(`/api/auth/reset-password/${token}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ password }),
            });

            const data = await response.json();

            if (response.ok) {
                toast.success(data.message);
                navigate('/login');
            } else {
                toast.error(data.message);
            }
        } catch (error) {
            toast.error('Erro ao redefinir a senha.');
        }
    };

    return (
        <div className="auth-container">
            <Toaster />
            <form onSubmit={handleSubmit} className="auth-form">
                <h2>Redefinir Senha</h2>
                <p>Insira sua nova senha.</p>
                <div className="form-group">
                    <label htmlFor="password">Nova Senha</label>
                    <input type="password" id="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </div>
                <div className="form-group">
                    <label htmlFor="confirmPassword">Confirmar Nova Senha</label>
                    <input type="password" id="confirmPassword" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
                </div>
                <button type="submit" className="btn-auth">Redefinir Senha</button>
                <div className="auth-link">
                    <Link to="/login">Voltar para o Login</Link>
                </div>
            </form>
        </div>
    );
};

export default ResetPasswordPage;
