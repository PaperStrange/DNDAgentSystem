// Account writes use the same transactional store as adventures. Password work
// runs in libuv's worker pool so a login cannot block the game loop.
import { storage } from './storage.mjs';
import { createAccountService } from './account-service.mjs';

export { USERNAME_RULE, PASSWORD_RULE } from './account-service.mjs';
const accounts = createAccountService(storage);
export const registerAccount = accounts.registerAccount;
export const verifyAccount = accounts.verifyAccount;
