/**
 * What every Instagram call needs under Unified login: the business token and the account it acts for.
 * `/me` is the token's system user there, never the account, so each path names the account (connect-instagram D6).
 */
export interface IgAccess {
  token: string;
  accountId: string;
}
