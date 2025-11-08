import { useState } from 'react';
import { BarChart3, MessageSquare } from 'lucide-react';
import ChatView from './components/ChatView';
import PipelineView from './components/PipelineView';
import './App.css';

type View = 'chat' | 'pipeline';

function App() {
  const [currentView, setCurrentView] = useState<View>('chat');

  return (
    <div className='app'>
      <nav className='navbar'>
        <h1>🚀 Exodus Agent System</h1>
        <div className='nav-tabs'>
          <button
            className={`nav-tab ${currentView === 'chat' ? 'active' : ''}`}
            onClick={() => setCurrentView('chat')}
          >
            <MessageSquare size={18} />
            Chat Simulator
          </button>
          <button
            className={`nav-tab ${currentView === 'pipeline' ? 'active' : ''}`}
            onClick={() => setCurrentView('pipeline')}
          >
            <BarChart3 size={18} />
            Pipeline Dashboard
          </button>
        </div>
      </nav>

      <main className='container'>
        {currentView === 'chat' && <ChatView />}
        {currentView === 'pipeline' && <PipelineView />}
      </main>
    </div>
  );
}

export default App;
