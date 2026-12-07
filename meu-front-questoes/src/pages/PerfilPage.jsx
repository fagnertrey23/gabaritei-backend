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
  const [fotoPosSalva, setFotoPosSalva] = useState({ x: 50, y: 50 });
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  // Modal de foto ampliada
  const [fotoAberta, setFotoAberta] = useState(false);
  // Posição da foto dentro do círculo (arrastar)
  const [fotoPos, setFotoPos] = useState({ x: 50, y: 50 });
  // Controla se está arrastando para não abrir modal
  const [arrastando, setArrastando] = useState(false);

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
          // Foto de perfil persistida no servidor (sincronizada entre dispositivos)
          if (data.user && data.user.foto_url) {
            setFotoUrl(data.user.foto_url);
            localStorage.setItem(fotoStorageKey, data.user.foto_url);
          }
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
  const fotoStorageKey = `gab_foto_url_${emailFinal}`;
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

  useEffect(() => {
    const fotoSalva = localStorage.getItem(fotoStorageKey);
    if (fotoSalva) setFotoUrl(fotoSalva);

    const posSalva = localStorage.getItem(`gab_foto_pos_${emailFinal}`);
    if (posSalva) {
      try {
        setFotoPos(JSON.parse(posSalva));
        setFotoPosSalva(JSON.parse(posSalva));
      } catch {
        setFotoPos({ x: 50, y: 50 });
        setFotoPosSalva({ x: 50, y: 50 });
      }
    } else {
      setFotoPos({ x: 50, y: 50 });
      setFotoPosSalva({ x: 50, y: 50 });
    }
  }, [emailFinal, fotoStorageKey]);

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

  const cancelarEdicao = () => {
    // Restaura o nome do banco
    setNomeExibicao(dadosUsuario ? dadosUsuario.nome || '' : '');
    // Restaura a posicao da foto salva
    setFotoPos({ ...fotoPosSalva });
    setEditando(false);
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
    reader.onload = async (event) => {
      const url = event.target.result;
      localStorage.setItem(fotoStorageKey, url);
      setFotoUrl(url);
      setFotoPos({ x: 50, y: 50 });
      setFotoPosSalva({ x: 50, y: 50 });

      // Persiste a foto no servidor para sincronizar entre dispositivos
      try {
        const resposta = await fetch(API_ENDPOINTS.auth.alterarFoto, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ foto_url: url }),
        });
        if (!resposta.ok) {
          console.warn('Não foi possível salvar a foto no servidor.');
        }
      } catch (err) {
        console.warn('Servidor indisponível para salvar foto.', err);
      }

      toast.success('Foto atualizada com sucesso!');
    };
    reader.readAsDataURL(arquivo);
  };

  const removerFoto = async () => {
    localStorage.removeItem(fotoStorageKey);
    setFotoUrl('');
    setFotoPos({ x: 50, y: 50 });
    setFotoPosSalva({ x: 50, y: 50 });

    // Remove a foto no servidor para sincronizar entre dispositivos
    try {
      const resposta = await fetch(API_ENDPOINTS.auth.alterarFoto, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ foto_url: '' }),
      });
      if (!resposta.ok) {
        console.warn('Não foi possível remover a foto no servidor.');
      }
    } catch (err) {
      console.warn('Servidor indisponível para remover foto.', err);
    }

    toast.success('Foto removida.');
  };

  const salvarPosicaoFoto = () => {
    setFotoPosSalva({ ...fotoPos });
    localStorage.setItem(`gab_foto_pos_${emailFinal}`, JSON.stringify(fotoPos));
    toast.success('Posição da foto salva!');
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

  const abrirFoto = (e) => {
    if (arrastando) {
      setArrastando(false);
      e.stopPropagation();
      return;
    }
    if (fotoUrl) setFotoAberta(true);
  };

  const fecharFoto = () => setFotoAberta(false);

  const handleFotoMouseDown = (e) => {
    if (!editando || !fotoUrl) return;
    e.preventDefault();
    const container = e.currentTarget;
    const startX = e.clientX;
    const startY = e.clientY;
    const startPos = { ...fotoPos };

    const onMove = (ev) => {
      ev.preventDefault();
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let nx = startPos.x + (dx / container.clientWidth) * 100;
      let ny = startPos.y + (dy / container.clientHeight) * 100;
      nx = Math.max(0, Math.min(100, nx));
      ny = Math.max(0, Math.min(100, ny));
      setFotoPos({ x: nx, y: ny });
      setArrastando(true);
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setTimeout(() => setArrastando(false), 150);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleFotoTouchStart = (e) => {
    if (!editando || !fotoUrl) return;
    const touch = e.touches[0];
    const container = e.currentTarget;
    const startX = touch.clientX;
    const startY = touch.clientY;
    const startPos = { ...fotoPos };

    const onMove = (ev) => {
      const touch = ev.touches[0];
      ev.preventDefault();
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      let nx = startPos.x + (dx / container.clientWidth) * 100;
      let ny = startPos.y + (dy / container.clientHeight) * 100;
      nx = Math.max(0, Math.min(100, nx));
      ny = Math.max(0, Math.min(100, ny));
      setFotoPos({ x: nx, y: ny });
      setArrastando(true);
    };

    const onEnd = () => {
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      setTimeout(() => setArrastando(false), 150);
    };

    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);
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
            <Link to="/" className="btn-voltar btn-voltar-discreto">← Voltar</Link>
            <h1>Meu Perfil</h1>
          </div>
        </header>

        <main className="perfil-main">
          <section className="perfil-dados">
            <div className="perfil-layout">
              <div className="perfil-foto-wrapper">
                <div className="perfil-foto-container">
                  {fotoUrl ? (
                    <div
                      className="perfil-foto-inner"
                      onMouseDown={handleFotoMouseDown}
                      onTouchStart={handleFotoTouchStart}
                      onClick={abrirFoto}
                      style={{
                        objectPosition: `${fotoPos.x}% ${fotoPos.y}%`,
                      }}
                    >
                      <img src={fotoUrl} alt="Foto de perfil" className="perfil-foto" />
                    </div>
                  ) : (
                    <div className="perfil-foto-placeholder">
                      {nomeFinal.charAt(0).toUpperCase()}
                    </div>
                  )}
                  {editando && (
                    <>
                      <div className="perfil-foto-acoes">
                        <label className="perfil-foto-label">
                          <input
                            type="file"
                            accept="image/*"
                            onChange={salvarFoto}
                            className="perfil-foto-input"
                          />
                          📷 Alterar foto
                        </label>
                        {fotoUrl && (
                          <button onClick={removerFoto} className="perfil-foto-remover">
                            🗑️ Remover
                          </button>
                        )}
                      </div>
                      <p className="perfil-foto-ajuda">
                        Arraste a foto para ajustar no círculo · JPEG, PNG ou GIF · Máx. 2 MB
                      </p>
                    </>
                  )}
                </div>
              </div>

              <div className="perfil-dados-info">
                {editando ? (
                  <>
                    {/* Foto + ajuste de posição */}
                    {fotoUrl && (
                      <div className="perfil-campo-editavel">
                        <label>Ajuste da foto de perfil</label>
                        <p className="perfil-foto-ajuda">
                          Arraste a foto dentro do círculo para posicionar como desejar
                        </p>
                        <div className="perfil-botoes-foto">
                          <button type="button" onClick={salvarPosicaoFoto} className="perfil-btn-salvar-foto">
                            💾 Salvar foto
                          </button>
                          <button type="button" onClick={cancelarEdicao} className="perfil-btn-cancelar-edicao">
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                    {/* Nome de exibição */}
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
                      <div className="perfil-botoes-nome">
                        <button onClick={salvarNome} className="perfil-btn-salvar">
                          Salvar nome
                        </button>
                      </div>
                    </div>
                  </>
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
            <div className="perfil-sair-container">
              <button onClick={logout} className="perfil-btn-sair">
                Sair da conta
              </button>
            </div>
          </section>

          {editando && !mostrarSenha && (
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
        </main>
      </div>

      {/* Modal foto ampliada */}
      {fotoAberta && fotoUrl && (
        <div className="perfil-modal-overlay" onClick={fecharFoto}>
          <div className="perfil-modal" onClick={(e) => e.stopPropagation()}>
            <button className="perfil-modal-fechar" onClick={fecharFoto}>
              ✕
            </button>
            <img src={fotoUrl} alt="Foto de perfil ampliada" className="perfil-modal-foto" />
            <p className="perfil-modal-legenda">Sua foto de perfil</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default PerfilPage;
