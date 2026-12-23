import './routes/compte';
import './routes/admin';
import './routes/referentiels';
import './routes/personnes';
import './routes/rapports'; // avant edt : /edt/export/:format précède /edt/:id
import './routes/edt';
import './routes/absences';
import './routes/absences-enseignants';
import './routes/discipline';
import './routes/examens';
import './routes/pfe';
import './routes/documents';
import './routes/portail';
export { app, ROUTES } from './noyau/api';
export { envoyerCourriels } from './noyau/notifications';
