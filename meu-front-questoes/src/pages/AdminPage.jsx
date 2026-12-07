import React, { useState, useEffect, useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import toast, { Toaster } from 'react-hot-toast';
import { API_URL, API_ENDPOINTS } from '../config/api';
import './AdminPage.css';

// Componente para a aba de Gerenciamento de Usuários
const UserManagement = ({ token, usuarioLogado }) => {
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editando, setEditando] = useState(null); // id do usuario em modo edicao
    const [camposEdit, setCamposEdit] = useState({}); // { id: { nome, email, senha, foto_url, role } }
    const [estatisticas, setEstatisticas] = useState({}); // id -> estatisticas
    const [estatisticasLoading, setEstatisticasLoading] = useState({});

    const fetchUsers = async () => {
        setLoading(true);
        try {
            const response = await fetch(API_ENDPOINTS.usuarios.detalhes, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) throw new Error('Falha ao buscar usuários.');
            const data = await response.json();
            setUsers(data);
            // inicializa campos de edicao
            const novos = {};
            data.forEach(u => {
                novos[u.id] = { nome: u.nome || '', email: u.email || '', senha: '', foto_url: u.foto_url || '', role: u.role || 'user' };
            });
            setCamposEdit(novos);
        } catch (error) {
            toast.error(`Erro: ${error.message}`);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (token) fetchUsers();
    }, [token]);

    const toggleEdicao = (userId) => {
        setEditando(editando === userId ? null : userId);
    };

    const handleChangeCampo = (userId, campo, valor) => {
        setCamposEdit(prev => ({
            ...prev,
            [userId]: { ...prev[userId], [campo]: valor }
        }));
    };

    const handleDeleteUser = async (userId) => {
        const user = users.find(u => u.id === userId);
        if (usuarioLogado && userId === usuarioLogado.id) {
            toast.error('Você não pode excluir o próprio usuário.');
            return;
        }
        if (user && user.email === 'admin@admin.com') {
            toast.error('O administrador principal não pode ser excluído.');
            return;
        }
        if (!window.confirm('Tem certeza que deseja deletar este usuário?')) return;
        try {
            const response = await fetch(`${API_ENDPOINTS.usuarios.delete(userId)}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.erro || 'Falha ao deletar usuário');
            }
            toast.success('Usuário deletado com sucesso!');
            fetchUsers();
        } catch (error) {
            toast.error(`Erro: ${error.message}`);
        }
    };

    const handleChangeUserRole = async (userId, currentRole) => {
        const newRole = currentRole === 'admin' ? 'user' : 'admin';
        if (!window.confirm(`Tem certeza que deseja alterar o papel deste usuário para '${newRole}'?`)) return;
        try {
            const response = await fetch(`${API_ENDPOINTS.usuarios.promote(userId)}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ role: newRole })
            });
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.erro || 'Falha ao alterar papel');
            }
            toast.success('Papel do usuário alterado com sucesso!');
            fetchUsers();
        } catch (error) {
            toast.error(`Erro: ${error.message}`);
        }
    };

    const salvarEdicaoUsuario = async (userId) => {
        const dados = camposEdit[userId];
        const corpo = {};
        if (dados.nome !== undefined) corpo.nome = dados.nome;
        if (dados.email !== undefined) corpo.email = dados.email;
        if (dados.foto_url !== undefined) corpo.foto_url = dados.foto_url;
        if (dados.role !== undefined) corpo.role = dados.role;
        if (dados.senha && dados.senha.trim()) corpo.senha = dados.senha;

        try {
            const response = await fetch(`${API_ENDPOINTS.usuarios.update(userId)}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(corpo)
            });
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.erro || 'Falha ao atualizar usuário');
            }
            toast.success('Usuário atualizado com sucesso!');
            setEditando(null);
            fetchUsers();
        } catch (error) {
            toast.error(`Erro: ${error.message}`);
        }
    };

    const carregarEstatisticas = async (userId) => {
        if (estatisticas[userId]) return;
        setEstatisticasLoading(prev => ({ ...prev, [userId]: true }));
        try {
            const response = await fetch(API_ENDPOINTS.usuarios.estatisticas(userId), {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) throw new Error('Falha ao buscar estatísticas.');
            const data = await response.json();
            setEstatisticas(prev => ({ ...prev, [userId]: data }));
        } catch (error) {
            console.error(error);
        } finally {
            setEstatisticasLoading(prev => ({ ...prev, [userId]: false }));
        }
    };

    const statusOnline = (ultimoAcesso) => {
        if (!ultimoAcesso) return false;
        return (Date.now() - new Date(ultimoAcesso).getTime()) < 5 * 60 * 1000;
    };

    if (loading) return <p>Carregando usuários...</p>;

    return (
        <section className="user-management">
            <div className="user-management-header">
                <h2>Gerenciamento de Usuários</h2>
                <p className="user-management-subtitle">
                    Aqui você vê todos os detalhes de cada usuário cadastrado, pode editar tudo (nome, email, senha, foto de perfil, papel), excluir e verificar se está online ou offline.
                </p>
            </div>

            <table>
                <thead>
                    <tr>
                        <th>Foto</th>
                        <th>ID</th>
                        <th>Nome</th>
                        <th>Email</th>
                        <th>Papel</th>
                        <th>Status</th>
                        <th>Último acesso</th>
                        <th>Estatísticas</th>
                        <th>Ações</th>
                    </tr>
                </thead>
                <tbody>
                    {users.map(user => {
                        const isEditing = editando === userId;
                        const c = camposEdit[user.id] || { nome: user.nome || '', email: user.email || '', senha: '', foto_url: user.foto_url || '', role: user.role || 'user' };
                        const est = estatisticas[user.id];
                        const estLoading = estatisticasLoading[user.id];
                        const online = statusOnline(user.ultimo_acesso);
                        return (
                            <tr key={user.id} className={isEditing ? 'editing-row' : ''}>
                                <td className="cell-foto">
                                    {c.foto_url ? (
                                        <img src={c.foto_url} alt="Foto" className="admin-foto-mini" />
                                    ) : (
                                        <span className="admin-foto-placeholder">{c.nome ? c.nome.charAt(0).toUpperCase() : '?'}</span>
                                    )}
                                </td>
                                <td>{user.id}</td>
                                <td>
                                    {isEditing ? (
                                        <input
                                            type="text"
                                            value={c.nome}
                                            onChange={(e) => handleChangeCampo(user.id, 'nome', e.target.value)}
                                            className="admin-input"
                                            maxLength="100"
                                        />
                                    ) : (
                                        c.nome || '-'
                                    )}
                                </td>
                                <td>
                                    {isEditing ? (
                                        <input
                                            type="email"
                                            value={c.email}
                                            onChange={(e) => handleChangeCampo(user.id, 'email', e.target.value)}
                                            className="admin-input"
                                        />
                                    ) : (
                                        user.email
                                    )}
                                </td>
                                <td>
                                    {isEditing ? (
                                        <select
                                            value={c.role}
                                            onChange={(e) => handleChangeCampo(user.id, 'role', e.target.value)}
                                            className="admin-select"
                                        >
                                            <option value="user">Usuário</option>
                                            <option value="admin">Administrador</option>
                                        </select>
                                    ) : (
                                        <span className={`papel-badge ${c.role}`}>{c.role === 'admin' ? 'Administrador' : 'Usuário'}</span>
                                    )}
                                </td>
                                <td>
                                    <span className={`status-badge ${online ? 'online' : 'offline'}`}>
                                        {online ? '🟢 Online' : '🔴 Offline'}
                                    </span>
                                </td>
                                <td>
                                    {user.ultimo_acesso ? new Date(user.ultimo_acesso).toLocaleString('pt-BR') : 'Nunca acessou'}
                                </td>
                                <td className="cell-estatisticas">
                                    {estLoading ? (
                                        <span>Carregando...</span>
                                    ) : est ? (
                                        <>
                                            <div className="est-linha"><strong>Questões:</strong> {est.questoes_respondidas}</div>
                                            <div className="est-linha"><strong>Aproveitamento:</strong> {est.aproveitamento}%</div>
                                            <div className="est-linha"><strong>Cadernos:</strong> {est.cadernos}</div>
                                            <div className="est-linha"><strong>Simulados:</strong> {est.simulados}</div>
                                        </>
                                    ) : (
                                        <button
                                            onClick={() => carregarEstatisticas(user.id)}
                                            className="btn-ver-estatisticas"
                                        >
                                            Ver estatísticas
                                        </button>
                                    )}
                                </td>
                                <td className="actions">
                                    {isEditing ? (
                                        <>
                                            <div className="admin-senha-campo">
                                                <label>Nova senha</label>
                                                <input
                                                    type="password"
                                                    value={c.senha}
                                                    onChange={(e) => handleChangeCampo(user.id, 'senha', e.target.value)}
                                                    className="admin-input"
                                                    placeholder="Deixe em branco para não alterar"
                                                />
                                            </div>
                                            <button onClick={() => salvarEdicaoUsuario(user.id)} className="save-button">Salvar</button>
                                            <button onClick={() => setEditando(null)} className="cancel-button">Cancelar</button>
                                        </>
                                    ) : (
                                        <>
                                            <button onClick={() => { toggleEdicao(user.id); carregarEstatisticas(user.id); }} className="edit-button">Editar tudo</button>
                                            <button
                                                onClick={() => handleChangeUserRole(user.id, c.role)}
                                                className={c.role === 'admin' ? 'role-button-demote' : 'role-button-promote'}
                                            >
                                                {c.role === 'admin' ? 'Tornar Usuário' : 'Tornar Admin'}
                                            </button>
                                            <button onClick={() => handleDeleteUser(user.id)} className="delete-button">Deletar</button>
                                        </>
                                    )}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </section>
    );
};

// Componente para a aba de Gerenciamento de Questões
const QuestionManagement = ({ token }) => {
    const [activeTab, setActiveTab] = useState('json-text');
    const [materias, setMaterias] = useState({ disciplinas: [], assuntos: [], bancas: [] });
    const [deleteDisciplina, setDeleteDisciplina] = useState('');
    const [deleteAssunto, setDeleteAssunto] = useState('');
    const [deleteBanca, setDeleteBanca] = useState('');
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [dupLoading, setDupLoading] = useState(false);
    const [materiasLoading, setMateriasLoading] = useState(false);
    const [materiasErro, setMateriasErro] = useState('');

    const carregarMaterias = async () => {
        setMateriasLoading(true);
        setMateriasErro('');
        try {
            const response = await fetch(API_URL + '/api/admin/questoes/materias', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (response.ok) {
                const data = await response.json();
                setMaterias(data);
            } else {
                const errData = await response.json().catch(() => ({}));
                const msg = errData.erro || `Erro ${response.status}`;
                setMateriasErro(msg);
                toast.error(`Erro ao carregar disciplinas: ${msg}`);
            }
        } catch (err) {
            console.error('Erro ao carregar matérias:', err);
            setMateriasErro('Falha de conexão com o servidor');
            toast.error('Erro de conexão ao carregar disciplinas');
        } finally {
            setMateriasLoading(false);
        }
    };

    useEffect(() => {
        if (token) carregarMaterias();
    }, [token]);

    const handleDeletePorMateria = async () => {
        if (!deleteDisciplina && !deleteAssunto) {
            toast.error('Selecione ao menos uma disciplina ou assunto.');
            return;
        }
        const confirmMsg = deleteDisciplina && deleteAssunto 
            ? `Excluir TODAS as questões de "${deleteDisciplina} > ${deleteAssunto}"?`
            : deleteDisciplina 
                ? `Excluir TODAS as questões da disciplina "${deleteDisciplina}"?`
                : `Excluir TODAS as questões do assunto "${deleteAssunto}"?`;
        
        if (!window.confirm(confirmMsg + ' Esta ação não pode ser desfeita!')) return;

        setDeleteLoading(true);
        try {
            const response = await fetch(API_URL + '/api/admin/questoes/por-materia', {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ disciplina: deleteDisciplina, assunto: deleteAssunto })
            });
            const result = await response.json();
            if (response.ok) {
                toast.success(result.mensagem);
                carregarMaterias();
                setDeleteDisciplina('');
                setDeleteAssunto('');
            } else {
                throw new Error(result.erro);
            }
        } catch (err) {
            toast.error(`Erro: ${err.message}`);
        } finally {
            setDeleteLoading(false);
        }
    };

    const handleDeletePorBanca = async () => {
        if (!deleteBanca) {
            toast.error('Selecione uma banca.');
            return;
        }
    
        const inDisciplina = deleteDisciplina ? ` da disciplina "${deleteDisciplina}"` : '';
        const confirmMsg = `Excluir TODAS as questões da banca "${deleteBanca}"${inDisciplina}?`;
        
        if (!window.confirm(confirmMsg + ' Esta ação não pode ser desfeita!')) return;
    
        setDeleteLoading(true);
        try {
            const response = await fetch(API_URL + '/api/admin/questoes/por-banca', {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ 
                    banca: deleteBanca,
                    disciplina: deleteDisciplina 
                })
            });
            const result = await response.json();
            if (response.ok) {
                toast.success(result.mensagem);
                carregarMaterias();
                setDeleteBanca('');
            } else {
                throw new Error(result.erro);
            }
        } catch (err) {
            toast.error(`Erro: ${err.message}`);
        } finally {
            setDeleteLoading(false);
        }
    };

    const handleRemoverDuplicadas = async () => {
        if (!window.confirm('Isso irá remover todas as questões duplicadas, mantendo apenas uma cópia de cada. Continuar?')) return;
        setDupLoading(true);
        try {
            const response = await fetch(API_URL + '/api/admin/questoes/duplicadas', {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const result = await response.json();
            if (response.ok) {
                if (result.removidas === 0) {
                    toast.success('✅ Nenhuma questão duplicada encontrada. O banco está limpo!', { duration: 4000 });
                } else {
                    toast.success(result.mensagem);
                    carregarMaterias();
                }
            } else {
                throw new Error(result.erro);
            }
        } catch (err) {
            toast.error(`Erro: ${err.message}`);
        } finally {
            setDupLoading(false);
        }
    };

    const defaultJsonExample = [
        {
          "disciplina": "Matemática",
          "assunto": "Geometria",
          "banca": "FGV",
          "ano": 2024,
          "enunciado": "Observe a figura abaixo...",
          "alternativas": { "A": "...", "B": "...", "C": "...", "D": "...", "E": "..." },
          "correta": "B",
          "gabarito_comentado": "Explicação...",
          "imagens": ["https://site.com/imagem1.png", "https://site.com/imagem2.jpg"]
        },
        {
          "disciplina": "Português",
          "assunto": "Gramática",
          "banca": "FGV",
          "ano": 2024,
          "enunciado": "Julgue o item a seguir, referente à correção gramatical e à coerência das ideias do texto.",
          "alternativas": {
            "C": "Certo",
            "E": "Errado"
          },
          "correta": "C",
          "gabarito_comentado": "A questão aborda a correção gramatical de um trecho. A alternativa 'Certo' indica que o item está correto de acordo com a norma culta."
        }
      ];

    const [questionText, setQuestionText] = useState(JSON.stringify(defaultJsonExample, null, 2));
    const [linkUrl, setLinkUrl] = useState('');
    const [isUploading, setIsUploading] = useState(false);

    const handleBulkUpload = async (questionsArray) => {
        if (!Array.isArray(questionsArray) || questionsArray.length === 0) {
            toast.error('O conteúdo fornecido deve ser um array de questões em formato JSON.');
            return;
        }

        setIsUploading(true);
        try {
            const response = await fetch(API_URL + '/api/admin/questoes/bulk', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(questionsArray)
            });

            const result = await response.json();
            if (response.status === 201) {
                toast.success(result.mensagem);
                return true;
            } else if (response.status === 207) {
                toast.success(result.mensagem);
                result.erros.forEach(err => toast.error(`Erro na questão: ${err}`, { duration: 5000 }));
                return true;
            } else {
                throw new Error(result.erro || 'Falha no upload das questões');
            }
        } catch (error) {
            toast.error(`Erro no upload: ${error.message}`);
            return false;
        } finally {
            setIsUploading(false);
        }
    };

    const handleTextSubmit = async () => {
        if (!questionText.trim()) {
            toast.error('O campo de texto não pode estar vazio.');
            return;
        }
        try {
            const questionsJson = JSON.parse(questionText);
            const success = await handleBulkUpload(questionsJson);
            if (success) {
                setQuestionText('');
                toast.success('As questões foram adicionadas com sucesso, o campo foi limpo.');
            }
        } catch (error) {
            toast.error('Erro de sintaxe: O texto fornecido não é um JSON válido.');
        }
    };

    const [linkProgress, setLinkProgress] = useState('');
    const [geminiApiKey, setGeminiApiKey] = useState('');
    const [flowApiKey, setFlowApiKey] = useState('');
    const [iaProvider, setIaProvider] = useState('deepseek');
    const [extractionPreview, setExtractionPreview] = useState(null);
    
    const handleLinkSubmit = async () => {
        if (!linkUrl.trim() || !/^https?:\/\/.+/.test(linkUrl)) {
            toast.error('Por favor, insira um link válido.');
            return;
        }
    
        setIsUploading(true);
        setLinkProgress('Iniciando extração com IA...');
        setExtractionPreview(null);
        
        const iaNome = iaProvider === 'deepseek' ? 'DeepSeek' : iaProvider === 'gemini' ? 'Gemini' : 'Flow';
        toast.loading(`🤖 Robô está acessando a página (${iaNome})...`, { id: 'link-toast' });
        
        try {
            setLinkProgress(`📄 Acessando página e enviando para ${iaNome}...`);
            const response = await fetch(API_URL + '/api/scrape-url', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ 
                    url: linkUrl,
                    geminiApiKey: geminiApiKey,
                    flowApiKey: flowApiKey,
                    iaProvider: iaProvider
                })
            });

            const result = await response.json();
            setLinkProgress('');

            if (!response.ok) {
                const errorMsg = result.erro || 'Falha ao extrair questões do link.';
                const details = result.detalhes ? ` Detalhes: ${result.detalhes}` : '';
                const suggestion = result.sugestao ? ` ${result.sugestao}` : '';
                throw new Error(errorMsg + details + suggestion);
            }

            if (result.preview && result.preview.length > 0) {
                setExtractionPreview(result.preview);
            }

            toast.success(`✅ ${result.mensagem || 'Questões extraídas com sucesso!'}`, { id: 'link-toast' });
            setLinkUrl('');
    
        } catch (error) {
            toast.error(`❌ ${error.message}`, { id: 'link-toast' });
        } finally {
            setIsUploading(false);
            setLinkProgress('');
        }
    };

    const renderTabContent = () => {
        switch (activeTab) {
            case 'json-text':
                return (
                    <div>
                        <h4>Adicionar por Texto JSON</h4>
                        <p>Cole o array de questões em formato JSON no campo abaixo. O exemplo já está pronto para ser enviado.</p>
                        <div style={{ background: 'var(--muted)', padding: '12px', borderRadius: '8px', marginBottom: '1rem', fontSize: '0.85rem', border: '1px solid var(--border)' }}>
                            <strong>📸 Incluindo imagens nas questões:</strong> Adicione o campo <code>"imagens"</code> com um array de URLs. Exemplo:
                            <pre style={{ background: 'var(--card)', padding: '8px', borderRadius: '4px', marginTop: '8px', fontSize: '0.8rem' }}>"imagens": ["https://site.com/imagem1.png", "https://site.com/imagem2.jpg"]</pre>
                            Se não houver imagens, pode omitir o campo ou usar <code>"imagens": []</code>.
                        </div>
                        <textarea
                            value={questionText}
                            onChange={(e) => setQuestionText(e.target.value)}
                            disabled={isUploading}
                        />
                        <button onClick={handleTextSubmit} className="submit-button" disabled={isUploading || !questionText}>
                            {isUploading ? 'Enviando...' : 'Enviar Texto'}
                        </button>
                    </div>
                );
            case 'link':
                return (
                    <div>
                        <h4>🤖 Adicionar por Link (com IA - DeepSeek ou Gemini)</h4>
                        <p>Insira o link de uma página de questões. O robô usará IA para extrair automaticamente!</p>
                        
                        <div className="ia-provider-selector">
                            <label>Escolha a IA:</label>
                            <div className="ia-options">
                                <button
                                    className={`ia-option ${iaProvider === 'deepseek' ? 'active' : ''}`}
                                    onClick={() => setIaProvider('deepseek')}
                                    disabled={isUploading}
                                >
                                    🧠 DeepSeek (Recomendado)
                                </button>
                                <button
                                    className={`ia-option ${iaProvider === 'gemini' ? 'active' : ''}`}
                                    onClick={() => setIaProvider('gemini')}
                                    disabled={isUploading}
                                >
                                    🤖 Gemini
                                </button>
                            </div>
                        </div>

                        {iaProvider === 'gemini' && (
                            <div className="gemini-key-field">
                                <label>Chave da API Gemini:</label>
                                <input
                                    type="text"
                                    value={geminiApiKey}
                                    onChange={(e) => setGeminiApiKey(e.target.value)}
                                    placeholder="Cole sua chave Gemini aqui"
                                    disabled={isUploading}
                                    className="gemini-input"
                                />
                                <small>Obtenha sua chave em: <a href="https://aistudio.google.com/app/apikey" target="_blank">aistudio.google.com</a></small>
                            </div>
                        )}

                        {iaProvider === 'deepseek' && (
                            <div className="deepseek-info">
                                <div className="deepseek-badge">✅ DeepSeek configurado e pronto!</div>
                                <small>Usando chave DeepSeek pré-configurada no servidor. Sem limites de cota!</small>
                            </div>
                        )}

                        <div className="link-field">
                            <label>Link da página de questões:</label>
                            <input
                                type="text"
                                value={linkUrl}
                                onChange={(e) => setLinkUrl(e.target.value)}
                                placeholder="https://qconcursos.com/questoes/..."
                                disabled={isUploading}
                                className="url-input"
                            />
                        </div>

                        <button onClick={handleLinkSubmit} className="submit-button" disabled={isUploading || !linkUrl}>
                            {isUploading ? '🤖 Extraindo...' : '🚀 Extrair Questões'}
                        </button>

                        {linkProgress && (
                            <div className="progress-message">
                                {linkProgress}
                            </div>
                        )}

                        {extractionPreview && extractionPreview.length > 0 && (
                            <div className="preview-section">
                                <h5>📋 Preview das questões extraídas:</h5>
                                {extractionPreview.map((q, index) => (
                                    <div key={index} className="preview-item">
                                        <span className="preview-disciplina">{q.disciplina}</span>
                                        <span className="preview-banca">{q.banca}</span>
                                        <p className="preview-enunciado">{q.enunciado}</p>
                                        <span className="preview-alternativas">{q.alternativas}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                );
            case 'gerenciar':
                return (
                    <div>
                        <h4>🗂️ Gerenciar Questões</h4>

                        {/* Excluir por matéria */}
                        <div className="gerenciar-section">
                            <h5>Excluir questões por matéria/assunto</h5>
                            <p>Selecione a disciplina e/ou assunto para excluir TODAS as questões correspondentes.</p>

                            <div className="gerenciar-filtros">
                                <div className="campo-filtro">
                                    <label>Disciplina:</label>
                                    {materiasLoading ? (
                                        <p style={{ color: 'var(--muted-foreground)', fontStyle: 'italic' }}>Carregando disciplinas...</p>
                                    ) : materiasErro ? (
                                        <p style={{ color: 'red', fontWeight: 'bold' }}>Erro: {materiasErro}</p>
                                    ) : materias.disciplinas.length === 0 ? (
                                        <p style={{ color: 'orange' }}>Nenhuma disciplina encontrada no banco.</p>
                                    ) : (
                                        <select value={deleteDisciplina} onChange={(e) => { setDeleteDisciplina(e.target.value); setDeleteAssunto(''); }}>
                                            <option value="">Todas (selecione uma)</option>
                                            {materias.disciplinas.map(d => (
                                                <option key={d.disciplina} value={d.disciplina}>{d.disciplina} ({d.total} questões)</option>
                                            ))}
                                        </select>
                                    )}
                                </div>
                                <div className="campo-filtro">
                                    <label>Assunto:</label>
                                    <select value={deleteAssunto} onChange={(e) => setDeleteAssunto(e.target.value)} disabled={!deleteDisciplina || materiasLoading}>
                                        <option value="">Todos os assuntos</option>
                                        {deleteDisciplina && materias.assuntos.filter(a => a.disciplina === deleteDisciplina).map(a => (
                                            <option key={a.assunto} value={a.assunto}>{a.assunto} ({a.total} questões)</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <button 
                                onClick={handleDeletePorMateria} 
                                className="delete-button" 
                                disabled={deleteLoading || (!deleteDisciplina && !deleteAssunto)}
                                style={{ marginTop: '12px' }}
                            >
                                {deleteLoading ? 'Excluindo...' : '🗂️ Excluir Questões'}
                            </button>
                        </div>

                        <hr style={{ margin: '2rem 0', borderColor: 'var(--border)' }} />

                        {/* Excluir por banca */}
                        <div className="gerenciar-section">
                            <h5>Excluir questões por banca</h5>
                            <p>Selecione a banca. Se uma disciplina estiver selecionada acima, a exclusão será restrita a essa disciplina.</p>

                            <div className="gerenciar-filtros">
                                <div className="campo-filtro">
                                    <label>Banca:</label>
                                    {materiasLoading ? (
                                        <p style={{ color: 'var(--muted-foreground)', fontStyle: 'italic' }}>Carregando bancas...</p>
                                    ) : (
                                        <select value={deleteBanca} onChange={(e) => setDeleteBanca(e.target.value)}>
                                            <option value="">Todas (selecione uma)</option>
                                            {materias.bancas?.map(b => (
                                                <option key={b.banca} value={b.banca}>{b.banca} ({b.total} questões)</option>
                                            ))}
                                        </select>
                                    )}
                                </div>
                            </div>

                            <button 
                                onClick={handleDeletePorBanca} 
                                className="delete-button" 
                                disabled={deleteLoading || !deleteBanca}
                                style={{ marginTop: '12px' }}
                            >
                                {deleteLoading ? 'Excluindo...' : '🗂️ Excluir por Banca'}
                            </button>
                        </div>

                        <hr style={{ margin: '2rem 0', borderColor: 'var(--border)' }} />

                        {/* Remover duplicadas */}
                        <div className="gerenciar-section">
                            <h5>Remover questões duplicadas</h5>
                            <p>Remove questões com mesmo enunciado, disciplina e assunto, mantendo apenas uma cópia de cada.</p>

                            <button 
                                onClick={handleRemoverDuplicadas} 
                                className="delete-button" 
                                disabled={dupLoading}
                            >
                                {dupLoading ? 'Removendo...' : '🗑️ Remover Duplicadas'}
                            </button>
                        </div>
                    </div>
                );
            case 'import-json':
                return <JsonImport token={token} />;
            case 'texto-ia':
                return <TextoIA token={token} />;
            default:
                return null;
        }
    };

    return (
        <section className="question-management">
            <h2>Alimentar o Sistema com Questões</h2>
            <div className="tabs">
                <button
                    className={`tab-button ${activeTab === 'json-text' ? 'active' : ''}`}
                    onClick={() => setActiveTab('json-text')}
                >
                    Via Texto
                </button>
                <button
                    className={`tab-button ${activeTab === 'link' ? 'active' : ''}`}
                    onClick={() => setActiveTab('link')}
                >
                    Via Link
                </button>
                <button
                    className={`tab-button ${activeTab === 'gerenciar' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('gerenciar'); carregarMaterias(); }}
                >
                    Gerenciar
                </button>
                <button
                    className={`tab-button ${activeTab === 'import-json' ? 'active' : ''}`}
                    onClick={() => setActiveTab('import-json')}
                >
                    Importar JSON
                </button>
                <button
                    className={`tab-button ${activeTab === 'texto-ia' ? 'active' : ''}`}
                    onClick={() => setActiveTab('texto-ia')}
                >
                    Converter Texto (IA)
                </button>
            </div>
            <div className="tab-content">
                {renderTabContent()}
            </div>
        </section>
    );
}

