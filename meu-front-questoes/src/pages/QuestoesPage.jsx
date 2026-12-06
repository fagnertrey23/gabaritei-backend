import { useContext, useState, useEffect } from 'react';
import { AuthContext } from '../context/AuthContext';
import { API_URL } from '../config/api';
import toast from 'react-hot-toast';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

function QuestoesPage() {
  const { token, logout } = useContext(AuthContext);

  const [questoes, setQuestoes] = useState([])
  const [alternativasSelecionadas, setAlternativasSelecionadas] = useState({})
  const [resultado, setResultado] = useState({})
  const [explicacao, setExplicacao] = useState({})
  const [alternativaCorreta, setAlternativaCorreta] = useState({})
  const [letrasRiscadas, setLetrasRiscadas] = useState({})
  const [carregando, setCarregando] = useState(true)

  const [mostrarModalSalvar, setMostrarModalSalvar] = useState(false);
  const [nomeNovoCaderno, setNomeNovoCaderno] = useState('');

  const [paginaAtual, setPaginaAtual] = useState(1)
  const [totalQuestoes, setTotalQuestoes] = useState(0)
  const [totalPaginas, setTotalPaginas] = useState(1)
  const [itensPorPagina, setItensPorPagina] = useState(5)

  const handleSalvarCadernoClick = () => {
    if (!token) {
      toast.error("Você precisa estar logado para criar um caderno.");
      return;
    }
    if (!filtroDisciplina && !filtroAssunto && !filtroBanca && !filtroAno && !filtroAssuntoPai) {
      toast.error("Selecione ao menos um filtro para salvar um caderno.");
      return;
    }
    setMostrarModalSalvar(true);
  };

  const handleSalvarCaderno = async (e) => {
    e.preventDefault();
    if (!nomeNovoCaderno.trim()) {
      toast.error("Por favor, dê um nome ao seu caderno.");
      return;
    }

    const filtrosParaSalvar = {
      disciplina: filtroDisciplina,
      assunto: filtroSubAssunto || filtroAssunto, // Prioriza sub-assunto se existir
      assunto_pai: filtroAssuntoPai,
      banca: filtroBanca,
      ano: filtroAno,
    };

    try {
      const response = await fetch(`${API_URL}/api/cadernos`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ nome: nomeNovoCaderno, filtros: filtrosParaSalvar }),
      });

      if (!response.ok) {
        throw new Error('Falha ao salvar o caderno.');
      }

      toast.success(`Caderno "${nomeNovoCaderno}" salvo com sucesso!`);
      setMostrarModalSalvar(false);
      setNomeNovoCaderno('');

    } catch (error) {
      toast.error(error.message || "Ocorreu um erro ao salvar o caderno.");
    }
  };


  const [statusFilters, setStatusFilters] = useState({
    respondidas: false,
    nao_respondidas: false,
    corretas: false,
    incorretas: false,
  });

  const [historicoQuestao, setHistoricoQuestao] = useState({});
  const [comentarios, setComentarios] = useState({});
  const [novoComentario, setNovoComentario] = useState({});

  const [explicacaoIA, setExplicacaoIA] = useState({});

  useEffect(() => {
    setExplicacaoIA({});
    setComentarios({});
  }, [questoes, paginaAtual]);

  const handleExplicacaoIA = async (questaoId) => {
    setExplicacaoIA(prev => ({ ...prev, [questaoId]: { carregando: true, texto: '' } }));
    
    const body = {};
    const respostaUsuario = alternativasSelecionadas[questaoId];
    if (resultado[questaoId] === false && respostaUsuario) {
      body.alternativaMarcada = respostaUsuario;
    }

    try {
      const response = await fetch(`${API_URL}/api/questoes/${questaoId}/explicacao-ia`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(body)
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.erro || 'Falha ao gerar explicação de IA');
      }
      const data = await response.json();
      setExplicacaoIA(prev => ({ ...prev, [questaoId]: { carregando: false, texto: data.explicacao } }));
      toast.success("Explicação de IA gerada com sucesso!");
    } catch (error) {
      toast.error(`Erro ao gerar explicação de IA: ${error.message}`);
      setExplicacaoIA(prev => ({ ...prev, [questaoId]: { carregando: false, texto: 'Não foi possível gerar a explicação.' } }));
    }
  };

  const fetchComentarios = async (questaoId) => {
    try {
      const response = await fetch(`${API_URL}/api/questoes/${questaoId}/comentarios`, {
        headers: {
          // Envia o token para o backend saber qual o voto do usuário
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        setComentarios(prev => ({ ...prev, [questaoId]: data }));
      }
    } catch (error) {
      toast.error("Erro ao carregar os comentários.");
    }
  };

  const handleCommentSubmit = async (questaoId) => {
    const texto = novoComentario[questaoId];
    if (!texto || texto.trim() === '') {
      toast.error("O comentário não pode estar vazio.");
      return;
    }

    try {
      const response = await fetch(`${API_URL}/api/questoes/${questaoId}/comentarios`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ texto }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ erro: "Falha ao ler a resposta do servidor." }));
        throw new Error(errorData.erro || `O servidor respondeu com status ${response.status}`);
      }
      
      setNovoComentario(prev => ({ ...prev, [questaoId]: '' })); // Limpa o textarea
      await fetchComentarios(questaoId); // Recarrega os comentários
      toast.success("Comentário adicionado com sucesso!");

    } catch (error) {
      toast.error(error.message || "Ocorreu um erro ao adicionar o comentário.");
    }
  };
  
  const handleVote = async (questaoId, comentarioId, newVote) => {
    if (!token) {
        toast.error("Você precisa estar logado para votar.");
        return;
    }

    const questaoComentarios = comentarios[questaoId] || [];
    const comentario = questaoComentarios.find(c => c.id === comentarioId);
    if (!comentario) return;

    const oldVote = comentario.user_voto;
    const finalVote = oldVote === newVote ? 0 : newVote; // Clicar de novo no mesmo botão remove o voto

    // Optimistic Update
    const updatedComentarios = questaoComentarios.map(c => {
        if (c.id === comentarioId) {
            let newScore = c.score;
            if (oldVote === 1) newScore--;
            if (oldVote === -1) newScore++;
            if (finalVote === 1) newScore++;
            if (finalVote === -1) newScore--;
            return { ...c, score: newScore, user_voto: finalVote };
        }
        return c;
    }).sort((a, b) => b.score - a.score);

    setComentarios(prev => ({ ...prev, [questaoId]: updatedComentarios }));
    
    try {
        const response = await fetch(`${API_URL}/api/comentarios/${comentarioId}/voto`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
            },
            body: JSON.stringify({ voto: finalVote }),
        });

        if (!response.ok) {
           throw new Error("Falha ao registrar o voto.");
        }
        // A resposta da API pode ser usada para confirmar o score, se necessário
        const data = await response.json();
        // Atualiza o score com o valor vindo do backend para garantir consistência
        setComentarios(prev => ({
            ...prev,
            [questaoId]: prev[questaoId].map(c => c.id === comentarioId ? { ...c, score: data.score } : c)
        }));

    } catch (error) {
        toast.error(error.message);
        // Revert UI on failure
        setComentarios(prev => ({ ...prev, [questaoId]: questaoComentarios }));
    }
  };

  const [filtroDisciplina, setFiltroDisciplina] = useState('')
  const [filtroAssunto, setFiltroAssunto] = useState('')
  const [filtroAssuntoPai, setFiltroAssuntoPai] = useState('')
  const [filtroBanca, setFiltroBanca] = useState('')
    const [filtroAno, setFiltroAno] = useState('')
  const [filtroSubAssunto, setFiltroSubAssunto] = useState('')
  const [opcoesFiltro, setOpcoesFiltro] = useState({ disciplinas: [], assuntosPorDisciplina: {}, assuntosPaiPorDisciplina: {}, filhosPorAssuntoPai: {}, bancas: [], anos: [] })

  const handleStatusFilterChange = (event) => {
    const { name, checked } = event.target;
    setStatusFilters(prevFilters => ({
      ...prevFilters,
      [name]: checked,
    }));
  };

    const carregarQuestoes = (disciplina = filtroDisciplina, assunto = filtroAssunto, assuntoPai = filtroAssuntoPai, banca = filtroBanca, ano = filtroAno, page = 1, limit = itensPorPagina, subAssunto = filtroSubAssunto) => {
    setCarregando(true)
    let url = `${API_URL}/api/questoes?page=${page}&limit=${limit}`
    if (disciplina) url += `&disciplina=${encodeURIComponent(disciplina)}`
    // Se subAssunto estiver definido, filtra por ele (prioridade sobre assuntoPai)
    if (subAssunto) {
      url += `&assunto=${encodeURIComponent(subAssunto)}`
    } else if (assuntoPai) {
      url += `&assunto_pai=${encodeURIComponent(assuntoPai)}`
    } else if (assunto) {
      url += `&assunto=${encodeURIComponent(assunto)}`
    }
    if (banca) url += `&banca=${encodeURIComponent(banca)}`
    if (ano) url += `&ano=${encodeURIComponent(ano)}`

    const activeStatusFilters = Object.entries(statusFilters)
      .filter(([, isActive]) => isActive)
      .map(([status]) => status);

    if (activeStatusFilters.length > 0) {
      url += `&status=${activeStatusFilters.join(',')}`;
    }
    url += `&excluir_anuladas=true`;

    fetch(url, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    })
      .then(res => res.ok ? res.json() : Promise.reject(res))
      .then(response => {
        setQuestoes(response.data || [])
        setTotalQuestoes(response.total || 0)
        setTotalPaginas(response.totalPages || 1)
        setPaginaAtual(page)
        setAlternativasSelecionadas({})
        setResultado({})
        setExplicacao({})
        setAlternativaCorreta({})
        setLetrasRiscadas({})
        setCarregando(false)
      })
      .catch(() => {
        toast.error("Erro ao carregar questoes do servidor.")
        setQuestoes([])
        setCarregando(false)
      })
  }

  // Função para recarregar bancas/anos com base nos filtros de disciplina/assunto
  const carregarOpcoesFiltro = (disciplina, assunto, assuntoPai) => {
    let url = `${API_URL}/api/opcoes-filtro`;
    const params = [];
    if (disciplina) params.push(`disciplina=${encodeURIComponent(disciplina)}`);
    if (assunto) params.push(`assunto=${encodeURIComponent(assunto)}`);
    else if (assuntoPai) params.push(`assunto_pai=${encodeURIComponent(assuntoPai)}`);
    if (params.length > 0) url += '?' + params.join('&');

    return fetch(url)
      .then(res => res.json())
      .then(data => {
        setOpcoesFiltro(prev => ({
          ...prev,
          disciplinas: data.disciplinas,
          assuntosPorDisciplina: data.assuntosPorDisciplina,
          assuntosPaiPorDisciplina: data.assuntosPaiPorDisciplina,
          filhosPorAssuntoPai: data.filhosPorAssuntoPai,
          bancas: data.bancas,
          anos: data.anos
        }));
      })
      .catch(() => toast.error("Erro ao carregar opções de filtro."));
  };

  useEffect(() => {
    // Carrega todas as opções de filtro na montagem inicial
    carregarOpcoesFiltro('', '', '');
  }, []);

    useEffect(() => {
    // Aplica os filtros automaticamente quando eles mudam
    const timer = setTimeout(() => {
      carregarQuestoes(filtroDisciplina, filtroAssunto, filtroAssuntoPai, filtroBanca, filtroAno, 1, itensPorPagina, filtroSubAssunto);
    }, 500); // Debounce para evitar chamadas excessivas à API

    return () => clearTimeout(timer);
  }, [filtroDisciplina, filtroAssunto, filtroAssuntoPai, filtroSubAssunto, filtroBanca, filtroAno, statusFilters, itensPorPagina]);

    const handleChangeDisciplina = (e) => {
    const disciplina = e.target.value;
    setFiltroDisciplina(disciplina);
    setFiltroAssunto('');
    setFiltroAssuntoPai('');
    setFiltroSubAssunto('');
    setFiltroBanca('');
    setFiltroAno('');
    // Recarrega bancas/anos para a disciplina selecionada
    carregarOpcoesFiltro(disciplina, '', '');
  };

    const handleChangeAssunto = (e) => {
    const valor = e.target.value;
    // Verifica se é um assunto pai (prefixo __pai__)
    if (valor.startsWith('__pai__:')) {
      const pai = valor.replace('__pai__:', '');
      setFiltroAssuntoPai(pai);
      setFiltroAssunto('');
      setFiltroSubAssunto('');
      setFiltroBanca('');
      setFiltroAno('');
      // Recarrega bancas/anos para o assunto pai selecionado
      carregarOpcoesFiltro(filtroDisciplina, '', pai);
    } else {
      setFiltroAssunto(valor);
      setFiltroAssuntoPai('');
      setFiltroSubAssunto('');
      setFiltroBanca('');
      setFiltroAno('');
      // Recarrega bancas/anos para o assunto específico selecionado
      carregarOpcoesFiltro(filtroDisciplina, valor, '');
    }
  };

    const handleSubAssuntoChange = (e) => {
    const valor = e.target.value;
    setFiltroSubAssunto(valor);
    if (valor) {
      // Quando um sub-assunto é selecionado, limpa o filtro de assunto específico
      // mantém o assunto_pai ativo para referência
      setFiltroAssunto('');
      // Recarrega bancas/anos para o sub-assunto selecionado
      carregarOpcoesFiltro(filtroDisciplina, valor, '');
    } else {
      // Quando o sub-assunto é limpo, recarrega bancas/anos para o assunto pai
      carregarOpcoesFiltro(filtroDisciplina, '', filtroAssuntoPai);
    }
  };

  const limparFiltros = () => {
    setFiltroDisciplina('');
    setFiltroAssunto('');
    setFiltroAssuntoPai('');
    setFiltroSubAssunto('');
    setFiltroBanca('');
    setFiltroAno('');
    setStatusFilters({
      respondidas: false,
      nao_respondidas: false,
      corretas: false,
      incorretas: false,
    });
    // A remoção dos filtros vai disparar o useEffect de recarregamento
  }

  // Função para obter o valor atual do select de assunto (combina assunto e assunto_pai)
  const getAssuntoSelectValue = () => {
    if (filtroAssuntoPai) return `__pai__:${filtroAssuntoPai}`;
    return filtroAssunto || '';
  };

  const handleSelecaoAlternativa = (questaoId, alternativa) => {
    setAlternativasSelecionadas(prev => ({ ...prev, [questaoId]: alternativa }));
  }

  const toggleRiscar = (questaoId, letra) => {
    setLetrasRiscadas(prev => {
      const questao = prev[questaoId] || {};
      return { ...prev, [questaoId]: { ...questao, [letra]: !questao[letra] } };
    });
  }

  const enviarResposta = async (questaoId) => {
    const alternativaMarcada = alternativasSelecionadas[questaoId];
    if (!alternativaMarcada) {
      toast.error("Selecione uma alternativa antes de responder!");
      return;
    }
    console.log('[Frontend] Enviando resposta:', { questaoId, alternativaMarcada });
    try {
      const response = await fetch(`${API_URL}/api/responder`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ questaoId, alternativaMarcada })
      });
      if (response.status === 401 || response.status === 403) {
        toast.error("Sua sessao expirou. Faca login novamente.");
        logout();
        return;
      }
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ erro: 'Nao foi possivel obter detalhes do erro do servidor.' }));
        throw new Error(`O servidor respondeu com status ${response.status}: ${errorData.erro || 'Erro desconhecido'}`);
      }
      const data = await response.json();
      setResultado(prev => ({ ...prev, [questaoId]: data.acertou }));
      setExplicacao(prev => ({ ...prev, [questaoId]: data.gabaritoComentado }));
      setAlternativaCorreta(prev => ({ ...prev, [questaoId]: data.alternativaCorreta }));

      // Define o histórico com base na resposta da API e busca os comentários
      if(data.historico) {
        setHistoricoQuestao(prev => ({ ...prev, [questaoId]: data.historico }));
      }
      fetchComentarios(questaoId); // Busca os comentários reais

      if (data.acertou) toast.success("Parabens, voce acertou!");
      else toast.error("Resposta incorreta, veja o gabarito.");
    } catch (err) {
      console.error("Erro detalhado ao enviar resposta:", err);
      toast.error(err.message || "Ocorreu um erro inesperado ao enviar sua resposta.");
    }
  }

  const getOpcaoClasse = (questaoId, letra) => {
    const classes = [];
    if (resultado[questaoId] !== undefined) {
      const respostaUsuario = alternativasSelecionadas[questaoId];
      const correta = alternativaCorreta[questaoId];
      if (letra === correta) {
        classes.push('certa');
      } else if (letra === respostaUsuario && !resultado[questaoId]) {
        classes.push('errada');
      }
    } else {
      if (alternativasSelecionadas[questaoId] === letra) {
        classes.push('selecionada');
      }
    }
    if (letrasRiscadas[questaoId]?.[letra]) {
      classes.push('riscada');
    }
    return classes.join(' ');
  }


  return (
    <div className="layout-principal">
      <aside className="sidebar-filtros">
        <div className="filtros-grid">
          <div className="campo-filtro">
            <label>Disciplina:</label>
            <select value={filtroDisciplina} onChange={handleChangeDisciplina}>
              <option value="">Todas</option>
              {opcoesFiltro.disciplinas.map(disciplina => (
                <option key={disciplina} value={disciplina}>{disciplina}</option>
              ))}
            </select>
          </div>
          <div className="campo-filtro">
            <label>Assunto:</label>
            <select value={getAssuntoSelectValue()} onChange={handleChangeAssunto} disabled={!filtroDisciplina}>
              <option value="">Todos</option>
              {filtroDisciplina && opcoesFiltro.assuntosPaiPorDisciplina[filtroDisciplina]?.map(pai => {
                const chave = `${filtroDisciplina}|${pai}`;
                const filhos = opcoesFiltro.filhosPorAssuntoPai[chave] || [];
                // Se tem filhos, mostra optgroup
                if (filhos.length > 0) {
                  return (
                    <optgroup key={pai} label={`📂 ${pai}`}>
                      <option value={`__pai__:${pai}`}>📌 Todos os assuntos de {pai}</option>
                      {filhos.map(filho => (
                        <option key={filho} value={filho}>{filho}</option>
                      ))}
                    </optgroup>
                  );
                }
                // Se não tem filhos, mostra como opção simples
                return <option key={pai} value={pai}>{pai}</option>;
              })}
            </select>
            {filtroAssuntoPai && (
              <small style={{ color: 'var(--primary)', fontWeight: 600, display: 'block', marginTop: 4 }}>
                📌 Filtrando por assunto pai: <strong>{filtroAssuntoPai}</strong> (todas as questões)
              </small>
            )}
                    </div>
          <div className="campo-filtro">
            <label>Sub-Assunto:</label>
            <select
              value={filtroSubAssunto}
              onChange={handleSubAssuntoChange}
              disabled={!filtroAssuntoPai}
            >
              <option value="">Todos</option>
              {filtroAssuntoPai && (() => {
                const chave = `${filtroDisciplina}|${filtroAssuntoPai}`;
                const filhos = opcoesFiltro.filhosPorAssuntoPai[chave] || [];
                return filhos.map(filho => (
                  <option key={filho} value={filho}>{filho}</option>
                ));
              })()}
            </select>
            {filtroSubAssunto && (
              <small style={{ color: 'var(--primary)', fontWeight: 600, display: 'block', marginTop: 4 }}>
                📌 Sub-assunto selecionado: <strong>{filtroSubAssunto}</strong>
              </small>
            )}
          </div>
          <div className="campo-filtro">
            <label>Banca:</label>
            <select value={filtroBanca} onChange={(e) => setFiltroBanca(e.target.value)}>
              <option value="">Todas</option>
              {opcoesFiltro.bancas.map(banca => (
                <option key={banca} value={banca}>{banca}</option>
              ))}
            </select>
          </div>
          <div className="campo-filtro">
            <label>Ano:</label>
            <select value={filtroAno} onChange={(e) => setFiltroAno(e.target.value)}>
              <option value="">Todos</option>
              {opcoesFiltro.anos.map(ano => (
                <option key={ano} value={ano}>{ano}</option>
              ))}
            </select>
          </div>
          <fieldset className="fieldset-filtros-status">
            <legend>Status da Questão</legend>
            <label className="checkbox-label">
                <input type="checkbox" name="respondidas" checked={statusFilters.respondidas} onChange={handleStatusFilterChange} />
                Respondidas
            </label>
            <label className="checkbox-label">
                <input type="checkbox" name="nao_respondidas" checked={statusFilters.nao_respondidas} onChange={handleStatusFilterChange} />
                Não Respondidas
            </label>
            <label className="checkbox-label">
                <input type="checkbox" name="corretas" checked={statusFilters.corretas} onChange={handleStatusFilterChange} />
                Corretas
            </label>
            <label className="checkbox-label">
                <input type="checkbox" name="incorretas" checked={statusFilters.incorretas} onChange={handleStatusFilterChange} />
                Incorretas
            </label>
          </fieldset>

          <div className="botoes-filtro-grupo">
            <button type="button" onClick={handleSalvarCadernoClick} className="btn-primario">Salvar como Caderno</button>
            <button type="button" onClick={limparFiltros} className="btn-secundario">Limpar Filtros</button>
          </div>
        </div>
      </aside>
      <main className="area-questoes">
          {mostrarModalSalvar && (
            <div className="modal-overlay">
              <div className="modal-content">
                <h3>Salvar Caderno de Questões</h3>
                <p>Crie um caderno com os filtros selecionados atualmente.</p>
                <form onSubmit={handleSalvarCaderno}>
                  <div className="form-group">
                    <label>Nome do Caderno</label>
                    <input
                      type="text"
                      value={nomeNovoCaderno}
                      onChange={(e) => setNomeNovoCaderno(e.target.value)}
                      placeholder="Ex: Foco FCC - Direito Administrativo"
                      required
                    />
                  </div>
                  <div className="modal-botoes">
                    <button type="button" className="btn-secundario" onClick={() => setMostrarModalSalvar(false)}>Cancelar</button>
                    <button type="submit" className="btn-primario">Salvar Caderno</button>
                  </div>
                </form>
              </div>
            </div>
          )}
          <div className="header-resultados">
             <h2>{totalQuestoes > 0 ? `Foram encontradas ${totalQuestoes} questoes` : 'Nenhuma questao encontrada'}</h2>
             <div className="itens-por-pagina">
               <label>Questões por página:</label>
               <select value={itensPorPagina} onChange={(e) => { setItensPorPagina(Number(e.target.value)); }}>
                 <option value={5}>5</option>
                 <option value={10}>10</option>
                 <option value={20}>20</option>
               </select>
             </div>
          </div>
          {carregando ? (
            <div className="skeleton-card">
              <div className="skeleton-linha curta"></div>
              <div className="skeleton-linha longa"></div>
              <div className="skeleton-linha media"></div>
              <div className="skeleton-box"></div>
            </div>
          ) : questoes.length > 0 ? (
            <>
              {questoes.map((questao, index) => {
                const numeroExibicao = (paginaAtual - 1) * itensPorPagina + index + 1;
                return (
                <div key={questao.id} className="card-questao">
                  <div className="card-header">
                    <span className="info-tag">Q{numeroExibicao}</span>
                    <span className="info-tag disciplina">{questao.disciplina}</span>
                    <span className="info-tag assunto">{questao.assunto}</span>
                    <span className="info-tag banca">{questao.banca}</span>
                    <span className="info-tag ano">{questao.ano}</span>
                  </div>
                  <div className="card-body">
                    <p className="enunciado">{questao.enunciado}</p>
                    {questao.imagens && Array.isArray(questao.imagens) && questao.imagens.length > 0 && (
                      <div className="imagens-questao">
                        {questao.imagens.map((imgUrl, idx) => (
                          <img key={idx} src={imgUrl} alt={`Imagem ${idx + 1} da questão`} className="imagem-questao" />
                        ))}
                      </div>
                    )}
                    <div className="lista-alternativas">
                      {Object.entries(questao.alternativas).map(([letra, texto]) => (
                        <div key={letra} className="opcao-wrapper">
                          <label className={`opcao-item ${getOpcaoClasse(questao.id, letra)}`}>
                            <input type="radio" name={`alternativa-${questao.id}`} value={letra}
                              checked={alternativasSelecionadas[questao.id] === letra}
                              onChange={() => handleSelecaoAlternativa(questao.id, letra)}
                              disabled={resultado[questao.id] !== undefined} />
                            <span className="letra-circulo">{letra}</span>
                            <span className="texto-resposta">{texto}</span>
                          </label>
                          {resultado[questao.id] === undefined && (
                            <button className="btn-riscar" onClick={() => toggleRiscar(questao.id, letra)}
                              title={letrasRiscadas[questao.id]?.[letra] ? "Desriscar" : "Riscar alternativa"}>
                              ✂️
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {resultado[questao.id] !== undefined && (
                    <div className={`painel-gabarito ${resultado[questao.id] ? 'acertou' : 'errou'}`}>
                      <h3>Gabarito do Professor</h3>
                      <p>{explicacao[questao.id]}</p>
                    </div>
                  )}
                  {resultado[questao.id] !== undefined && explicacaoIA[questao.id]?.texto && (
                    <div className="painel-explicacao-ia">
                      <h3>Explicação com IA</h3>
                      <p style={{ whiteSpace: 'pre-wrap' }}>{explicacaoIA[questao.id].texto}</p>
                    </div>
                  )}

                  {/* SEÇÃO DE HISTÓRICO E COMENTÁRIOS - APARECE APÓS RESPONDER */}
                  {resultado[questao.id] !== undefined && (
                    <div className="secao-pos-resposta">
                      
                      {historicoQuestao[questao.id] && (
                         <div className="info-historico">
                           <span>Você já respondeu esta questão e <strong>{historicoQuestao[questao.id].acertou ? 'acertou' : 'errou'}</strong> em {new Date(historicoQuestao[questao.id].data_resposta).toLocaleDateString('pt-BR')}.</span>
                         </div>
                      )}

                      <div className="painel-comentarios-alunos">
                        <h3>Comentários da Comunidade</h3>
                        <div className="lista-comentarios">
                          {(comentarios[questao.id] || []).map(c => (
                            <div key={c.id} className="comentario">
                               <div className="comentario-autor">
                                  <strong>{c.autor_email}</strong>
                                  <span>em {new Date(c.created_at).toLocaleDateString('pt-BR')}</span>
                               </div>
                               <div className="comentario-texto">
                                 <ReactMarkdown remarkPlugins={[remarkGfm]}>{c.texto}</ReactMarkdown>
                               </div>
                               <div className="comentario-votos">
                                <button onClick={() => handleVote(questao.id, c.id, 1)} className={`btn-voto upvote ${c.user_voto === 1 ? 'active' : ''}`}>▲</button>
                                <span className="score">{c.score}</span>
                                <button onClick={() => handleVote(questao.id, c.id, -1)} className={`btn-voto downvote ${c.user_voto === -1 ? 'active' : ''}`}>▼</button>
                               </div>
                            </div>
                          ))}
                           {(!comentarios[questao.id] || comentarios[questao.id].length === 0) && (
                              <p>Nenhum comentário ainda. Seja o primeiro a comentar!</p>
                           )}
                        </div>
                        <div className="novo-comentario">
                          <textarea 
                            placeholder="Adicione seu comentário... (suporta Markdown)"
                            value={novoComentario[questao.id] || ''}
                            onChange={(e) => setNovoComentario(prev => ({...prev, [questao.id]: e.target.value}))}
                          ></textarea>
                          <button onClick={() => handleCommentSubmit(questao.id)}>Enviar Comentário</button>
                        </div>
                      </div>
                    </div>
                  )}

                <div className="card-footer">
                      {resultado[questao.id] === undefined && (
                        <button className="btn-responder" onClick={() => enviarResposta(questao.id)}>Responder</button>
                      )}
                      {resultado[questao.id] !== undefined && (
                        <button 
                          className="btn-explicacao-ia" 
                          onClick={() => handleExplicacaoIA(questao.id)}
                          disabled={explicacaoIA[questao.id]?.carregando}
                        >
                          {explicacaoIA[questao.id]?.carregando 
                            ? 'Gerando Explicação...' 
                            : (resultado[questao.id] === false ? 'Explique meu erro' : 'Explicação com IA')}
                        </button>
                      )}
                  </div>
                </div>
              )})}
                            {totalPaginas > 1 && (
                <div className="paginacao">
                  <button disabled={paginaAtual === 1} onClick={() => carregarQuestoes(filtroDisciplina, filtroAssunto, filtroAssuntoPai, filtroBanca, filtroAno, paginaAtual - 1, itensPorPagina, filtroSubAssunto)} className="btn-paginacao">Anterior</button>
                  <span>Pagina {paginaAtual} de {totalPaginas}</span>
                  <button disabled={paginaAtual === totalPaginas} onClick={() => carregarQuestoes(filtroDisciplina, filtroAssunto, filtroAssuntoPai, filtroBanca, filtroAno, paginaAtual + 1, itensPorPagina, filtroSubAssunto)} className="btn-paginacao">Proxima</button>
                </div>
              )}
            </>
          ) : (
            <div className="feedback">Nenhuma questao encontrada com esses filtros.</div>
          )}
      </main>
    </div>
  )
}

export default QuestoesPage;
