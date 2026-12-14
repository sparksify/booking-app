import AppScreen from '@/components/shell/AppScreen';
import Icon from '@/components/shell/icons';
import type { BusinessPulse } from '@/lib/data/types';

interface Props {
  business: BusinessPulse;
  perms?: Record<string, boolean> | null;
  navOrder?: string[] | null;
  platformLogo?: string | null;
}

export default function BusinessScreen({ business, perms, navOrder, platformLogo }: Props) {
  return (
    <AppScreen
      title={business.name}
      subtitle={business.line}
      activeHref={business.href}
      back={{ href: '/dashboard/hub', label: 'Home' }}
      perms={perms}
      navOrder={navOrder}
      platformLogo={platformLogo}
    >
      <div className="kx-card kx-blank">
        <span className="kx-blank-icon"><Icon name="business" size={30} /></span>
        <h2>{business.reason || 'No data yet'}</h2>
        <p>{business.name} is not connected to KANSO yet. When it is, its pulse, health and anything that needs you will show up here.</p>
      </div>
    </AppScreen>
  );
}
