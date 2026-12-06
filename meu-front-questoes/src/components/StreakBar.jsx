import { useState, useEffect, useContext } from 'react';
import { useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { API_URL } from '../config/api';
import './StreakBar.css';

function StreakBar() {
  const { token } = useContext(AuthContext);
  const [streakData, setStreakData] = useState({
    streak: 0,
    questoes_hoje: 0,
    meta_diaria: 20
  });
  const location = useLocation();

  useEffect(() => {
    if (token) {
      fetchStreakData();
    }
  }, [token, location]); // Recarrega a cada mudança de rota

  const fetchStreakData = async () => {
    try {
      const res = await fetch(`${API_URL}/api/usuario/streak`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setStreakData(data);
      }
    } catch (err) {
      // Falha silenciosa para não poluir a UI
      console.error('Erro ao buscar dados de streak:', err);
    }
  };

  if (!token) {
    return null; // Não mostra nada se não estiver logado
  }

  const progresso = streakData.meta_diaria > 0 ? (streakData.questoes_hoje / streakData.meta_diaria) * 100 : 0;

  return (
    <div className="streak-bar">
      <div className="streak-item" title={`${streakData.streak} dias de ofensiva!`}>
        <span className="streak-icon">🔥</span>
        <span className="streak-count">{streakData.streak}</span>
      </div>
      <div className="daily-goal-item" title={`Meta diária: ${streakData.questoes_hoje} de ${streakData.meta_diaria} questões`}>
        <span className="daily-goal-text">{streakData.questoes_hoje} / {streakData.meta_diaria}</span>
        <div className="progress-bar-container">
          <div className="progress-bar" style={{ width: `${Math.min(progresso, 100)}%` }}></div>
        </div>
      </div>
    </div>
  );
}

export default StreakBar;
