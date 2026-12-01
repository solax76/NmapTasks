import type { MsgKey, Params } from './i18n/index.js';
import { t, storeMsg } from './i18n/index.js';

/** Application error with a translatable message and an HTTP status. */
export class AppError extends Error {
  constructor(public status: number, public key: MsgKey, public params: Params = {}) {
    super(t('en', key, params));
    this.name = 'AppError';
  }
  /** Representation to persist in the DB (translated on read) */
  toStored() {
    return storeMsg(this.key, this.params);
  }
}

export class ValidationError extends AppError {
  constructor(key: MsgKey, params: Params = {}) {
    super(400, key, params);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends AppError {
  constructor(key: MsgKey) {
    super(404, key);
  }
}

export class AlreadyRunningError extends AppError {
  constructor(params: Params) {
    super(409, 'run.alreadyRunning', params);
  }
}
