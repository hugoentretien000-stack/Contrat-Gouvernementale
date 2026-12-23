#!/usr/bin/env node
// Lance tout le projet sur cette machine avec Docker.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { configurer } from './configurer.mjs';

if (!existsSync('.env')) await configurer(process.cwd(), { silencieux: true });
execFileSync('docker', ['compose', 'up', '-d', '--build', '--wait', 'web', 'travailleur'], { stdio: 'inherit' });
console.log(`\nSite prêt : http://localhost:${process.env.PORT_LOCAL ?? 3000}
Premier lancement ? Crée ton compte :  docker compose exec travailleur npm run compte`);
