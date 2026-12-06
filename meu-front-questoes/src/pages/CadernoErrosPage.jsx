import { useState, useEffect, useContext } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AuthContext } from '../context/AuthContext';
import { API_URL } from '../config/api';

function CadernoErrosPage() {
  const { token } = useContext(AuthContext);
  const [questoes, setQuestoes] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [alternativasSelecionadas, setAlternativasSelecionadas] = useState({});
  const [resultado, setResultado] = useState({});
  const [explicacao, setExplicacao] = useState({});
  const [alternativaCorreta, setAlternativaCorreta] = useState({});
  const [paginaAtual, setPaginaAtual] = useState(1);
  const [totalPaginas, setTotalPaginas] = useState(1);
  const [totalQuestoes, setTotalQuestoes] = useState(0);

  useEffect(() => {
    carregarQuestoesErros(1);
  }, []);

  const carregarQuestoesErros = async (page = 1) => {
    setCarregando(true);
    try {
      const res = await fetch(`${API_URL}/api/cadernos/erros/questoes?page=${page}&limit=5`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setQuestoes(data.data || []);
        setTotalQuestoes(data.total || 0);
        setTotalPaginas(data.totalPages || 1);
        setPaginaAtual(page);
        setAlternativasSelecionadas({});
        setResultado({});
        setExplicacao({});
        setAlternativaCorreta({});
      }
    } catch (err) {
      toast.error('Erro ao carregar questões.');
    }
    setCarregando(false);
  };

  const enviarResposta = async (questaoId) => {
    const alternativaMarcada = alternativasSelecionadas[questaoId];
    if (!alternativaMarcada) {
      return toast.error('Selecione uma alternativa!');
    }

    try {
      const res = await fetch(`${API_URL}/api/responder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ questaoId, alternativaMarcada })
      });

      if (res.ok) {
        const data = await res.json();
        setResultado(prev => ({ ...prev, [questaoId]: data.acertou }));
        setExplicacao(prev => ({ ...prev, [questaoId]: data.gabaritoComentado }));
        setAlternativaCorreta(prev => ({ ...prev, [questaoId]: data.alternativaCorreta }));

        if (data.acertou) {
          toast.success('Parabéns! Você acertou desta vez! 🎉');
        } else {
          toast.error('Ainda não. Continue praticando! 💪');
        }
      }
    } catch (err) {
      toast.error('Erro ao enviar resposta.');
    }
  };

  if (carregando && questoes.length === 0) {
    return <div className="skeleton-card"><div className="skeleton-linha longa"></div></div>;
  }

  return (
    <div className="caderno-questoes-page">
      <div className="page-header">
        <Link to="/cadernos" className="btn-voltar">← Voltar</Link>
        <h2>🔴 Meus Erros</h2>
        <p className="text-muted">{totalQuestoes} questões que você já errou</p>
      </div>

      {questoes.length === 0 && !carregando && (
        <div className="feedback positivo">
          🎉 Nenhuma questão errada! Você está indo muito bem!
        </div>
      )}

      {questoes.map((questao, index) => (
        <div key={questao.id} className="card-questao">
          <div className="card-header">
            <span className="info-tag">Q{index + 1}</span>
            <span className="info-tag disciplina">{questao.disciplina}</span>
            <span className="info-tag assunto">{questao.assunto}</span>
            <span className="info-tag banca">{questao.banca}</span>
            <span className="info-tag ano">{questao.ano}</span>
            {questao.ultimo_acerto !== null && questao.ultimo_acerto !== undefined && (
              <span className={`info-tag ${questao.ultimo_acerto ? 'tag-acerto' : 'tag-erro'}`}>
                {questao.ultimo_acerto ? '✅ Última: acertou' : '❌ Última: errou'}
              </span>
            )}
          </div>
          <div className="card-body">
            <p className="enunciado">{questao.enunciado}</p>
            <div className="lista-alternativas">
              {Object.entries(questao.alternativas || {}).map(([letra, texto]) => (
                <label key={letra} className={`opcao-item ${resultado[questao.id] !== undefined ? (letra === alternativaCorreta[questao.id] ? 'certa' : alternativasSelecionadas[questao.id] === letra && !resultado[questao.id] ? 'errada' : '') : alternativasSelecionadas[questao.id] === letra ? 'selecionada' : ''}`}>
                  <input type="radio" name={`alt-${questao.id}`} value={letra}
                    checked={alternativasSelecionadas[questao.id] === letra}
                    onChange={() => setAlternativasSelecionadas(prev => ({ ...prev, [questao.id]: letra }))}
                    disabled={resultado[questao.id] !== undefined} />
                  <span className="letra-circulo">{letra}</span>
                  <span className="texto-resposta">{texto}</span>
                </label>
              ))}
            </div>
          </div>
          {resultado[questao.id] !== undefined && (
            <div className={`painel-gabarito ${resultado[questao.id] ? 'acertou' : 'errou'}`}>
              <h3>Gabarito</h3>
              <p>{explicacao[questao.id]}</p>
            </div>
          )}
          <div className="card-footer">
            {resultado[questao.id] === undefined && (
              <button className="btn-responder" onClick={() => enviarResposta(questao.id)}>Responder</button>
            )}
          </div>
        </div>
      ))}

      {totalPaginas > 1 && (
        <div className="paginacao">
          <button disabled={paginaAtual === 1} onClick={() => carregarQuestoesErros(paginaAtual - 1)}>Anterior</button>
          <span>Página {paginaAtual} de {totalPaginas}</span>
          <button disabled={paginaAtual === totalPaginas} onClick={() => carregarQuestoesErros(paginaAtual + 1)}>Próxima</button>
        </div>
      )}
    </div>
  );
}

export default CadernoErrosPage;