// Componente para a aba de Conversão de Texto via IA
const TextoIA = ({ token }) => {
    const [texto, setTexto] = useState('');
    const [apiKey, setApiKey] = useState('');
    const [convertendo, setConvertendo] = useState(false);
    const [resultado, setResultado] = useState(null);
    const [previewQuestoes, setPreviewQuestoes] = useState(null);

    const handleConverter = async () => {
        if (!texto.trim()) {
            toast.error('Cole o texto das questões primeiro.');
            return;
        }
        setConvertendo(true);
        setResultado(null);
        setPreviewQuestoes(null);
        try {
            const response = await fetch(API_URL + '/api/admin/questoes/converter-texto', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ texto, apiKey: apiKey.trim() || undefined })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.erro || 'Falha ao converter');
            setResultado(data);
            if (data.inseridas > 0) {
                toast.success(data.mensagem || 'Conversão concluída!');
            } else {
                toast.warning(data.mensagem || 'Nenhuma questão nova inserida.');
            }
        } catch (err) {
            toast.error('Erro: ' + err.message + (err.detalhes ? ' | ' + err.detalhes : ''));
        } finally {
            setConvertendo(false);
        }
    };

    const handlePreview = async () => {
        if (!texto.trim()) {
            toast.error('Cole o texto das questões primeiro.');
            return;
        }
        const linhas = texto.split('\n');
        // Detecta padrões comuns de numeração de questões: "1)", "QUESTÃO 1", "Questão 1 -", "1.", etc.
        const padroesQuestao = [
            /^\s*\d+[\)\.]\s/,
            /^\s*questão\s*\d+/i,
            /^\s*q\s*\d+[\)\.]/i,
            /^\s*alternativa\s*[a-d]\)/i,
            /^\s*[a-d][\)\.]\s/,
            /correta/i,
            /gabarito/i,
            /banca/i,
            /disciplina/i
        ];
        let questoesDetectadas = 0;
        let ultimaLinhaQuestao = -1;
        linhas.forEach((linha, i) => {
            const pareceQuestao = padroesQuestao.some(p => p.test(linha));
            if (pareceQuestao && i > ultimaLinhaQuestao) {
                questoesDetectadas++;
                ultimaLinhaQuestao = i;
            }
        });
        // Se não encontrou padrão claro, conta por blocos separados por linha vazia
        const estimado = questoesDetectadas > 0 ? questoesDetectadas : texto.split(/\n\s*\n/).filter(t => t.trim().length > 20).length;
        setPreviewQuestoes({ estimado: Math.max(1, estimado) });
        toast.info(`Identificadas aproximadamente ${Math.max(1, estimado)} questão(ões) no texto.`);
    };

    return (
        <section className="texto-ia">
            <h2>Converter Texto em Questões (via IA)</h2>
            <p>Cole o texto extraído da página de "Imprimir" do site de questões. A IA identifica automaticamente disciplina, assunto, banca e ano, e transforma tudo em formato JSON salvando no banco.</p>

            <div style={{ marginBottom: '1rem', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label style={{ fontWeight: 600, fontSize: '0.9rem', whiteSpace: 'nowrap' }}>Chave IA (opcional):</label>
                    <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="sk-..."
                        title="Chave da IA (Flow ou Gemini). Se vazio, usa a chave configurada no servidor."
                        style={{ padding: '6px 10px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--input)', width: '220px', fontSize: '0.85rem' }}
                    />
                    <small style={{ color: 'var(--muted-foreground)' }}>Deixe vazio para usar a chave do servidor</small>
                </div>
            </div>

            <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 600 }}>Texto das Questões</label>
                <textarea
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    rows="14"
                    placeholder="Cole aqui o texto completo da página de imprimir das questões..."
                    style={{ width: '100%', padding: '10px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--input)', fontFamily: 'inherit', fontSize: '0.9rem', resize: 'vertical', boxSizing: 'border-box' }}
                />
            </div>

            <div style={{ marginBottom: '1rem', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                    onClick={handlePreview}
                    disabled={!texto.trim()}
                    style={{ padding: '10px 20px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--background)', color: 'var(--foreground)', cursor: 'pointer' }}
                >
                    🔍 Pré-visualizar
                </button>
                <button
                    onClick={handleConverter}
                    disabled={convertendo || !texto.trim()}
                    className="submit-button"
                    style={{ marginTop: '0' }}
                >
                    {convertendo ? 'Convertendo com IA...' : 'Converter e Importar Questões'}
                </button>
            </div>

            {previewQuestoes && (
                <div style={{ marginBottom: '1rem', padding: '1rem', background: 'var(--muted)', borderRadius: 'var(--radius-md)', borderLeft: '3px solid var(--primary)' }}>
                    <strong>Pré-visualização:</strong> aproximadamente {previewQuestoes.estimado} questão(ões) detectadas no texto.
                </div>
            )}

            {resultado && (
                <div style={{ marginTop: '1.5rem', padding: '1rem', background: 'var(--info-bg)', color: 'var(--info)', borderRadius: 'var(--radius-md)', fontWeight: 500 }}>
                    {resultado.mensagem}
                    {resultado.metadados && (
                        <div style={{ marginTop: '0.75rem', fontSize: '0.9rem', color: 'var(--foreground)' }}>
                            <strong>Detectado pela IA:</strong><br/>
                            Disciplina: {resultado.metadados.disciplina || 'não identificado'}<br/>
                            Assunto: {resultado.metadados.assunto || 'não identificado'}<br/>
                            Banca: {resultado.metadados.banca || 'não identificado'}<br/>
                            Ano: {resultado.metadados.ano || 'não identificado'}
                        </div>
                    )}
                    {resultado.questoesEncontradas && (
                        <div style={{ marginTop: '0.5rem', fontSize: '0.9rem' }}>
                            <strong>Questões encontradas pela IA:</strong> {resultado.questoesEncontradas}<br/>
                            <strong>Inseridas:</strong> {resultado.inseridas}<br/>
                            <strong>Ignoradas (duplicatas):</strong> {resultado.ignoradas}<br/>
                            <strong>Erros:</strong> {resultado.erros}
                        </div>
                    )}
                    {resultado.detalhes && resultado.detalhes.length > 0 && (
                        <div style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: 'var(--muted-foreground)' }}>
                            Detalhes dos erros:<br/>
                            {resultado.detalhes.slice(0, 10).map((e, i) => <div key={i} style={{ marginTop: '0.25rem' }}>• {e}</div>)}
                        </div>
                    )}
                </div>
            )}
        </section>
    );
};

