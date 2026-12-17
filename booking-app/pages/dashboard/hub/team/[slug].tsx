import AgentPage from '@/components/command/AgentPage';
import type { CommandSnapshot } from '@/components/command/types';
import { commandPageProps } from '@/lib/command/page.mjs';
import type { GetServerSideProps } from 'next';

interface Props {
  snapshot: CommandSnapshot;
  slug: string;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

export default function AgentRoute({ snapshot, slug, perms, navOrder, platformLogo }: Props) {
  const agent = snapshot.agents.find(item => item.id === slug);
  if (!agent) return null;
  return <AgentPage snapshot={snapshot} agent={agent} perms={perms} navOrder={navOrder} platformLogo={platformLogo} />;
}

AgentRoute.largeTitle = true;

export const getServerSideProps: GetServerSideProps<Props> = async context => {
  const gate = await commandPageProps(context, '/dashboard/hub/team') as { props: Props } | { redirect: { destination: string; permanent: boolean } };
  if (!('props' in gate)) return gate;
  const slug = String(context.params?.slug || '');
  const snapshot = gate.props.snapshot;
  if (!snapshot.agents.some(agent => agent.id === slug)) return { notFound: true };
  return { props: { ...gate.props, slug } };
};
