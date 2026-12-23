/** npm run db:restore -- <dossier de sauvegarde> : DATABASE_URL doit désigner une base vide. */
import { restaurer } from './sauvegarde-outils';
if (!process.argv[2]) { console.error('Usage : npm run db:restore -- sauvegardes/<date>'); process.exit(1); }
console.log('Restauration terminée :', await restaurer(process.argv[2], process.env.DATABASE_URL!, process.env.DOSSIER_FICHIERS || '.donnees/fichiers'));
