import { useEffect } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Container, Nav, Navbar, Spinner } from 'react-bootstrap';
import { useQueryClient } from '@tanstack/react-query';
import {
  IconAlertTriangle, IconDashboard, IconHistory, IconListCheck, IconLogout, IconMoon, IconRadar2, IconSettings, IconSun,
} from '@tabler/icons-react';
import { api } from './api/client';
import { useCapabilities, useMe, useRunEvents } from './api/hooks';
import { LoginPage } from './pages/Login';
import { DashboardPage } from './pages/Dashboard';
import { TasksPage } from './pages/Tasks';
import { TaskEditorPage } from './pages/TaskEditor';
import { RunsPage } from './pages/Runs';
import { RunDetailPage } from './pages/RunDetail';
import { SettingsPage } from './pages/Settings';
import { LanguageSelect } from './components/LanguageSelect';
import { NmapCredit } from './components/NmapCredit';
import { useT, type Key } from './i18n';
import { APP_NAME } from './appInfo';
import { useColorScheme } from './ui/hooks';

const NAV: { to: string; label: Key; icon: typeof IconDashboard }[] = [
  { to: '/', label: 'nav.dashboard', icon: IconDashboard },
  { to: '/tasks', label: 'nav.tasks', icon: IconListCheck },
  { to: '/runs', label: 'nav.runs', icon: IconHistory },
  { to: '/settings', label: 'nav.settings', icon: IconSettings },
];

function Shell() {
  const me = useMe();
  const caps = useCapabilities();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t } = useT();
  const { scheme, toggle } = useColorScheme();
  useRunEvents(true);

  const logout = async () => {
    await api('/auth/logout', { body: {} });
    qc.clear();
    navigate('/login');
  };

  return (
    <>
      <Navbar expand="md" bg="primary" data-bs-theme="dark" collapseOnSelect sticky="top">
        <Container fluid>
          <Navbar.Brand as={Link} to="/" className="d-flex align-items-center gap-2">
            <IconRadar2 size={24} /> {APP_NAME}
          </Navbar.Brand>
          <Navbar.Toggle aria-controls="main-nav" />
          <Navbar.Collapse id="main-nav">
            <Nav className="me-auto">
              {NAV.map((n) => (
                <Nav.Link key={n.to} as={NavLink} to={n.to} end={n.to === '/'} eventKey={n.to} className="d-flex align-items-center gap-1">
                  <n.icon size={18} /> {t(n.label)}
                </Nav.Link>
              ))}
            </Nav>
            <div className="d-flex align-items-center gap-2 py-2 py-md-0">
              <span className="text-white-50 small">{me.data?.username}</span>
              {/* the navbar forces data-bs-theme="dark": the select follows the app theme instead */}
              <div data-bs-theme={scheme}>
                <LanguageSelect />
              </div>
              <Button variant="outline-light" size="sm" onClick={toggle} title={t('header.theme')} aria-label={t('header.theme')}>
                {scheme === 'dark' ? <IconSun size={16} /> : <IconMoon size={16} />}
              </Button>
              <Button variant="outline-light" size="sm" onClick={logout} title={t('header.logout')} aria-label={t('header.logout')}>
                <IconLogout size={16} />
              </Button>
            </div>
          </Navbar.Collapse>
        </Container>
      </Navbar>
      <Container fluid="xxl" className="app-main">
        {caps.data && !caps.data.privileged && (
          <Alert variant="warning" className="d-flex gap-2">
            <IconAlertTriangle className="flex-shrink-0" />
            <div>
              <strong>{t('priv.alertTitle')}</strong>
              <div>{t('priv.alertBody', { caps: 'cap_add: [NET_RAW, NET_ADMIN]' })}</div>
            </div>
          </Alert>
        )}
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/tasks/new" element={<TaskEditorPage />} />
          <Route path="/tasks/:id" element={<TaskEditorPage />} />
          <Route path="/runs" element={<RunsPage />} />
          <Route path="/runs/:id" element={<RunDetailPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Container>
      <footer className="border-top py-3 mt-4">
        <Container fluid="xxl">
          <NmapCredit />
        </Container>
      </footer>
    </>
  );
}

export function App() {
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const onExpired = () => {
      qc.removeQueries({ queryKey: ['me'] });
      navigate('/login');
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [qc, navigate]);

  if (location.pathname === '/login') return <LoginPage />;
  if (me.isLoading) {
    return (
      <div className="d-flex vh-100 align-items-center justify-content-center">
        <Spinner animation="border" variant="primary" />
      </div>
    );
  }
  if (me.isError) return <Navigate to="/login" replace />;
  return <Shell />;
}
