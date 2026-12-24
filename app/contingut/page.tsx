import { getTutorialAccess } from '@/lib/tutorial-access';
import ContingutClient from './ContingutClient';

export default async function ContingutPage() {
  const access = await getTutorialAccess('contingut');
  return <ContingutClient tutorialRole={access.status === 200 ? access.role : null} />;
}
