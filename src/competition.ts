import {createClient} from '@supabase/supabase-js';

const env = import.meta.env;
const url = env.VITE_SUPABASE_URL?.trim();
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
export const SQUAT_CATEGORY = 'fitness-squat-standard-45s-solo-v1';
export const competition = url && (key?.startsWith('sb_publishable_') || isAnonJwt(key))
  ? createClient(url, key!) : null;

function isAnonJwt(value?: string) {
  try {
    const payload = value?.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    return !!payload && JSON.parse(atob(payload)).role === 'anon';
  } catch { return false; }
}

export type Category = {id: string; label: string; version: number; kind: 'rep' | 'slot'};
export type Standing = {position: number; public_id: string; display_name: string; score: number};
export type OnlineResult = {session_id: string; rules_id: string; score: number;
  state: 'confirmed' | 'cancelled' | 'unranked'; completed_at: string};
type StartReply = {session_id: string; start_at: string; server_time: string; state: string};
type Claim = {start: number; end: number};

let identityRequest: Promise<string> | undefined;
export function playerIdentity() {
  if (!competition) return Promise.reject(Error('Online service unavailable'));
  const client = competition;
  identityRequest ??= (async () => {
    const {data, error} = await client.auth.getSession();
    if (error) throw error;
    if (data.session) return data.session.user.id;
    const signed = await client.auth.signInAnonymously();
    if (signed.error) throw signed.error;
    if (!signed.data.user) throw Error('Anonymous identity unavailable');
    return signed.data.user.id;
  })().finally(() => { identityRequest = undefined; });
  return identityRequest;
}

export async function fetchCategories(): Promise<Category[]> {
  if (!competition) return [];
  const {data, error} = await competition.from('competition_rules').select('id,label,version,kind').eq('enabled', true).order('label');
  if (error) throw error;
  return data;
}

export async function saveDisplayName(name: string) {
  await playerIdentity();
  const {error} = await competition!.rpc('set_player_name', {p_name: name});
  if (error) throw error;
}

export async function readPlayer() {
  if (!competition) return null;
  const {data: auth, error: authError} = await competition.auth.getSession();
  if (authError) throw authError;
  if (!auth.session) return null;
  const {data, error} = await competition.from('player_profiles').select('display_name,public_id').maybeSingle();
  if (error) throw error;
  return data;
}

export async function readHistory(): Promise<OnlineResult[]> {
  if (!competition) return [];
  const {data, error} = await competition.from('competition_results').select('session_id,rules_id,score,state,completed_at')
    .order('completed_at', {ascending: false}).limit(10);
  if (error) throw error;
  return data;
}

export async function readBoard(category: string): Promise<Standing[]> {
  const {data, error} = await competition!.rpc('get_leaderboard', {p_rules: category, p_limit: 20});
  if (error) throw error;
  return data;
}

export function watchBoard(category: string, refresh: () => void) {
  const client = competition!;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const queue = () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 220);
  };
  const visibleRefresh = () => { if (!document.hidden) queue(); };
  const channel = client.channel('competition-board:' + category + ':' + crypto.randomUUID())
    .on('postgres_changes', {event: '*', schema: 'public', table: 'competition_bests', filter: 'rules_id=eq.' + category}, queue)
    .subscribe(state => { if (state === 'SUBSCRIBED') queue(); });
  const poll = setInterval(visibleRefresh, 30000);
  document.addEventListener('visibilitychange', visibleRefresh);
  window.addEventListener('online', visibleRefresh);
  return () => {
    clearTimeout(timer);
    clearInterval(poll);
    document.removeEventListener('visibilitychange', visibleRefresh);
    window.removeEventListener('online', visibleRefresh);
    void client.removeChannel(channel);
  };
}

async function readBestBefore(category: string): Promise<number | null> {
  const player = await readPlayer();
  if (!player || !competition) return null;
  const {data,error} = await competition.from('competition_bests').select('score')
    .eq('rules_id',category).eq('public_id',player.public_id).abortSignal(AbortSignal.timeout(1500)).maybeSingle();
  return error ? null : data?.score ?? 0;
}

