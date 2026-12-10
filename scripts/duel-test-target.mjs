// Hosted fixture writes are pinned to the isolated validation project.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

const validationRef = 'phhcivdjmseoelsjsfzl';
export const hosted = process.env.MOTIONLEAGUE_HOSTED_DUEL === '1';
export const url = hosted ? 'https://' + validationRef + '.supabase.co' :
  process.env.MOTIONLEAGUE_TEST_URL ?? 'http://127.0.0.1:54321';
export const preview = 'https://motionleague-duel-validation.motionleague.workers.dev';
export const storageKey = 'sb-' + new URL(url).hostname.split('.')[0] + '-auth-token';
export const key = process.env.MOTIONLEAGUE_TEST_PUBLISHABLE_KEY;
assert.ok(key);
if (!hosted) assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname));

export function admin(sql) {
  if (hosted) {
    return execFileSync('npx', ['--offline', 'supabase@3.6.0', 'db', 'query', '--remote=' + validationRef, '--yes', sql],
      {stdio: ['ignore', 'pipe', 'pipe']});
  } else {
    return execFileSync('docker', ['exec','-i','supabase_db_motionleague-local','psql','-Xq','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],
      {input: sql, stdio: ['pipe', 'pipe', 'pipe']});
  }
}

// Optional admin-provisioned fixtures keep the isolated anonymous abuse controls in place.
export async function fixtureSession(client, ids) {
  const adminKey = process.env.MOTIONLEAGUE_TEST_ADMIN_KEY;
  if (adminKey) {
    assert.ok(hosted, 'Admin test fixtures are pinned to the isolated hosted project');
    const provisioner = createClient(url,adminKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const email = randomUUID()+'@example.invalid';
    const password = randomUUID()+'A3!';
    const created = await provisioner.auth.admin.createUser({email,password,email_confirm:true});
    if (created.error) throw created.error;
    ids.push(created.data.user.id);
    const signed = await client.auth.signInWithPassword({email,password});
    if (signed.error) throw signed.error;
    return signed.data;
  }
  const signed = await client.auth.signInAnonymously();
  if (signed.error) throw signed.error;
  ids.push(signed.data.user.id);
  return signed.data;
}
