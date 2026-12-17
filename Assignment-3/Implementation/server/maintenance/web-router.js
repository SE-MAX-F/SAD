import { fileURLToPath } from 'node:url';
import express from 'express';

const pages = fileURLToPath(new URL('./web/', import.meta.url));
const sharedStylesRoot = fileURLToPath(new URL(
  '../../../../Assignment-2/Prototypes/high-fi/src/assets/',
  import.meta.url,
));

export function createMaintenanceWebRouter() {
  const router = express.Router();
  router.get('/hifi.css', (_request, response) => response.sendFile('hifi.css', { root: sharedStylesRoot }));
  router.use(express.static(pages));
  return router;
}
