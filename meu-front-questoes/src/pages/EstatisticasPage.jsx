import { useState, useEffect, useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import { API_URL } from '../config/api';
import toast from 'react-hot-toast';
import {
  ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend
} from 'recharts';

// Cores para os gráficos
const COLORS = ['#4CAF50', '#F44336', '#FFC107', '#2196F3'];

// Dados mock para a evolução semanal (a ser substituído por dados da API)
const weeklyEvolutionData = [
    { name: 'Semana 1', aproveitamento: 65 },
    { name: 'Semana 2', aproveitamento: 70 },
    { name: 'Semana 3', aproveitamento: 68 },
    { name: 'Semana 4', aproveitamento: 75 },
];

const EstatisticasPage = () => {
  const { token, logout } = useContext(AuthContext);
  const [stats, setStats] = useState({
    totalRespostas: 0,
    totalAcertos: 0,
    totalErros: 0,
    aproveitamento: 0,
    acertosPorDisciplina: {},
    mediaGlobal: 62, // Mock: Média global de exemplo
  });
  const [periodo, setPeriodo] = useState('total');
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      setCarregando(true);
      try {
        const response = await fetch(`${API_URL}/api/estatisticas?periodo=${periodo}`, {
          headers: { 'Authorization': `Bearer ${token}` },
        });

        if (response.status === 401 || response.status === 403) {
          toast.error("Sua sessão expirou. Faça login novamente.");
          logout();
          return;
        }

        if (!response.ok) throw new Error('Falha ao buscar estatísticas.');

        const data = await response.json();
        setStats(prevStats => ({ ...prevStats, ...data }));

      } catch (error) {
        toast.error(error.message || "Erro ao carregar estatísticas.");
      } finally {
        setCarregando(false);
      }
    };

    if (token) {
      fetchStats();
    }
  }, [token, logout, periodo]);

  const pieData = [
    { name: 'Acertos', value: stats.totalAcertos },
    { name: 'Erros', value: stats.totalErros },
  ];

  if (carregando) {
    return <div className="feedback">Carregando estatísticas...</div>;
  }

  return (
    <div className="estatisticas-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
        <h1>Minhas Estatísticas 📊</h1>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <label htmlFor="periodo-select" style={{ fontWeight: 500 }}>Filtro:</label>
          <select
            id="periodo-select"
            value={periodo}
            onChange={(e) => setPeriodo(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--input)', background: 'var(--background)', color: 'var(--foreground)' }}
          >
            <option value="total">Desde o início</option>
            <option value="semana">Esta semana</option>
            <option value="mes">Este mês</option>
          </select>
        </div>
      </div>

      <div className="grid-estatisticas" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))' }}>
         <div className="card-stat">
            <h3>Aproveitamento Geral</h3>
            <ResponsiveContainer width="100%" height={150}>
                <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={60} fill="#8884d8" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                    {pieData.map((entry, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                </Pie>
                <Tooltip />
                </PieChart>
            </ResponsiveContainer>
            <p style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '1.2rem' }}>{stats.aproveitamento.toFixed(2)}%</p>
         </div>

        <div className="card-stat">
          <h3>Média Global do Site</h3>
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <p style={{ fontSize: '2.5rem', fontWeight: 'bold', color: 'var(--primary)', margin: 0 }}>{stats.mediaGlobal.toFixed(1)}%</p>
            <small>Compare seu desempenho com outros usuários.</small>
          </div>
        </div>

        <div className="card-stat">
          <h3>Evolução Semanal</h3>
           <ResponsiveContainer width="100%" height={150}>
                <LineChart data={weeklyEvolutionData} margin={{ top: 5, right: 20, left: -10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="aproveitamento" stroke="#8884d8" />
                </LineChart>
            </ResponsiveContainer>
        </div>
      </div>

      <h2>Desempenho por Disciplina</h2>
      <div className="desempenho-disciplina">
        {Object.keys(stats.acertosPorDisciplina).length > 0 ? (
          <div className="disciplinas-grid">
            {Object.entries(stats.acertosPorDisciplina).map(([disciplina, dados]) => {
              const perc = dados.total > 0 ? ((dados.acertos / dados.total) * 100) : 0;
              return (
                <div key={disciplina} className="card-disciplina">
                  <div className="card-disciplina-header">
                    <h4>{disciplina}</h4>
                    <span className="card-disciplina-perc">{perc.toFixed(1)}%</span>
                  </div>
                  <div className="card-disciplina-stats">
                    <div className="disciplina-stat">
                      <span className="disciplina-stat-label">Total</span>
                      <strong>{dados.total}</strong>
                    </div>
                    <div className="disciplina-stat acerto">
                      <span className="disciplina-stat-label">Acertos</span>
                      <strong>{dados.acertos}</strong>
                    </div>
                    <div className="disciplina-stat erro">
                      <span className="disciplina-stat-label">Erros</span>
                      <strong>{dados.total - dados.acertos}</strong>
                    </div>
                  </div>
                  <div className="barra-aproveitamento">
                    <div className="barra-aproveitamento-fill" style={{ width: `${perc}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="feedback">Nenhuma questão resolvida para o período selecionado.</div>
        )}
      </div>
       {/* Botões de gerenciamento mantidos no final */}
    </div>
  )
};

export default EstatisticasPage;
