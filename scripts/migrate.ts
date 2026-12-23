import { pool } from '../src/server/db';
import { initialiser } from '../src/server/initialiser';
await initialiser();
console.log('Base à jour : schéma, rôles, permissions et paramètres.');
await pool().end();