// Componente para a aba de Importação de Questões via JSON
const JsonImport = ({ token }) => {
    const [arquivo, setArquivo] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [resultado, setResultado] = useState(null);
    const [preview, setPreview] = useState(null);

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (!file.name.toLowerCase().endsWith('.json')) {
            toast.error('Selecione um arquivo com extensão .json');
            return;
        }
        setArquivo(file);
        setResultado(null);
        // Lê o arquivo para gerar preview
        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const questoes = JSON.parse(ev.target.result);
                if (Array.isArray(questoes)) {
                    setPreview({
                        total: questoes.length,
                        exemplo: questoes[0]
                    });
                } else {
                    setPreview({ total: 0, exemplo: null });
                    toast.error('O JSON deve ser um array de questões.');
                }
            } catch (err) {
                setPreview(null);
                toast.error('JSON inválido: ' + err.message);
            }
        };
        reader.readAsText(file);
    };

    const handleUpload = async () => {
        if (!arquivo) {
            toast.error('Selecione um arquivo JSON primeiro.');
            return;
        }
        setUploading(true);
        setResultado(null);
        try {
            const formData = new FormData();
            formData.append('arquivo', arquivo);
            const response = await fetch(API_URL + '/api/admin/questoes/importar-json', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.erro || 'Falha ao importar');
            setResultado(data);
            toast.success(data.mensagem || 'Importação concluída!');
        } catch (err) {
            toast.error('Erro: ' + err.message);
        } finally {
            setUploading(false);
        }
    };

    return (
        <section className="json-import">
            <h2>Importar Questões via JSON</h2>
            <p>Envie um arquivo JSON contendo um array de questões. Os campos obrigatórios são: enunciado, alternativas, correta, disciplina, assunto, banca, ano.</p>

            {preview && (
                <div style={{ marginBottom: '1.5rem', padding: '1rem', background: 'var(--muted)', borderRadius: 'var(--radius-md)', borderLeft: '3px solid var(--primary)' }}>
                    <strong>Pré-visualização:</strong> {preview.total} questões encontradas no arquivo.
                    {preview.exemplo && (
                        <div style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--muted-foreground)' }}>
                            Exemplo: {preview.exemplo.enunciado?.substring(0, 100)}... ({preview.exemplo.banca}, {preview.exemplo.ano})
                        </div>
                    )}
                </div>
            )}

            <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 600 }}>Selecionar arquivo JSON</label>
                <input
                    type="file"
                    accept=".json"
                    onChange={handleFileChange}
                    disabled={uploading}
                    style={{ padding: '8px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--input)', width: '100%', maxWidth: '400px' }}
                />
                {arquivo && (
                    <span style={{ marginLeft: '1rem', fontSize: '0.85rem', color: 'var(--success)' }}>✓ {arquivo.name}</span>
                )}
            </div>

            <button
                onClick={handleUpload}
                disabled={uploading || !arquivo}
                className="submit-button"
                style={{ marginTop: '1rem' }}
            >
                {uploading ? 'Importando...' : 'Importar Questões'}
            </button>

            {resultado && (
                <div style={{ marginTop: '1.5rem', padding: '1rem', background: 'var(--info-bg)', color: 'var(--info)', borderRadius: 'var(--radius-md)', fontWeight: 500 }}>
                    {resultado.mensagem}
                    {resultado.detalhes && resultado.detalhes.length > 0 && (
                        <div style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: 'var(--muted-foreground)' }}>
                            Detalhes dos erros:<br/>
                            {resultado.detalhes.slice(0, 10).map((e, i) => <div key={i} style={{ marginTop: '0.25rem' }}>• {e}</div>)}
                        </div>
                    )}
                </div>
            )}
        </section>
    );
};

