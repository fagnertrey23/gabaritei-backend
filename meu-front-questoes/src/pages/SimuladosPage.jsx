import { useState, useEffect, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AuthContext } from '../context/AuthContext';
import { API_URL } from '../config/api';

// SVG Icons
const ClockIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>;
const FileTextIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>;
const CheckCircleIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>;
const XCircleIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>;


function SimuladosPage() {
  const { token } = useContext(AuthContext);
  const navigate = useNavigate();
  const [simulados, setSimulados] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [mostrarModal, setMostrarModal] = useState(false);
  const [formData, setFormData] = useState({
    nome: '',
    total_questoes: 20,
    tempo_limite_segundos: 1800,
    filtros: { disciplina: '', assunto: '', banca: '', ano: '' }
  });
  const [opcoesFiltro, setOpcoesFiltro] = useState({ disciplinas: [], assuntos: [], bancas: [], anos: [] });

  useEffect(() => {
    carregarSimulados();
    carregarOpcoes();
  }, []);

  const carregarSimulados = async () => {
    try {
      const res = await fetch(`${API_URL}/api/simulados`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) setSimulados(await res.json());
    } catch (err) {
      toast.error('Erro ao carregar simulados.');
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

  const criarSimulado = async (e) => {
    e.preventDefault();
    if (formData.total_questoes < 1 || formData.total_questoes > 100) {
      return toast.error('Total de questões deve estar entre 1 e 100.');
    }

    try {
      const res = await fetch(`${API_URL}/api/simulados`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(formData)
      });

      if (res.ok) {
        const simulado = await res.json();
        toast.success('Simulado criado!');
        setMostrarModal(false);
        navigate(`/simulados/${simulado.id}`);
      } else {
        const err = await res.json();
        toast.error(err.erro || 'Erro ao criar simulado.');
      }
    } catch (err) {
      toast.error('Erro ao criar simulado.');
    }
  };

  const formatarTempo = (segundos) => {
    if (!segundos) return 'Sem limite';
    const mins = Math.floor(segundos / 60);
    const secs = segundos % 60;
    return `${mins}m ${secs.toString().padStart(2, '0')}s`;
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h2><ClockIcon /> Simulados</h2>
        <button className="btn-primario" style={{flex: '0 1 auto'}} onClick={() => setMostrarModal(true)}>+ Novo Simulado</button>
      </div>

      {mostrarModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>Criar Novo Simulado</h3>
            <form onSubmit={criarSimulado}>
              <div className="form-group">
                <label>Nome (opcional)</label>
                <input type="text" value={formData.nome} 
                  onChange={(e) => setFormData(prev => ({ ...prev, nome: e.target.value }))}
                  placeholder="Ex: Simulado TRT 2025" />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Total de Questões</label>
                  <input type="number" value={formData.total_questoes} min={1} max={100}
                    onChange={(e) => setFormData(prev => ({ ...prev, total_questoes: parseInt(e.target.value) || 0 }))} />
                </div>
                <div className="form-group">
                  <label>Tempo Limite (em minutos)</label>
                  <input type="number" value={formData.tempo_limite_segundos / 60} min={0}
                    onChange={(e) => setFormData(prev => ({ ...prev, tempo_limite_segundos: (parseInt(e.target.value) || 0) * 60 }))}
                    placeholder="0 = sem limite" />
                </div>
              </div>

              <h4>Filtros (opcional)</h4>
              <div className="filtros-grid" style={{ padding: 0, border: 'none', boxShadow: 'none' }}>
                <div className="form-group">
                  <label>Disciplina</label>
                  <select value={formData.filtros.disciplina} onChange={(e) => setFormData(prev => ({ ...prev, filtros: { ...prev.filtros, disciplina: e.target.value } }))}>
                    <option value="">Aleatória</option>
                    {opcoesFiltro.disciplinas?.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Banca</label>
                  <select value={formData.filtros.banca} onChange={(e) => setFormData(prev => ({ ...prev, filtros: { ...prev.filtros, banca: e.target.value } }))}>
                    <option value="">Todas</option>
                    {opcoesFiltro.bancas?.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Ano</label>
                  <select value={formData.filtros.ano} onChange={(e) => setFormData(prev => ({ ...prev, filtros: { ...prev.filtros, ano: e.target.value } }))}>
                    <option value="">Todos</option>
                    {opcoesFiltro.anos?.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
              </div>

              <div className="modal-botoes">
                <button type="button" className="btn-secundario" onClick={() => setMostrarModal(false)}>Cancelar</button>
                <button type="submit" className="btn-primario">Iniciar Simulado</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="simulados-lista">
        {simulados.map(s => (
          <div key={s.id} className={`simulado-card status-${s.status}`}>
            <div className="simulado-info">
              <h3>{s.nome || 'Simulado Personalizado'}</h3>
              <div className="simulado-stats">
                <span><FileTextIcon /> {s.total_questoes} questões</span>
                <span><ClockIcon /> {formatarTempo(s.tempo_limite_segundos)}</span>
                {s.status === 'finalizado' && <span><CheckCircleIcon style={{stroke: 'var(--success)'}} /> {s.acertos} acertos</span>}
                {s.status === 'finalizado' && <span><XCircleIcon style={{stroke: 'var(--error)'}}/> {s.erros} erros</span>}
              </div>
            </div>
            <div className="simulado-actions">
                <span className={`status-badge ${s.status}`}>
                  {s.status === 'em_andamento' ? 'Em Andamento' : s.status === 'finalizado' ? 'Finalizado' : 'Pausado'}
                </span>
              {s.status !== 'finalizado' ? (
                <button className="btn-primario" onClick={() => navigate(`/simulados/${s.id}`)}>Continuar</button>
              ) : (
                <button className="btn-secundario" onClick={() => navigate(`/simulados/${s.id}`)}>Ver Detalhes</button>
              )}
            </div>
          </div>
        ))}
      </div>

      {!carregando && simulados.length === 0 && (
        <div className="feedback">
            <h3>Nenhum simulado por aqui!</h3>
            <p>Crie seu primeiro simulado para testar seus conhecimentos em condições de prova.</p>
            <button className="btn-primario" style={{flex: '0 1 auto', marginTop: '1rem'}} onClick={() => setMostrarModal(true)}>+ Criar Simulado</button>
        </div>
      )}
    </div>
  );
}

export default SimuladosPage;
