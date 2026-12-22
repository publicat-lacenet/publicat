import { getTutorialAccess } from '@/lib/tutorial-access';
import LlistesClient from './LlistesClient';

export default async function LlistesPage() {
  const access = await getTutorialAccess('llistes');
  return <LlistesClient tutorialRole={access.status === 200 ? access.role : null} />;
}
