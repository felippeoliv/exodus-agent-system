import type { Pipeline, Stage, Deal, Contact } from '../../types';
import DealCard from './DealCard';
import './PipelineBoard.css';

interface Props {
  pipeline: Pipeline;
  stages: Stage[];
  deals: Deal[];
  contacts: Map<string, Contact>;
}

export default function PipelineBoard({ pipeline, stages, deals, contacts }: Props) {
  function getDealsForStage(stageId: string) {
    return deals.filter(deal => deal.stage_id === stageId);
  }

  if (stages.length === 0) {
    return null;
  }

  return (
    <div className="pipeline-section">
      <h3 className="pipeline-title">{pipeline.name}</h3>
      {pipeline.description && (
        <p className="pipeline-description">{pipeline.description}</p>
      )}

      <div className="pipeline-board">
        {stages.map(stage => {
          const stageDeals = getDealsForStage(stage.id);

          return (
            <div key={stage.id} className="pipeline-column">
              <div className="column-header">
                <span className="column-title">{stage.name}</span>
                <span className="column-count">{stageDeals.length}</span>
              </div>

              <div className="deals-list">
                {stageDeals.length === 0 ? (
                  <div className="empty-column">No deals</div>
                ) : (
                  stageDeals.map(deal => (
                    <DealCard
                      key={deal.id}
                      deal={deal}
                      contact={contacts.get(deal.contact_id)}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
