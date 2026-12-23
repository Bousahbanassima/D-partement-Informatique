/** npm run db:backup : à planifier chaque nuit (voir docs/EXPLOITATION.md). Copiez ensuite le dossier hors du serveur. */
import { sauvegarder } from './sauvegarde-outils';
console.log('Sauvegarde terminée :', await sauvegarder(process.env.DATABASE_URL!, process.env.DOSSIER_FICHIERS || '.donnees/fichiers', process.env.DOSSIER_SAUVEGARDES || 'sauvegardes'));
