// Local-only isolated runtime for the integration tests. Never uses --remote and never contacts Cloudflare.
// Two fresh local Workers, each with its own migrated local D1 state:
//   TEST_BASE_URL         WRITES_ENABLED=false (the committed default)
//   TEST_WRITES_BASE_URL  WRITES_ENABLED=true
import {spawn, spawnSync} from 'node:child_process';
import {mkdtemp, rm, cp, symlink, readFile, writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {resolve, join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
const root = process.cwd();
const temp = await mkdtemp(join(root,'.integration-'));
const wrangler = resolve('node_modules/wrangler/bin/wrangler.js');
const env = {...process.env, CI:'true', WRANGLER_SEND_METRICS:'false'};
const workers = [];
async function freePort(avoid = 0) {
  for (;;) {
    const server = createServer();
    await new Promise((res,rej)=>{server.once('error',rej);server.listen(0,'127.0.0.1',res);});
    const port = server.address().port;
    await new Promise(res=>server.close(res));
    if (port !== avoid) return port;
  }
}
function migrate(configFile, stateDir) {
  const args = [wrangler,'d1','migrations','apply','DB','--local','--config',configFile,'--persist-to',stateDir];
  if (!args.includes('--local') || args.includes('--remote')) throw new Error('local-only guard');
  const r = spawnSync(process.execPath,args,{cwd:temp,env,input:'y\n',encoding:'utf8',timeout:120000});
  if (r.status !== 0) throw new Error('migrations apply failed: ' + r.stdout + r.stderr);
}
async function startWorker(configFile, stateDir, port) {
  const w = spawn(process.execPath,[wrangler,'dev','--local','--config',configFile,'--ip','127.0.0.1','--port',String(port),'--persist-to',stateDir],{cwd:temp,env,stdio:'inherit'});
  workers.push(w);
  const url = 'http://127.0.0.1:' + port;
  for (let i=0;i<120;i++) {
    if (w.exitCode!==null) break;
    try {if((await fetch(url + '/api/health',{signal:AbortSignal.timeout(1000)})).ok) return url;} catch {}
    await sleep(500);
  }
  throw new Error('Local Worker did not start or D1 health failed: ' + configFile);
}
try {
  for (const name of ['src','public','migrations']) await cp(join(root,name),join(temp,name),{recursive:true});
  await symlink(join(root,'node_modules'),join(temp,'node_modules'),process.platform === 'win32' ? 'junction' : 'dir');
  // Fixed local-only configs: never inherit remote resources or .dev.vars.
  const config = JSON.parse(await readFile(join(root,'wrangler.jsonc'),'utf8'));
  const localConfig = (name, writes) => ({name,main:'src/index.ts',compatibility_date:config.compatibility_date,assets:config.assets,
    d1_databases:[{binding:'DB',database_name:'bookstore-test',database_id:'00000000-0000-0000-0000-000000000001',migrations_dir:'migrations'}],
    vars:{WRITES_ENABLED: writes ? 'true' : 'false'}});
  const cfgDefault = join(temp,'wrangler.json'), cfgWrites = join(temp,'wrangler.writes.json');
  await writeFile(cfgDefault,JSON.stringify(localConfig('bookstore-integration', false)));
  await writeFile(cfgWrites,JSON.stringify(localConfig('bookstore-integration-writes', true)));
  const stateDefault = join(temp,'state-default'), stateWrites = join(temp,'state-writes');
  migrate(cfgDefault, stateDefault);
  migrate(cfgWrites, stateWrites);
  const portA = await freePort();
  const portB = await freePort(portA);
  const urlDefault = await startWorker(cfgDefault, stateDefault, portA);
  const urlWrites = await startWorker(cfgWrites, stateWrites, portB);
  const tests = spawn(process.execPath,[resolve('node_modules/vitest/vitest.mjs'),'run','--config','vitest.integration.config.ts'],{cwd:root,
    env:{...env, TEST_BASE_URL:urlDefault, TEST_WRITES_BASE_URL:urlWrites,
      TEST_CONFIG_DEFAULT:cfgDefault, TEST_CONFIG_WRITES:cfgWrites, TEST_STATE_DEFAULT:stateDefault, TEST_STATE_WRITES:stateWrites},stdio:'inherit'});
  const code=await new Promise((res,rej)=>{tests.once('error',rej);tests.once('exit',res);});
  if(code!==0) process.exitCode=1;
} finally {
  for (const w of workers) if (w.exitCode===null) w.kill();
  await Promise.race([Promise.all(workers.map(w=>w.exitCode!==null?null:new Promise(res=>w.once('exit',res)))),sleep(3000)]);
  await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});
}