export class OnlineSolo {
  private requests = Promise.resolve();
  private claims = 0;
  private failed = false;
  private closed = false;
  private finishPayload?: {p_session: string; p_claims: number; p_coverage: number;
    p_max_gap: number; p_cancel: boolean; p_complete: boolean};
  private previous?: {time: number; valid: boolean};
  private covered = 0;
  private gap = 0;
  private lastValid?: number;

  private constructor(readonly id: string, readonly start: number, private category: Category, private duration: number,
    readonly bestBefore: Promise<number | null>) {}

  static async open(category: Category, duration: number) {
    if (!competition) throw Error('Online service unavailable');
    const bestBefore = readBestBefore(category.id).catch(() => null);
    const request = crypto.randomUUID();
    const sent = performance.now();
    const {data: reply, error} = await competition.rpc('start_solo', {p_rules: category.id, p_request: request})
      .abortSignal(AbortSignal.timeout(1800));
    if (error) throw error;
    const data = reply as unknown as StartReply | null;
    if (!data?.session_id) throw Error('Missing start receipt');
    const received = performance.now();
    const start = (sent + received) / 2 + Date.parse(data.start_at) - Date.parse(data.server_time);
    const solo = new OnlineSolo(data.session_id, start, category, duration, bestBefore);
    if (data.state !== 'active' || !Number.isFinite(start) || start < received + 750 || received - sent > 600) {
      if (data.state === 'active') void solo.finish(true, false).catch(() => {});
      throw Error('Online clock sync unavailable');
    }
    return solo;
  }

  observe(time: number, valid: boolean) {
    if (this.closed || time < this.start || time >= this.start + this.duration) return;
    const previous = this.previous;
    const interval = time - (previous?.time ?? this.start);
    if (interval <= 0) return;
    if (previous?.valid && valid && interval <= 150) this.covered += interval;
    this.gap = Math.max(this.gap, time - (this.lastValid ?? this.start));
    if (valid) this.lastValid = time;
    this.previous = {time, valid};
  }

  claim(cycle: Claim, slot?: number, confirmed?: () => void) {
    if (this.closed || (this.category.kind === 'slot') !== (slot !== undefined)) return;
    this.claims++;
    const payload = {p_session: this.id, p_event: crypto.randomUUID(), p_version: this.category.version,
      p_kind: this.category.kind, p_objective: slot ?? this.claims,
      p_start_ms: Math.round(cycle.start - this.start), p_end_ms: Math.round(cycle.end - this.start)};
    this.requests = this.requests.then(async () => {
      if (this.failed) return;
      for (let attempt = 0; attempt < 2; attempt++) {
        const {error} = await competition!.rpc('claim_solo', payload).abortSignal(AbortSignal.timeout(350));
        if (!error) { confirmed?.(); return; }
        if (error.code && error.code !== '20') break;
      }
      this.failed = true;
    }).catch(() => { this.failed = true; });
  }

  connectionLost() {
    this.failed = true;
  }

  async finish(cancel: boolean, complete: boolean) {
    this.closed = true;
    await this.requests;
    if (!cancel) {
      const remaining = this.start + this.duration + 150 - performance.now();
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
    }
    this.finishPayload ??= {
      p_session: this.id, p_claims: this.claims, p_coverage: Math.floor(this.covered / this.duration * 10000),
      p_max_gap: Math.ceil(Math.max(this.gap, this.start + this.duration - (this.previous?.time ?? this.start))),
      p_cancel: cancel, p_complete: complete && !this.failed && !!this.previous?.valid,
    };
    const {data, error} = await competition!.rpc('finish_solo', this.finishPayload).abortSignal(AbortSignal.timeout(3000))
      .single().overrideTypes<OnlineResult, {merge: false}>();
    if (error) throw error;
    if (!data) throw Error('Missing result receipt');
    return data;
  }
}
