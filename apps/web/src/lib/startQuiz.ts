/** run a quiz-creating call; if a quiz is already in progress, ask before replacing it */
export async function withReplace<T>(run: (replace: boolean) => Promise<T>): Promise<T | null> {
  try { return await run(false); }
  catch (e) {
    if (!String((e as Error).message).includes('quiz_in_progress')) throw e;
    if (!window.confirm('Starting a new quiz will discard the quiz you have in progress (your answers so far stay in your history). Continue?')) return null;
    return run(true);
  }
}
