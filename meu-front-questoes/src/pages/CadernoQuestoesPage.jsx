import { useState, useEffect, useContext } from 'react';
import { useParams, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AuthContext } from '../context/AuthContext';
import { API_URL } from '../config/api';

const FolderIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/></svg>;

function CadernoQuestoesPage() {
  const { id } = useParams();
  const { token } = useContext(AuthContext);
  const [caderno, setCaderno] = useState(null);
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
    carregarCaderno();
    carregarQuestoes(1);
  }, [id]);

  const carregarCaderno = async () => {
    try {
      const res = await fetch(`${API_URL}/api/cadernos/${id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) setCaderno(await res.json());
    } catch (err) {}
  };

  const carregarQuestoes = async (page = 1) => {
    setCarregando(true);
    try {
      const res = await fetch(`${API_URL}/api/cadernos/${id}/questoes?page=${page}&limit=5`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setQuestoes(data.data || []);
        setTotalQuestoes(data.total || 0);
        setTotalPaginas(data.totalPages || 1);
        setPaginaAtual(page);
        // Reset states for new page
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

        // Informa o backend que uma questão do caderno foi respondida
        await fetch(`${API_URL}/api/cadernos/${id}/responder`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ questaoId, acertou: data.acertou })
        });

        toast[data.acertou ? 'success' : 'error'](data.acertou ? 'Parabéns, você acertou!' : 'Resposta incorreta.');
      }
    } catch (err) {
      toast.error('Erro ao enviar resposta.');
    }
  };

  if (carregando && paginaAtual === 1) {
    return (
      <div className="page-container caderno-questoes-page">
        <Link to="/cadernos" className="btn-voltar">← Voltar para Cadernos</Link>
        <div className="page-header">
            <h2><FolderIcon /> Carregando...</h2>
        </div>
        <div className="skeleton-card">
          <div className="skeleton-linha curta"></div>
          <div className="skeleton-linha longa"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container caderno-questoes-page">
      <Link to="/cadernos" className="btn-voltar">← Voltar para Cadernos</Link>
      <div className="page-header">
        <h2><FolderIcon /> {caderno?.nome || 'Caderno de Questões'}</h2>
        <p className="text-muted">{totalQuestoes} questões neste caderno</p>
      </div>

      {questoes.length === 0 && !carregando && (
        <div className="feedback">
          <h3>Vazio por aqui!</h3>
          <p>Nenhuma questão foi encontrada para os filtros deste caderno.</p>
        </div>
      )}

      {questoes.map((questao, index) => {
        const respondida = questao.ja_respondida;
        const jaAcertou = questao.acertou_anterior;
        
        return (
          <div key={questao.id} className={`card-questao ${respondida ? (jaAcertou ? 'borda-acerto' : 'borda-erro') : ''}`}>
            <div className="card-header">
              <span className="info-tag">Q{(paginaAtual - 1) * 5 + index + 1}</span>
              <span className="info-tag disciplina">{questao.disciplina}</span>
              <span className="info-tag assunto">{questao.assunto}</span>
              <span className="info-tag banca">{questao.banca}</span>
              <span className="info-tag ano">{questao.ano}</span>
              {respondida && (
                <span className={`info-tag ${jaAcertou ? 'tag-acerto' : 'tag-erro'}`}>
                  {jaAcertou ? '✅ Acertou' : '❌ Errou'}
                </span>
              )}
            </div>
            <div className="card-body">
              <p className="enunciado">{questao.enunciado}</p>
              <div className="lista-alternativas">
                {Object.entries(questao.alternativas).map(([letra, texto]) => (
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
        );
      })}

      {totalPaginas > 1 && (
        <div className="paginacao">
          <button className="btn-paginacao" disabled={paginaAtual === 1} onClick={() => carregarQuestoes(paginaAtual - 1)}>Anterior</button>
          <span>Página {paginaAtual} de {totalPaginas}</span>
          <button className="btn-paginacao" disabled={paginaAtual === totalPaginas} onClick={() => carregarQuestoes(paginaAtual + 1)}>Próxima</button>
        </div>
      )}
    </div>
  );
}

export default CadernoQuestoesPage;
