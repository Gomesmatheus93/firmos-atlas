import { useAuth, useTenant } from '@/lib/auth';
import { greeting } from '@/lib/utils';
import { PageHeader } from '@/components/layout/page-header';

export default function DashboardPage() {
  const { user } = useAuth();
  const t = useTenant();
  return <PageHeader title={`${greeting()}, ${user?.name.split(' ')[0]} 👋`} description={t.vertical.labels.dashboardSubtitle} />;
}
