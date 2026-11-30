/**
 * Errors from Amtrak payloads and from caller input.
 */

/**
 * A failure the tool should show to the caller as text.
 */
export class AmtrakError extends Error {
  /**
   * @param message - Sentence the tool returns.
   */
  constructor(message: string) {
    super(message);
    this.name = "AmtrakError";
  }
}