// NOVO Componente para a aba de Gerenciamento de Comentários
const CommentManagement = ({ token }) => {
    const [comments, setComments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editingCommentId, setEditingCommentId] = useState(null);
    const [editingText, setEditingText] = useState('');

    const fetchComments = async () => {
        setLoading(true);
        try {
            const response = await fetch(API_URL + '/api/admin/comentarios', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) throw new Error('Falha ao buscar comentários.');
            const data = await response.json();
            setComments(data);
        } catch (error) {
            toast.error(`Erro: ${error.message}`);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (token) fetchComments();
    }, [token]);

    const handleDeleteComment = async (commentId) => {
        if (!window.confirm('Tem certeza que deseja deletar este comentário?')) return;
        try {
            const response = await fetch(`${API_URL}/api/admin/comentarios/${commentId}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.erro || 'Falha ao deletar comentário');
            }
            toast.success('Comentário deletado com sucesso!');
            fetchComments();
        } catch (error) {
            toast.error(`Erro ao deletar: ${error.message}`);
        }
    };

    const handleSaveEdit = async (commentId) => {
        try {
            const response = await fetch(`${API_URL}/api/admin/comentarios/${commentId}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ texto: editingText })
            });
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.erro || 'Falha ao salvar comentário');
            }
            toast.success('Comentário atualizado com sucesso!');
            setEditingCommentId(null);
            setEditingText('');
            fetchComments();
        } catch (error) {
            toast.error(`Erro ao salvar: ${error.message}`);
        }
    };
    
    const handleStartEdit = (comment) => {
        setEditingCommentId(comment.id);
        setEditingText(comment.texto);
    };

    if (loading) return <p>Carregando comentários...</p>;

    return (
        <section className="comment-management">
            <h2>Gerenciar Comentários</h2>
            <table>
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Comentário</th>
                        <th>Autor</th>
                        <th>Questão</th>
                        <th>Data</th>
                        <th>Ações</th>
                    </tr>
                </thead>
                <tbody>
                    {comments.map(comment => (
                        <tr key={comment.id}>
                            <td>{comment.id}</td>
                            <td>
                                {editingCommentId === comment.id ? (
                                    <textarea 
                                        value={editingText}
                                        onChange={(e) => setEditingText(e.target.value)}
                                        className="edit-textarea"
                                    />
                                ) : (
                                    <span className="comment-text">{comment.texto}</span>
                                )}
                            </td>
                            <td>{comment.autor_email}</td>
                            <td>Q{comment.questao_id}</td>
                            <td>{new Date(comment.created_at).toLocaleString('pt-BR')}</td>
                            <td className="actions">
                                {editingCommentId === comment.id ? (
                                    <>
                                        <button onClick={() => handleSaveEdit(comment.id)} className="save-button">Salvar</button>
                                        <button onClick={() => setEditingCommentId(null)} className="cancel-button">Cancelar</button>
                                    </>
                                ) : (
                                    <>
                                        <button onClick={() => handleStartEdit(comment)} className="edit-button">Editar</button>
                                        <button onClick={() => handleDeleteComment(comment.id)} className="delete-button">Deletar</button>
                                    </>
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </section>
    );
};


// Componente principal da página de Admin
const AdminPage = () => {
    const { token, user } = useContext(AuthContext);
    const [activeTab, setActiveTab] = useState('users'); // Aba inicial

    return (
        <div className="admin-page">
            <Toaster position="top-right" />
            <h1>Painel de Administração</h1>

            <div className="tabs">
                <button
                    className={`tab-button ${activeTab === 'users' ? 'active' : ''}`}
                    onClick={() => setActiveTab('users')}
                >
                    Gerenciar Usuários
                </button>
                <button
                    className={`tab-button ${activeTab === 'questions' ? 'active' : ''}`}
                    onClick={() => setActiveTab('questions')}
                >
                    Gerenciar Questões
                </button>
                <button
                    className={`tab-button ${activeTab === 'comments' ? 'active' : ''}`}
                    onClick={() => setActiveTab('comments')}
                >
                    Gerenciar Comentários
                </button>
            </div>

            <div className="tab-content">
                {activeTab === 'users' && <UserManagement token={token} usuarioLogado={user} />}
                {activeTab === 'questions' && <QuestionManagement token={token} />}
                {activeTab === 'comments' && <CommentManagement token={token} />}
            </div>
        </div>
    );
};

export default AdminPage;
