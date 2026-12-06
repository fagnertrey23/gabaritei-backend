import { useState, useEffect, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AuthContext } from '../context/AuthContext';
import { API_URL } from '../config/api';

// SVG Icons
const BookIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20v2H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v15H6.5A2.5 2.5 0 0 1 4 14.5Z"/></svg>;
const AlertTriangleIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>;
const FolderIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/></svg>;
const TrashIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>;


function CadernosPage() {
  const { token } = useContext(AuthContext);
  const navigate = useNavigate();
  const [cadernos, setCadernos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [mostrarModal, setMostrarModal] = useState(false);
  const [nomeCaderno, setNomeCaderno] = useState('');
  const [filtros, setFiltros] = useState({ disciplina: '', assunto: '', banca: '', ano: '' });
  const [opcoesFiltro, setOpcoesFiltro] = useState({ disciplinas: [], assuntos: [], bancas: [], anos: [] });

  useEffect(() => {
    carregarCadernos();
    carregarOpcoes();
  }, []);

  const carregarCadernos = async () => {
    try {
      const res = await fetch(`${API_URL}/api/cadernos`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setCadernos(await res.json());
      }
    } catch (err) {
      toast.error('Erro ao carregar cadernos.');
    }
    setCarregando(false);
  };

  const carregarOpcoes = async () => {
    try {
      const res = await fetch(`${API_URL}/api/opcoes-filtro`);
      if (res.ok) {
        const data = await res.json();
        setOpcoesFiltro(data);
      }
    } catch (err) {}
  };

  const criarCaderno = async (e) => {
    e.preventDefault();
    if (!nomeCaderno.trim()) return toast.error('Dê um nome ao caderno.');

    try {
      const res = await fetch(`${API_URL}/api/cadernos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ nome: nomeCaderno, filtros })
      });
      if (res.ok) {
        toast.success('Caderno criado com sucesso!');
        setMostrarModal(false);
        setNomeCaderno('');
        carregarCadernos();
      } else {
        toast.error('Erro ao criar caderno.');
      }
    } catch (err) {
      toast.error('Erro ao criar caderno.');
    }
  };

  const deletarCaderno = async (id) => {
    if (!window.confirm('Tem certeza que deseja deletar este caderno?')) return;
    try {
      const res = await fetch(`${API_URL}/api/cadernos/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        toast.success('Caderno deletado.');
        carregarCadernos();
      }
    } catch (err) {
      toast.error('Erro ao deletar.');
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h2><BookIcon /> Meus Cadernos</h2>
        <button className="btn-primario" style={{flex: '0 1 auto'}} onClick={() => setMostrarModal(true)}>+ Novo Caderno</button>
      </div>

      {mostrarModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>Criar Novo Caderno</h3>
            <form onSubmit={criarCaderno}>
              <div className="form-group">
                <label>Nome do Caderno</label>
                <input type="text" value={nomeCaderno} onChange={(e) => setNomeCaderno(e.target.value)} 
                  placeholder="Ex: Foco TRT - Constitucional" required />
              </div>
              
              <h4>Filtros (opcional)</h4>
              <div className="filtros-grid" style={{ padding: 0, border: 'none', boxShadow: 'none' }}>
                <div className="form-group">
                  <label>Disciplina</label>
                  <select value={filtros.disciplina} onChange={(e) => setFiltros(prev => ({ ...prev, disciplina: e.target.value }))}>
                    <option value="">Todas</option>
                    {opcoesFiltro.disciplinas?.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Assunto</label>
                  <select value={filtros.assunto} onChange={(e) => setFiltros(prev => ({ ...prev, assunto: e.target.value }))}>
                    <option value="">Todos</option>
                    {filtros.disciplina && opcoesFiltro.assuntosPorDisciplina?.[filtros.disciplina]?.map(a => 
                      <option key={a} value={a}>{a}</option>
                    )}
                  </select>
                </div>
                <div className="form-group">
                  <label>Banca</label>
                  <select value={filtros.banca} onChange={(e) => setFiltros(prev => ({ ...prev, banca: e.target.value }))}>
                    <option value="">Todas</option>
                    {opcoesFiltro.bancas?.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Ano</label>
                  <select value={filtros.ano} onChange={(e) => setFiltros(prev => ({ ...prev, ano: e.target.value }))}>
                    <option value="">Todos</option>
                    {opcoesFiltro.anos?.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
              </div>

              <div className="modal-botoes">
                <button type="button" className="btn-secundario" onClick={() => setMostrarModal(false)}>Cancelar</button>
                <button type="submit" className="btn-primario">Salvar Caderno</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="cadernos-grid">
        <Link to="/cadernos/erros" className="caderno-card caderno-erros">
            <div className="caderno-icone"><AlertTriangleIcon /></div>
            <div>
                <h3>Meus Erros</h3>
                <p>Questões que você já errou</p>
            </div>
        </Link>

        {cadernos.map(caderno => (
          <div key={caderno.id} className="caderno-card">
            <Link to={`/cadernos/${caderno.id}`} className="caderno-link">
              <div className="caderno-icone"><FolderIcon /></div>
              <div>
                <h3>{caderno.nome}</h3>
                <p>{caderno.questoes_respondidas || 0} respondidas • {caderno.acertos || 0} acertos</p>
              </div>
            </Link>
            <button className="btn-deletar-caderno" onClick={(e) => { e.preventDefault(); e.stopPropagation(); deletarCaderno(caderno.id); }} title="Deletar caderno">
              <TrashIcon />
            </button>
          </div>
        ))}
      </div>

      {!carregando && cadernos.length === 0 && (
        <div className="feedback">
          <h3>Nenhum caderno por aqui!</h3>
          <p>Crie seu primeiro caderno de questões para começar a organizar seus estudos.</p>
          <button className="btn-primario" style={{flex: '0 1 auto', marginTop: '1rem'}} onClick={() => setMostrarModal(true)}>+ Criar Caderno</button>
        </div>
      )}
    </div>
  );
}

export default CadernosPage;
