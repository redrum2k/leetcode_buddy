import type { ProblemContext, StudyPlan, SubmissionResult, UserPrefs } from '@/types';
import type { CompanionEvent } from '@/companion/mood';

export interface ContentUrlChangedMsg {
  type: 'CONTENT_URL_CHANGED';
  url: string;
  detectedPlanSlug: string | null;
}

export interface ContentSubmissionDetectedMsg {
  type: 'CONTENT_SUBMISSION_DETECTED';
  submissionId: string;
  problemSlug: string;
  /** Verdict read from LeetCode's own check response; absent if it could not be read. */
  result?: SubmissionResult;
}

/** The page went quiet for a while, or the user came back. */
export interface ContentIdleChangedMsg {
  type: 'CONTENT_IDLE_CHANGED';
  idle: boolean;
}

export interface ContentOpenPopupMsg {
  type: 'CONTENT_OPEN_POPUP';
}

export interface ContentProblemContextMsg {
  type: 'CONTENT_PROBLEM_CONTEXT';
  context: ProblemContext;
}

export interface PopupTriggerBackfillMsg {
  type: 'POPUP_TRIGGER_BACKFILL';
  /** Fetch only what is newer than the stored submissions, without the progress screen. */
  catchUp?: boolean;
}

/** Fetch the newest submissions now and report back (the Review tab's "Solved" check). */
export interface PopupCheckSubmissionsMsg {
  type: 'POPUP_CHECK_SUBMISSIONS';
}

/** Answer to POPUP_CHECK_SUBMISSIONS. */
export interface BgSyncResultMsg {
  type: 'BG_SYNC_RESULT';
  ok: boolean;
  /** Submissions that were not stored before. */
  added: number;
  error?: string;
}

export interface PopupGetStatusMsg {
  type: 'POPUP_GET_STATUS';
}

export interface PopupSetModuleMsg {
  type: 'POPUP_SET_MODULE';
  slug: string | null;
}

export interface PopupOpenChatMsg {
  type: 'POPUP_OPEN_CHAT';
  initialMessage: string;
}

export interface PopupGetContextMsg {
  type: 'POPUP_GET_CONTEXT';
}

export interface BgBackfillProgressMsg {
  type: 'BG_BACKFILL_PROGRESS';
  fetched: number;
  total: number | null;
  phase: 'submissions' | 'problems' | 'done' | 'error';
  error?: string;
}

export interface BgStatusMsg {
  type: 'BG_STATUS';
  prefs: UserPrefs;
  activePlanSlug: string | null;
  availablePlans: StudyPlan[];
}

export interface BgContextMsg {
  type: 'BG_CONTEXT';
  context: ProblemContext | null;
}

export interface BgContextUpdatedMsg {
  type: 'BG_CONTEXT_UPDATED';
  context: ProblemContext | null;
}

/** Background → content script: a poll of the submission check endpoint completed. */
export interface BgSubmissionCompletedMsg {
  type: 'BG_SUBMISSION_COMPLETED';
  submissionId: string;
}

/** Background → side panel and page: something Blink should react to. */
export interface BgCompanionEventMsg {
  type: 'BG_COMPANION_EVENT';
  event: CompanionEvent;
}

export type AppMessage =
  | ContentUrlChangedMsg
  | ContentSubmissionDetectedMsg
  | ContentIdleChangedMsg
  | ContentOpenPopupMsg
  | ContentProblemContextMsg
  | PopupTriggerBackfillMsg
  | PopupGetStatusMsg
  | PopupCheckSubmissionsMsg
  | BgSyncResultMsg
  | PopupSetModuleMsg
  | PopupOpenChatMsg
  | PopupGetContextMsg
  | BgBackfillProgressMsg
  | BgStatusMsg
  | BgContextMsg
  | BgContextUpdatedMsg
  | BgSubmissionCompletedMsg
  | BgCompanionEventMsg;

export type MessageType = AppMessage['type'];
export type MessageOfType<T extends MessageType> = Extract<AppMessage, { type: T }>;
