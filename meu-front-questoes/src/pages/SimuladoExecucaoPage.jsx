import { useState, useEffect, useContext, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AuthContext } from '../context/AuthContext';
import { API_URL } from '../config/api';

function SimuladoExecucaoPage() {
  const { id } = useParams();
  const { token } = useContext(AuthContext);
  const navigate = useNavigate();
  const [simulado, setSimulado] = useState(null);
  const [questaoAtual, setQuestaoAtual] = useState(0);
  const [alternativaSelecionada, setAlternativaSelecionada] = useState(null);
  const [tempoRestante, setTempoRestante] = useState(0);
  const [tempoDecorrido, setTempoDecorrido] = useState(0);
  const [tempoNaQuestaoAtual, setTempoNaQuestaoAtual] = useState(0);
  const [respostas, setRespostas] = useState({});
  const [mostrarResultado, setMostrarResultado] = useState(false);
  const [resultadoQuestao, setResultadoQuestao] = useState({});
  const timerRef = useRef(null);

  useEffect(() => {
    carregarSimulado();
    return () => clearInterval(timerRef.current);
  }, []);

  const carregarSimulado = async () => {
    try {
      const res = await fetch(`${API_URL}/api/simulados/${id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setSimulado(data);
        
        if (data.status === 'em_andamento') {
          if (data.tempo_limite_segundos) {
            // Se o simulado já começou, ajusta o tempo decorrido
            const tempoJaGasto = data.tempo_gasto_segundos || 0;
            setTempoDecorrido(tempoJaGasto);
            setTempoRestante(data.tempo_limite_segundos - tempoJaGasto);
          }
          iniciarTimer();
        } else {
          setMostrarResultado(true);
          setTempoDecorrido(data.tempo_gasto_segundos || 0);
        }

        const respostasIniciais = {};
        data.questoes?.forEach(q => {
          if (q.alternativa_marcada) {
            respostasIniciais[q.id] = q.alternativa_marcada;
          }
        });
        setRespostas(respostasIniciais);
      }
    } catch (err) {
      toast.error('Erro ao carregar simulado.');
    }
  };

  const iniciarTimer = () => {
    clearInterval(timerRef.current); // Garante que não haja timers duplicados
    timerRef.current = setInterval(() => {
      setTempoDecorrido(prev => prev + 1);
      setTempoNaQuestaoAtual(prev => prev + 1);

      if (simulado?.tempo_limite_segundos) {
        setTempoRestante(prev => {
          if (prev <= 1) {
            clearInterval(timerRef.current);
            finalizarSimulado();
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
  };

    const salvarResposta = async (questao, altMarcada, tempo) => {
    if (!altMarcada) return;

    // Atualiza o estado localmente primeiro para uma UI mais responsiva
    setRespostas(prev => ({ ...prev, [questao.id]: altMarcada }));

    try {
      await fetch(`${API_URL}/api/simulados/${id}/responder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          questaoId: questao.id,
          alternativaMarcada: altMarcada,
          tempoNaQuestao: tempo
        })
      });
    } catch (err) {
      toast.error('Erro ao salvar sua resposta. Sua conexão pode estar instável.');
    }
  };

  const handleProximaQuestao = async () => {
    const questao = simulado.questoes[questaoAtual];
    // Salva a resposta da questão atual antes de ir para a próxima
    await salvarResposta(questao, alternativaSelecionada, tempoNaQuestaoAtual);

    if (questaoAtual + 1 < simulado.questoes.length) {
      setQuestaoAtual(prev => prev + 1);
      setAlternativaSelecionada(respostas[simulado.questoes[questaoAtual + 1]?.id] || null);
      setTempoNaQuestaoAtual(0); // Reseta o timer da questão
    } else {
      // Se for a última questão, finaliza
      finalizarSimulado();
    }
  };

  const finalizarSimulado = async () => {
    clearInterval(timerRef.current);
    // Garante que a última resposta seja salva
    const questao = simulado.questoes[questaoAtual];
    await salvarResposta(questao, alternativaSelecionada, tempoNaQuestaoAtual);
    
    try {
      const res = await fetch(`${API_URL}/api/simulados/${id}/finalizar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ tempoGasto: tempoDecorrido })
      });
      const data = await res.json();
      setSimulado(data); // Atualiza o simulado com os dados finais (acertos, erros)
      setMostrarResultado(true);
      toast.success('Simulado finalizado!');
    } catch (err) {
      toast.error('Erro ao finalizar simulado.');
    }
  };

  const formatarTempo = (segundos) => {
    const mins = Math.floor(segundos / 60);
    const secs = segundos % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (!simulado) {
    return <div className="skeleton-card"><div className="skeleton-linha longa"></div></div>;
  }

  if (mostrarResultado) {
    const tempoMedio = simulado.total_questoes > 0 ? tempoDecorrido / simulado.total_questoes : 0;
    return (
      <div className="simulado-resultado-page">
        <h2>📊 Resultado do Simulado</h2>
        <div className="resultado-card">
          <h3>{simulado.nome || 'Simulado'}</h3>
          <div className="resultado-stats">
            <div className="stat">
              <span className="stat-valor">{simulado.total_questoes}</span>
              <span className="stat-label">Total de Questões</span>
            </div>
            <div className="stat acerto">
              <span className="stat-valor">{simulado.acertos || 0}</span>
              <span className="stat-label">Acertos</span>
            </div>
            <div className="stat erro">
              <span className="stat-valor">{simulado.erros || 0}</span>
              <span className="stat-label">Erros</span>
            </div>
            <div className="stat">
              <span className="stat-valor">{formatarTempo(tempoDecorrido)}</span>
              <span className="stat-label">Tempo Total</span>
            </div>
            <div className="stat">
              <span className="stat-valor">{formatarTempo(Math.round(tempoMedio))}</span>
              <span className="stat-label">Tempo Médio / Questão</span>
            </div>
            {simulado.total_questoes > 0 && (
              <div className="stat">
                <span className="stat-valor">{Math.round(((simulado.acertos || 0) / simulado.total_questoes) * 100)}%</span>
                <span className="stat-label">Aproveitamento</span>
              </div>
            )}
          </div>
        </div>

        <h3>Gabarito Detalhado</h3>
        {simulado.questoes?.map((q, idx) => {
          const respostaUsuario = respostas[q.id];
          const acertou = q.correta === respostaUsuario;
          
          return (
            <div key={q.id} className={`card-questao ${respostaUsuario ? (acertou ? 'borda-acerto' : 'borda-erro') : 'borda-sem-resposta'}`}>
              <div className="card-header">
                <span className="info-tag">Q{idx + 1}</span>
                <span className="info-tag disciplina">{q.disciplina}</span>
                <span className="info-tag assunto">{q.assunto}</span>
                {respostaUsuario && (
                  <span className={`info-tag ${acertou ? 'tag-acerto' : 'tag-erro'}`}>
                    {acertou ? '✅ Acertou' : '❌ Errou'}
                  </span>
                )}
                {!respostaUsuario && <span className="info-tag tag-sem-resposta">⚪ Sem resposta</span>}
              </div>
              <div className="card-body">
                <p className="enunciado">{q.enunciado}</p>
                <div className="lista-alternativas">
                  {Object.entries(q.alternativas).map(([letra, texto]) => {
                    let classe = 'gabarito-final';
                    if (letra === q.correta) {
                      classe += ' certa';
                    } else if (letra === respostaUsuario) {
                      classe += ' errada';
                    }
                    return (
                      <div key={letra} className={`opcao-item ${classe}`}>
                        <span className="letra-circulo">{letra}</span>
                        <span className="texto-resposta">{texto}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}

        <div className="botoes-pos-simulado">
          <Link to="/simulados" className="btn-secundario">Voltar aos Simulados</Link>
          <Link to="/estatisticas" className="btn-primario">Ver Estatísticas</Link>
        </div>
      </div>
    );
  }

  const questao = simulado.questoes?.[questaoAtual];
  if (!questao) return <div>Questão não encontrada ou simulado já finalizado.</div>;

  return (
    <div className="simulado-execucao-page">
      <div className="simulado-header">
        <div className="simulado-info-top">
          <h2>{simulado.nome || 'Simulado'}</h2>
          <span>Questão {questaoAtual + 1} de {simulado.questoes?.length}</span>
        </div>
        <div className={`cronometro ${tempoRestante > 0 && tempoRestante <= 60 ? 'critico' : ''}`}>
          ⏱️ {tempoRestante > 0 ? formatarTempo(tempoRestante) : formatarTempo(tempoDecorrido)}
        </div>
      </div>

      <div className="progresso-barra-container">
        {simulado.questoes.map((q, idx) => {
            const isRespondida = !!respostas[q.id];
            let classe = '';
            if (idx === questaoAtual) classe = 'atual';
            else if (isRespondida) classe = 'respondida';
            return <div key={q.id} className={`progresso-item ${classe}`} onClick={() => setQuestaoAtual(idx)} title={`Ir para questão ${idx + 1}`}>{idx + 1}</div>
        })}
      </div>

      <div className="questao-area">
        <div className="card-questao full-card">
          <div className="card-header">
            <span className="info-tag">Q{questaoAtual + 1}</span>
            <span className="info-tag disciplina">{questao.disciplina}</span>
            <span className="info-tag assunto">{questao.assunto}</span>
            <span className="info-tag banca">{questao.banca}</span>
            <span className="info-tag ano">{questao.ano}</span>
          </div>
          <div className="card-body">
            <p className="enunciado">{questao.enunciado}</p>
            <div className="lista-alternativas">
              {Object.entries(questao.alternativas || {}).map(([letra, texto]) => {
                const isSelected = alternativaSelecionada === letra;
                return (
                  <label key={letra} className={`opcao-item ${isSelected ? 'selecionada' : ''}`}>
                    <input type="radio" name={`alt-${questao.id}`} value={letra}
                      checked={isSelected}
                      onChange={() => setAlternativaSelecionada(letra)}
                    />
                    <span className="letra-circulo">{letra}</span>
                    <span className="texto-resposta">{texto}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="simulado-fixed-footer">
        <button className="btn-secundario" onClick={finalizarSimulado}>
          Finalizar Simulado
        </button>
        <button 
          className="btn-primario btn-grande" 
          onClick={handleProximaQuestao}
          disabled={!alternativaSelecionada}
        >
          {questaoAtual + 1 < simulado.questoes.length ? 'Próxima Questão →' : 'Finalizar'}
        </button>
      </div>
    </div>
  );
}

export default SimuladoExecucaoPage;