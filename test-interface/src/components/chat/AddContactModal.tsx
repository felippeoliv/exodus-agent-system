import { useState } from 'react';
import { X } from 'lucide-react';
import './AddContactModal.css';

interface Props {
  onClose: () => void;
  onSubmit: (name: string, phone: string, email?: string) => void;
}

export default function AddContactModal({ onClose, onSubmit }: Props) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;

    onSubmit(name.trim(), phone.trim(), email.trim() || undefined);
  }

  return (
    <div className='modal-overlay' onClick={onClose}>
      <div className='modal-content' onClick={(e) => e.stopPropagation()}>
        <div className='modal-header'>
          <h2>Add New Contact</h2>
          <button className='close-btn' onClick={onClose}>
            <X size={24} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className='form-group'>
            <label>Name *</label>
            <input
              type='text'
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div className='form-group'>
            <label>Phone (with country code) *</label>
            <input
              type='tel'
              placeholder='+5511999999999'
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </div>

          <div className='form-group'>
            <label>Email (optional)</label>
            <input
              type='email'
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className='modal-actions'>
            <button type='button' className='btn btn-secondary' onClick={onClose}>
              Cancel
            </button>
            <button type='submit' className='btn btn-primary'>
              Create Contact
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
