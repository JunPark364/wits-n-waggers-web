import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Create } from './Create';
import { Home } from './Home';
import { Host } from './Host';
import { Play } from './Play';
import { Notice } from './ui';
import './styles.css';

function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const update = () => setPath(location.pathname);
    addEventListener('popstate', update);
    return () => removeEventListener('popstate', update);
  }, []);
  const [page = '', id = ''] = path.split('/').filter(Boolean);
  if (!page) return <Home />;
  if (page === 'new') return <Create />;
  if (page === 'host' && id) return <Host key={id} id={id} />;
  if (page === 'play' && id) return <Play key={id} id={id} />;
  return <Notice title="없는 화면이에요" />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
