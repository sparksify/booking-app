import { getServerSession } from 'next-auth/next';
import { authOptions } from '../api/auth/[...nextauth]';
import { prefersHub } from '@/lib/hub/pulse.mjs';

// Phones land on the Hub. Desktop keeps the analytics home screen.
export async function getServerSideProps(context) {
  const session = await getServerSession(context.req, context.res, authOptions);
  if (!session) return { redirect: { destination: '/dashboard/login', permanent: false } };
  const destination = prefersHub(context.req.headers['user-agent']) ? '/dashboard/hub' : '/dashboard/analytics';
  return { redirect: { destination, permanent: false } };
}

export default function DashboardIndex() { return null; }
