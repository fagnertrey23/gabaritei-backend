import React, { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { API_ENDPOINTS } from '../config/api';
import toast from 'react-hot-toast';
import './PerfilPage.css';

// Extrai o nome do usuário: tudo que está antes do @ do email
const extrairNome = (email) => {
  if (!email) return 'Usuário';
  const parteAntesArroba = email.split('@')[0];
  return parteAntesArroba.charAt(0).toUpperCase() + parteAntesArroba.slice(1);
};

const PerfilPage = () => {
  const { token, user, logout } = useContext(AuthContext);
  const [dadosUsuario, setDadosUsuario] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editando, setEditando] = useState(false);
  const [nomeExibicao, setNomeExibicao] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);

  useEffect(() => {
    const fotoSalva = localStorage.getItem('gab_foto_url');
    if (fotoSalva) setFotoUrl(fotoSalva);
  }, []);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    const carregarPerfil = async () => {
      try {
        const response = await fetch(API_ENDPOINTS.auth.verifyToken, {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
        if (response.ok) {
          const data = await response.json();
          setDadosUsuario(data.user);
          if (data.user && data.user.nome) {
            setNomeExibicao(data.user.nome);
          }
        } else {
          toast.error('Sessão expirada. Faça login novamente.');
          logout();
        }
      } catch (error) {
        toast.error('Erro ao carregar perfil.');
        console.error(error);
      } finally {
        setLoading(false);
      }
    };
    carregarPerfil();
  }, [token, logout]);

  const emailFinal = dadosUsuario ? dadosUsuario.email : (user ? user.email : '-');
  const papelFinal = dadosUsuario
    ? dadosUsuario.role === 'admin'
      ? 'Administrador'
      : 'Usuário'
    : user
      ? user.role === 'admin'
        ? 'Administrador'
        : 'Usuário'
      : '-';

  const nomeFinal =
    dadosUsuario && dadosUsuario.nome
      ? dadosUsuario.nome
      : nomeExibicao || extrairNome(emailFinal);

  const salvarNome = async () => {
    const nome = nomeExibicao.trim();
    if (!nome) {
      toast.error('Digite um nome de exibição.');
      return;
    }
    try {
      const response = await fetch(API_ENDPOINTS.auth.alterarNome, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nome }),
      });
      if (response.ok) {
        const data = await response.json();
        toast.success('Nome atualizado com sucesso!');
        const usuarioAtualizado = { ...dadosUsuario, nome: data.nome || nome };
        setDadosUsuario(usuarioAtualizado);
        setEditando(false);
      } else {
        const data = await response.json().catch(() => ({}));
        toast.error(data.erro || 'Falha ao atualizar nome.');
      }
    } catch (error) {
      toast.error('Erro ao atualizar nome no servidor.');
    }
  };

  const salvarFoto = (e) => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;
    if (!arquivo.type.startsWith('image/')) {
      toast.error('Selecione apenas arquivos de imagem.');
      return;
    }
    if (arquivo.size > 2 * 1024 * 1024) {
      toast.error('A imagem deve ter no máximo 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const url = event.target.result;
      localStorage.setItem('gab_foto_url', url);
      setFotoUrl(url);
      toast.success('Foto atualizada com sucesso!');
    };
    reader.readAsDataURL(arquivo);
  };

  const removerFoto = () => {
    localStorage.removeItem('gab_foto_url');
    setFotoUrl('');
    toast.success('Foto removida.');
  };

  const alterarSenha = async (e) => {
    e.preventDefault();
    if (!senhaAtual || !novaSenha || !confirmarSenha) {
      toast.error('Preencha todos os campos de senha.');
      return;
    }
    if (novaSenha !== confirmarSenha) {
      toast.error('As senhas não coincidem.');
      return;
    }
    if (novaSenha.length < 6) {
      toast.error('A senha deve ter no mínimo 6 caracteres.');
      return;
    }
    try {
      const response = await fetch(API_ENDPOINTS.auth.alterarSenha, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ senhaAtual, novaSenha }),
      });
      if (response.ok) {
        toast.success('Senha alterada com sucesso!');
        setSenhaAtual('');
        setNovaSenha('');
        setConfirmarSenha('');
        setMostrarSenha(false);
      } else {
        const data = await response.json().catch(() => ({}));
        toast.error(data.erro || 'Falha ao alterar senha.');
      }
    } catch (error) {
      toast.error('Endpoint de alteração de senha não disponível no servidor.');
    }
  };

  if (loading) return (
    <div className="perfil-page">
      <div className="perfil-loading">Carregando perfil...</div>
    </div>
  );

  return (
    <div className="perfil-page">
      <div className="perfil-container">
        <header className="perfil-header">
          <div className="perfil-header-content">
            <Link to="/" className="btn-voltar">← Voltar</Link>
            <h1>Meu Perfil</h1>
          </div>
        </header>

        <main className="perfil-main">
          <section className="perfil-dados">
            <div className="perfil-layout">
              <div className="perfil-foto-wrapper">
                <div className="perfil-foto-container">
                  {fotoUrl ? (
                    <img src={fotoUrl} alt="Foto de perfil" className="perfil-foto" />
                  ) : (
                    <div className="perfil-foto-placeholder">
                      {nomeFinal.charAt(0).toUpperCase()}
                    </div>
                  )}
                  {editando && (
                    <>
                      <label className="perfil-foto-label">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={salvarFoto}
                          className="perfil-foto-input"
                        />
                        <span className="perfil-foto-badge">Alterar foto</span>
                      </label>
                      <button onClick={removerFoto} className="perfil-foto-remover">
                        Remover foto
                      </button>
                    </>
                  )}
                </div>
                {editando && (
                  <p className="perfil-foto-ajuda">
                    JPEG, PNG ou GIF. Máx. 2 MB.
                  </p>
                )}
              </div>

              <div className="perfil-dados-info">
                {editando ? (
                  <div className="perfil-campo-editavel">
                    <label>Nome de exibição</label>
                    <input
                      type="text"
                      value={nomeExibicao}
                      onChange={(e) => setNomeExibicao(e.target.value)}
                      className="perfil-input"
                      maxLength="50"
                      placeholder={extrairNome(emailFinal)}
                      autoFocus
                    />
                    <button onClick={salvarNome} className="perfil-btn-salvar">
                      Salvar nome
                    </button>
                  </div>
                ) : (
                  <div className="perfil-dados-estatico">
                    <h2 className="perfil-nome">{nomeFinal}</h2>
                    <span className="perfil-email">{emailFinal}</span>
                  </div>
                )}

                <div className="perfil-papel-badge">{papelFinal}</div>

                {!editando && (
                  <button
                    onClick={() => setEditando(true)}
                    className="perfil-btn-editar-principal"
                  >
                    ✏️ Editar perfil
                  </button>
                )}
              </div>
            </div>
          </section>

          <section className="perfil-estatisticas">
            <h3 className="perfil-secao-titulo">Meu desempenho</h3>
            <div className="perfil-stats-grid">
              <div className="perfil-stat-card">
                <span className="perfil-stat-valor">0</span>
                <span className="perfil-stat-label">Questões respondidas</span>
              </div>
              <div className="perfil-stat-card">
                <span className="perfil-stat-valor">0%</span>
                <span className="perfil-stat-label">Aproveitamento</span>
              </div>
              <div className="perfil-stat-card">
                <span className="perfil-stat-valor">0</span>
                <span className="perfil-stat-label">Cadernos criados</span>
              </div>
              <div className="perfil-stat-card">
                <span className="perfil-stat-valor">0</span>
                <span className="perfil-stat-label">Simulados feitos</span>
              </div>
            </div>
          </section>

          {!mostrarSenha && (
            <button
              onClick={() => setMostrarSenha(true)}
              className="perfil-btn-alterar-senha-toggle"
            >
              🔑 Alterar senha
            </button>
          )}

          {mostrarSenha && (
            <section className="perfil-senha">
              <h3 className="perfil-secao-titulo">Alterar senha</h3>
              <form onSubmit={alterarSenha} className="perfil-form-senha">
                <div className="perfil-campo">
                  <label>Senha atual</label>
                  <input
                    type="password"
                    value={senhaAtual}
                    onChange={(e) => setSenhaAtual(e.target.value)}
                    className="perfil-input"
                    placeholder="••••••••"
                  />
                </div>
                <div className="perfil-campo">
                  <label>Nova senha</label>
                  <input
                    type="password"
                    value={novaSenha}
                    onChange={(e) => setNovaSenha(e.target.value)}
                    className="perfil-input"
                    placeholder="••••••••"
                  />
                </div>
                <div className="perfil-campo">
                  <label>Confirmar nova senha</label>
                  <input
                    type="password"
                    value={confirmarSenha}
                    onChange={(e) => setConfirmarSenha(e.target.value)}
                    className="perfil-input"
                    placeholder="••••••••"
                  />
                </div>
                <button type="submit" className="perfil-btn-alterar-senha">
                  Salvar nova senha
                </button>
                <button
                  type="button"
                  onClick={() => setMostrarSenha(false)}
                  className="perfil-btn-cancelar-senha"
                >
                  Cancelar
                </button>
              </form>
            </section>
          )}

          <section className="perfil-acoes">
            <button onClick={logout} className="perfil-btn-sair">
              Sair da conta
            </button>
          </section>
        </main>
      </div>
    </div>
  );
};

export default PerfilPage;
