import './StatsCards.css';

interface Props {
  stats: {
    total: number;
    open: number;
    qualified: number;
    conversionRate: number;
  };
}

export default function StatsCards({ stats }: Props) {
  return (
    <div className="stats-grid">
      <div className="stat-card">
        <div className="stat-label">Total Deals</div>
        <div className="stat-value">{stats.total}</div>
      </div>
      <div className="stat-card">
        <div className="stat-label">Open Deals</div>
        <div className="stat-value">{stats.open}</div>
      </div>
      <div className="stat-card">
        <div className="stat-label">Qualified</div>
        <div className="stat-value">{stats.qualified}</div>
      </div>
      <div className="stat-card">
        <div className="stat-label">Conversion Rate</div>
        <div className="stat-value">{stats.conversionRate}%</div>
      </div>
    </div>
  );
}
