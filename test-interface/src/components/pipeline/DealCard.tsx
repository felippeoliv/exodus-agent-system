import type { Deal, Contact } from '../../types';
import './DealCard.css';

interface Props {
  deal: Deal;
  contact?: Contact;
}

export default function DealCard({ deal, contact }: Props) {
  function formatDate(dateString: string) {
    const date = new Date(dateString);
    return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  }

  function getQualificationClass() {
    switch (deal.qualification_status) {
      case 'qualified':
        return 'qualified';
      case 'disqualified':
        return 'disqualified';
      default:
        return 'pending';
    }
  }

  return (
    <div className="deal-card">
      <div className="deal-contact">
        {contact?.name || contact?.phone || 'Unknown Contact'}
      </div>

      {contact?.phone && (
        <div className="deal-phone">{contact.phone}</div>
      )}

      {deal.qualification_summary && (
        <div className="deal-summary">{deal.qualification_summary}</div>
      )}

      <div className="deal-meta">
        <span className={`deal-status ${getQualificationClass()}`}>
          {deal.qualification_status}
        </span>
        <span className="deal-date">{formatDate(deal.created_at)}</span>
      </div>
    </div>
  );
}
