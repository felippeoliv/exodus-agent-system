import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Agent, Contact, Deal, Pipeline, Stage } from '../types';
import PipelineBoard from './pipeline/PipelineBoard';
import StatsCards from './pipeline/StatsCards';
import './PipelineView.css';

export default function PipelineView() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [contacts, setContacts] = useState<Map<string, Contact>>(new Map());
  const [loading, setLoading] = useState(true);
  const [selectedAgent, setSelectedAgent] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      await Promise.all([
        loadAgents(),
        loadPipelines(),
        loadDeals(),
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function loadAgents() {
    const { data, error } = await supabase
      .from('agents')
      .select('*')
      .eq('status', 'active')
      .order('name');

    if (error) throw error;
    setAgents(data || []);
  }

  async function loadPipelines() {
    const { data: pipelinesData, error: pipelinesError } = await supabase
      .from('pipelines')
      .select('*')
      .order('created_at');

    if (pipelinesError) throw pipelinesError;
    setPipelines(pipelinesData || []);

    if (pipelinesData && pipelinesData.length > 0) {
      // Load stages for all pipelines
      const { data: stagesData, error: stagesError } = await supabase
        .from('stages')
        .select('*')
        .in('pipeline_id', pipelinesData.map((p) => p.id))
        .order('sort_order');

      if (stagesError) throw stagesError;
      setStages(stagesData || []);
    }
  }

  async function loadDeals() {
    const { data, error } = await supabase
      .from('deals')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    setDeals(data || []);

    // Load contacts for deals
    if (data && data.length > 0) {
      const contactIds = [...new Set(data.map((d) => d.contact_id))];
      const { data: contactsData, error: contactsError } = await supabase
        .from('contacts')
        .select('*')
        .in('id', contactIds);

      if (contactsError) throw contactsError;

      const contactsMap = new Map();
      contactsData?.forEach((contact) => {
        contactsMap.set(contact.id, contact);
      });
      setContacts(contactsMap);
    }
  }

  const filteredDeals = deals.filter((deal) => {
    if (selectedAgent && deal.agent_id !== selectedAgent) return false;
    if (statusFilter && deal.status !== statusFilter) return false;
    return true;
  });

  const stats = {
    total: filteredDeals.length,
    open: filteredDeals.filter((d) => d.status === 'open').length,
    qualified: filteredDeals.filter((d) => d.qualification_status === 'qualified').length,
    conversionRate: filteredDeals.length > 0
      ? Math.round(
        (filteredDeals.filter((d) => d.status === 'won').length / filteredDeals.length) * 100,
      )
      : 0,
  };

  if (loading) {
    return (
      <div className='loading'>
        <div className='spinner'></div>
        <p>Loading pipeline...</p>
      </div>
    );
  }

  return (
    <div className='pipeline-view'>
      <div className='pipeline-header'>
        <h2>📊 CRM Pipeline Dashboard</h2>
        <div className='pipeline-filters'>
          <select
            value={selectedAgent}
            onChange={(e) => setSelectedAgent(e.target.value)}
          >
            <option value=''>All Agents</option>
            {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value=''>All Statuses</option>
            <option value='open'>Open</option>
            <option value='won'>Won</option>
            <option value='lost'>Lost</option>
          </select>
        </div>
      </div>

      <StatsCards stats={stats} />

      {pipelines.map((pipeline) => (
        <PipelineBoard
          key={pipeline.id}
          pipeline={pipeline}
          stages={stages.filter((s) => s.pipeline_id === pipeline.id)}
          deals={filteredDeals.filter((d) => d.pipeline_id === pipeline.id)}
          contacts={contacts}
        />
      ))}

      {pipelines.length === 0 && (
        <div className='empty-state'>
          <div className='empty-state-icon'>📊</div>
          <p>No pipelines configured yet</p>
        </div>
      )}
    </div>
  );
}
