import { Plus, Users } from 'lucide-react';
import type { Agent, Contact } from '../../types';
import './ContactSidebar.css';

interface Props {
  agents: Agent[];
  contacts: Contact[];
  selectedAgent: string;
  selectedContact: Contact | null;
  onSelectAgent: (agentId: string) => void;
  onSelectContact: (contact: Contact) => void;
  onAddContact: () => void;
}

export default function ContactSidebar({
  agents,
  contacts,
  selectedAgent,
  selectedContact,
  onSelectAgent,
  onSelectContact,
  onAddContact,
}: Props) {
  return (
    <div className='sidebar'>
      <div className='sidebar-header'>
        <h3>Select Agent</h3>
        <select
          className='agent-selector'
          value={selectedAgent}
          onChange={(e) => onSelectAgent(e.target.value)}
        >
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
            </option>
          ))}
        </select>
      </div>

      <div className='contacts-list'>
        {contacts.length === 0
          ? (
            <div className='empty-state'>
              <div className='empty-state-icon'>
                <Users size={48} />
              </div>
              <p>No contacts yet</p>
            </div>
          )
          : (
            contacts.map((contact) => (
              <div
                key={contact.id}
                className={`contact-item ${selectedContact?.id === contact.id ? 'active' : ''}`}
                onClick={() => onSelectContact(contact)}
              >
                <div className='contact-name'>{contact.name || 'Unnamed Contact'}</div>
                <div className='contact-phone'>{contact.phone}</div>
              </div>
            ))
          )}
      </div>

      <button className='add-contact-btn' onClick={onAddContact}>
        <Plus size={18} />
        New Contact
      </button>
    </div>
  );
}
