import 'dotenv/config';
import env from '../config/env.js';
import { configureB2Cors } from '../services/b2Service.js';

await configureB2Cors(env.corsOrigins);
console.log(`Configured Backblaze B2 CORS for ${env.b2.bucket}`);
