/**
 * What the game screen (HotSeat) needs from an online game: who answers each decision, and
 * how answers travel. The host and guest rooms implement it.
 */
import type { DecisionRequest, GameState } from '@aa/engine';
import type { OnlineSave } from '../save';
import type { AuctionLive, Answer } from './protocol';

/** Who answers a player's decisions on this device. */
export type Answerer = 'local' | 'cpu' | 'remote';

export interface GameLink {
  role: 'host' | 'guest';
  /** The room code, so it can be shown in the game for anyone who needs to rejoin. */
  code: string;
  who(pid: number): Answerer;
  /** Host: wait for a remote player's answer (a CPU answers if they drop). */
  request(seq: number, req: DecisionRequest): Promise<unknown>;
  /** Host: share an answer with every guest. */
  publish(a: Answer): void;
  /** Guest: send this device's answer to the host. */
  submit(seq: number, ans: unknown): void;
  /** Guest: wait for the host's answer to decision `seq`. */
  answer(seq: number): Promise<Answer>;
  /** Guest: true when the host's answer to `seq` has already arrived (replaying after a rejoin). */
  known?(seq: number): boolean;
  /** True when the host is well ahead, so animations should hurry to catch up. */
  behind(seq: number): boolean;
  /** Called at every turn start (host: snapshot + hash; guest: hash check). */
  turnStart(seq: number, G: GameState): void;
  /** Host: the room details to keep in the save, so the game can be reopened online. */
  saveInfo?(): OnlineSave;
  /** Host: tell every guest how the live auction for decision `seq` stands. */
  auctionShare?(seq: number, live: AuctionLive): void;
  /** Guest: bid or pass in the live auction for decision `seq`. */
  auctionSend?(seq: number, act: 'bid' | 'pass'): void;
  /** Host: hears a guest's bid or pass (`pid` is checked against their seat). */
  onAuctionAct?: ((seq: number, pid: number, act: 'bid' | 'pass') => void) | null;
  /** Guest: hears the host's live auction updates. */
  onAuctionLive?: ((seq: number, live: AuctionLive) => void) | null;
  /** Teams: share the die the picker on this device has selected for decision `seq`. */
  teamSel?(seq: number, sel: number): void;
  /** Teams: hears the die a picker elsewhere has selected. */
  onTeamSel?: ((seq: number, sel: number) => void) | null;
  /**
   * Fast CPU speed is the host's setting, for everyone. Host: share a change. Guest: the setting
   * as it stands (from the game it started with or the latest change), and hear changes.
   */
  shareFast?(on: boolean): void;
  hostFast?: boolean;
  onFast?: ((on: boolean) => void) | null;
  /** Leave the game (closes connections). */
  leave(): void;
}
