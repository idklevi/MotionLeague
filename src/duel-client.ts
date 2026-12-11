import {competition} from './competition';

export const DUEL_VALIDATION = import.meta.env.VITE_PRIVATE_DUEL_VALIDATION === 'true';
export const DUEL_ACTIVITIES = {
  'fitness-squat-standard-45s-solo-v1': {title:'Squat Duel', duration:45000, slots:0},
  'obstacle-duel-v1': {title:'Tactical Obstacle Duel', duration:45000, slots:17},
  'obstacle-run-v1': {title:'Obstacle Duel', duration:45000, slots:17},
  'pushups-v1': {title:'Push-up Battle Duel', duration:45000, slots:0},
  'jumping-jacks-v2': {title:'Jumping Jacks Duel', duration:30000, slots:0},
  'rapid-dodge-v1': {title:'Rapid Dodge Duel', duration:30000, slots:9},
} as const;
export type DuelRules = keyof typeof DUEL_ACTIVITIES;
export type DuelAttack = {id:string; incoming:boolean; slot:number; lane:-1|1;
  state:'reserved'|'committed'|'armed'|'hit'|'miss'|'cancelled'; impact:string};
export interface DuelSnapshot {
  room: string; round: string; host: boolean; rules: DuelRules; code: string | null; token: string | null;
  state: 'lobby' | 'scheduled' | 'complete' | 'cancelled'; expiresAt: string; start: string | null; end: string | null;
  revision: number; received: string; sent: string; meReady: boolean; otherReady: boolean; me: string;
  other: string | null; connected: boolean; myScore: number; otherScore: number;
  charge?: number; cooldownUntil?: string | null; attacks?: DuelAttack[];
  outcome: 'draw' | 'victory' | 'defeat' | null; accepted?: number; error?: string;
}
export type ClockSample = {offset: number; rtt: number};
export function clockSample(t0: number, t3: number, received: string, sent: string): ClockSample {
  const t1 = Date.parse(received), t2 = Date.parse(sent);
  return {offset: ((t1 - t0) + (t2 - t3)) / 2, rtt: Math.max(0, t3 - t0 - (t2 - t1))};
}
export function newestSnapshot(current: DuelSnapshot | null, next: DuelSnapshot) {
  if (!current || current.room !== next.room || next.revision > current.revision ||
      next.revision === current.revision && Date.parse(next.sent) >= Date.parse(current.sent)) return next;
  return current;
}
export async function duelAccess() {
  if (!DUEL_VALIDATION || !competition) return false;
  const auth = await competition.auth.getSession();
  if (!auth.data.session) return false;
  const {data, error} = await competition.from('duel_access').select('player_id').maybeSingle();
  if (error) throw error;
  return !!data;
}

export async function command(action: string, room: string | null, data: Record<string, unknown> = {}, rival = false) {
  if (!competition) throw Error('Online service unavailable');
  const t0 = performance.now();
  const {data: response, error} = await competition.rpc(rival ? 'live_rival_duel' : 'duel_command', {
    p_action: action, p_room: room, p_data: {...data,jackRulesVersion:2},
  }).abortSignal(AbortSignal.timeout(2400));
  const t3 = performance.now();
  if (error) throw Error(error.message);
  const snapshot = response as unknown as DuelSnapshot;
  if (snapshot.error) throw Error(snapshot.error);
  return {snapshot, clock: clockSample(t0, t3, snapshot.received, snapshot.sent)};
}

export interface DuelGame {
  snapshot: DuelSnapshot;
  localStart: number | null;
  network: string;
  rival?: boolean;
  cameraReady: (ready: boolean) => void;
  observe: (time: number, valid: boolean) => void;
  claim: (start: number, end: number, slot?: number, attack?: string, confirmed?: () => void) => void;
  attack: () => void;
  acknowledge: (phase: 'attack_ack'|'attack_seen', attack: string) => void;
  missedCounter: (attack:string, observed:boolean) => void;
  finish: (complete: boolean) => void;
  cancel: () => void;
}
