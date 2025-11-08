import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import type { Contact, Message, Session } from '../../types';
import './ChatArea.css';

interface Props {
  contact: Contact | null;
  session: Session | null;
  messages: Message[];
  onSendMessage: (content: string) => void;
}

export default function ChatArea({ contact, session, messages, onSendMessage }: Props) {
  const [inputValue, setInputValue] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  function scrollToBottom() {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!inputValue.trim() || !contact) return;

    onSendMessage(inputValue.trim());
    setInputValue('');
  }

  function formatTime(dateString: string) {
    const date = new Date(dateString);
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  return (
    <div className='chat-area'>
      <div className='chat-header'>
        <h3>{contact ? contact.name || contact.phone : 'Select a contact to start'}</h3>
        <div className='chat-session-info'>
          {session
            ? `Session: ${session.id.slice(0, 8)}... (${session.status})`
            : 'No active session'}
        </div>
      </div>

      <div className='messages-container'>
        {messages.length === 0
          ? (
            <div className='empty-state'>
              <div className='empty-state-icon'>
                <MessageSquare size={64} />
              </div>
              <p>No messages yet. Start a conversation!</p>
            </div>
          )
          : (
            <>
              {messages.map((message) => (
                <div key={message.id} className={`message ${message.direction}`}>
                  <div className='message-bubble'>
                    <div className='message-content'>{message.content}</div>
                    <div className='message-time'>{formatTime(message.created_at)}</div>
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </>
          )}
      </div>

      <form className='chat-input' onSubmit={handleSubmit}>
        <input
          type='text'
          placeholder={contact ? 'Type a message...' : 'Select a contact first'}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          disabled={!contact}
        />
        <button type='submit' disabled={!contact || !inputValue.trim()}>
          <Send size={18} />
          Send
        </button>
      </form>
    </div>
  );
}
