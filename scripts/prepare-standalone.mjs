import { cpSync } from 'node:fs';
cpSync('public','.next/standalone/public',{recursive:true});
cpSync('.next/static','.next/standalone/.next/static',{recursive:true});
console.log('Standalone app prepared with static assets.');
