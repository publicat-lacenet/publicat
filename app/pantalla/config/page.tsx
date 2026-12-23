import { getTutorialAccess } from '@/lib/tutorial-access';
import VisorConfigClient from './VisorConfigClient';

export default async function PantallaConfigPage() {
    const access = await getTutorialAccess('visor');
    return <VisorConfigClient tutorialRole={access.status === 200 ? access.role : null} />;
}
