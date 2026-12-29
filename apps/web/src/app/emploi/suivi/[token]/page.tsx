import type { Metadata } from 'next';
import { EmploiSubnav } from '@/components/emploi/emploi-subnav';
import { ApplicationTrackingView } from '@/components/emploi/application-tracking-view';

export const metadata: Metadata = {
  title: 'Suivi de candidature',
  robots: { index: false, follow: false },
};

export default async function EmploiSuiviPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  return (
    <>
      <EmploiSubnav />
      <ApplicationTrackingView token={token} />
    </>
  );
}
