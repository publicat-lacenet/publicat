import { getTutorialAccess } from '@/lib/tutorial-access';
import ContingutClient from './ContingutClient';
import { videoExpirationEnabled } from '@/lib/video-expiration';

export default async function ContingutPage() {
  const access = await getTutorialAccess('contingut');
  return <ContingutClient tutorialRole={access.status === 200 ? access.role : null}
    expirationEnabled={videoExpirationEnabled()} />;
}
