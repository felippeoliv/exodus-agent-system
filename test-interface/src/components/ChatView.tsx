import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Agent, Contact, Message, Session } from '../types';
import ContactSidebar from './chat/ContactSidebar';
import ChatArea from './chat/ChatArea';
import AddContactModal from './chat/AddContactModal';
import './ChatView.css';

export default function ChatView() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<string>('');
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddContact, setShowAddContact] = useState(false);

  // Load agents on mount
  useEffect(() => {
    loadAgents();
  }, []);

  // Load contacts when agent changes
  useEffect(() => {
    if (selectedAgent) {
      loadContacts();
    }
  }, [selectedAgent]);

  // Load messages when contact changes
  useEffect(() => {
    if (selectedContact && selectedAgent) {
      loadSession();
    }
  }, [selectedContact, selectedAgent]);

  async function loadAgents() {
    try {
      const { data, error } = await supabase
        .from('agents')
        .select('*')
        .eq('status', 'active')
        .order('name');

      if (error) throw error;
      setAgents(data || []);

      if (data && data.length > 0) {
        setSelectedAgent(data[0].id);
      }
    } catch (error) {
      console.error('Error loading agents:', error);
    } finally {
      setLoading(false);
    }
  }

  async function loadContacts() {
    try {
      const { data: agentData } = await supabase
        .from('agents')
        .select('business_id')
        .eq('id', selectedAgent)
        .single();

      if (!agentData) return;

      const { data, error } = await supabase
        .from('contacts')
        .select('*')
        .eq('business_id', agentData.business_id)
        .eq('status', 'active')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setContacts(data || []);
    } catch (error) {
      console.error('Error loading contacts:', error);
    }
  }

  async function loadSession() {
    if (!selectedContact || !selectedAgent) return;

    try {
      // Check for active session
      const { data: sessionData, error: sessionError } = await supabase
        .from('sessions')
        .select('*')
        .eq('contact_id', selectedContact.id)
        .eq('agent_id', selectedAgent)
        .eq('status', 'active')
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (sessionError && sessionError.code !== 'PGRST116') throw sessionError;

      setActiveSession(sessionData);

      // Load messages for this session if exists
      if (sessionData) {
        loadMessages(sessionData.id);
      } else {
        setMessages([]);
      }
    } catch (error) {
      console.error('Error loading session:', error);
    }
  }

  async function loadMessages(sessionId: string) {
    try {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setMessages(data || []);
    } catch (error) {
      console.error('Error loading messages:', error);
    }
  }

  async function handleSendMessage(content: string) {
    if (!selectedContact || !selectedAgent) return;

    try {
      // Get agent and integration details
      const { data: agentData } = await supabase
        .from('agents')
        .select('business_id')
        .eq('id', selectedAgent)
        .single();

      if (!agentData) throw new Error('Agent not found');

      // Get active WhatsApp integration
      const { data: integrationData } = await supabase
        .from('integrations')
        .select('id')
        .eq('business_id', agentData.business_id)
        .eq('provider_type', 'whatsapp')
        .eq('status', 'active')
        .limit(1)
        .single();

      if (!integrationData) throw new Error('No active integration');

      // Create or get session
      let session = activeSession;
      if (!session) {
        const { data: newSession, error: sessionError } = await supabase
          .from('sessions')
          .insert({
            business_id: agentData.business_id,
            contact_id: selectedContact.id,
            agent_id: selectedAgent,
            integration_id: integrationData.id,
            status: 'active',
          })
          .select()
          .single();

        if (sessionError) throw sessionError;
        session = newSession;
        setActiveSession(newSession);
      }

      // Insert user message
      const { data: userMessage, error: messageError } = await supabase
        .from('messages')
        .insert({
          session_id: session!.id,
          business_id: agentData.business_id,
          contact_id: selectedContact.id,
          agent_id: selectedAgent,
          integration_id: integrationData.id,
          direction: 'incoming',
          type: 'text',
          content: content,
        })
        .select()
        .single();

      if (messageError) throw messageError;

      // Add message to state
      setMessages((prev) => [...prev, userMessage]);

      // Call process-message edge function
      const { error: functionError } = await supabase.functions.invoke('process-message', {
        body: {
          sessionId: session!.id,
          businessId: agentData.business_id,
          contactId: selectedContact.id,
          agentId: selectedAgent,
          integrationId: integrationData.id,
          message: {
            type: 'text',
            content: content,
          },
        },
      });

      if (functionError) {
        console.error('Error processing message:', functionError);
        return;
      }

      // Reload messages to get agent response
      setTimeout(() => loadMessages(session!.id), 1000);
    } catch (error) {
      console.error('Error sending message:', error);
      alert('Error sending message. Check console for details.');
    }
  }

  async function handleAddContact(name: string, phone: string, email?: string) {
    try {
      const { data: agentData } = await supabase
        .from('agents')
        .select('business_id')
        .eq('id', selectedAgent)
        .single();

      if (!agentData) throw new Error('Agent not found');

      const { data, error } = await supabase
        .from('contacts')
        .insert({
          business_id: agentData.business_id,
          name,
          phone,
          email,
          status: 'active',
        })
        .select()
        .single();

      if (error) throw error;

      setContacts((prev) => [data, ...prev]);
      setSelectedContact(data);
      setShowAddContact(false);
    } catch (error) {
      console.error('Error adding contact:', error);
      alert('Error adding contact. Check console for details.');
    }
  }

  if (loading) {
    return (
      <div className='loading'>
        <div className='spinner'></div>
        <p>Loading agents...</p>
      </div>
    );
  }

  return (
    <>
      <div className='chat-container'>
        <ContactSidebar
          agents={agents}
          contacts={contacts}
          selectedAgent={selectedAgent}
          selectedContact={selectedContact}
          onSelectAgent={setSelectedAgent}
          onSelectContact={setSelectedContact}
          onAddContact={() => setShowAddContact(true)}
        />

        <ChatArea
          contact={selectedContact}
          session={activeSession}
          messages={messages}
          onSendMessage={handleSendMessage}
        />
      </div>

      {showAddContact && (
        <AddContactModal
          onClose={() => setShowAddContact(false)}
          onSubmit={handleAddContact}
        />
      )}
    </>
  );
}
