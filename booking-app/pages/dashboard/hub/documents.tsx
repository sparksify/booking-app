import DocumentsScreen from '@/components/command/DocumentsScreen';
import type { CommandSnapshot } from '@/components/command/types';
import { commandPageProps } from '@/lib/command/page.mjs';
import type { GetServerSideProps } from 'next';

interface Props {
  snapshot: CommandSnapshot;
  perms: Record<string, boolean>;
  navOrder: string[] | null;
  platformLogo: string | null;
}

export default function DocumentsRoute(props: Props) {
  return <DocumentsScreen {...props} />;
}

DocumentsRoute.largeTitle = true;

export const getServerSideProps: GetServerSideProps<Props> = context =>
  commandPageProps(context, '/dashboard/hub/documents') as ReturnType<GetServerSideProps<Props>>;
