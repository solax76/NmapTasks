import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Form } from 'react-bootstrap';
import { useQueryClient } from '@tanstack/react-query';
import { IconRadar2 } from '@tabler/icons-react';
import { api } from '../api/client';
import { useT } from '../i18n';
import { NmapCredit } from '../components/NmapCredit';
import { LanguageSelect } from '../components/LanguageSelect';
import { APP_NAME } from '../appInfo';

export function LoginPage() {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { t } = useT();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const me = await api<{ username: string }>('/auth/login', { body: { username, password } });
      qc.setQueryData(['me'], me);
      navigate('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="d-flex flex-column min-vh-100 align-items-center justify-content-center bg-body-tertiary p-3">
      <Card className="shadow-sm" style={{ width: 380 }}>
        <Card.Body as="form" onSubmit={submit} className="p-4">
          <div className="d-flex justify-content-between align-items-center mb-1">
            <h3 className="d-flex align-items-center gap-2 mb-0 text-primary">
              <IconRadar2 size={30} /> {APP_NAME}
            </h3>
            <LanguageSelect width={110} />
          </div>
          <p className="text-body-secondary mb-4">{t('login.subtitle')}</p>
          {error && <Alert variant="danger">{error}</Alert>}
          <Form.Group className="mb-3" controlId="username">
            <Form.Label>{t('login.username')}</Form.Label>
            <Form.Control value={username} onChange={(e) => setUsername(e.currentTarget.value)} required autoComplete="username" />
          </Form.Group>
          <Form.Group className="mb-4" controlId="password">
            <Form.Label>{t('login.password')}</Form.Label>
            <Form.Control type="password" value={password} onChange={(e) => setPassword(e.currentTarget.value)} required autoFocus autoComplete="current-password" />
          </Form.Group>
          <Button type="submit" className="w-100" disabled={loading}>{t('login.submit')}</Button>
        </Card.Body>
      </Card>
      <NmapCredit className="mt-3 text-center" />
    </div>
  );
}
