import CDP from "chrome-remote-interface";

export const HUMAN_PASTE_MAX_CHARS = 5000;
export const HUMAN_TYPE_MIN_DELAY_MS = 40;
export const HUMAN_TYPE_MAX_DELAY_MS = 140;

export interface TypeTextOptions {
  minDelayMs?: number;
  maxDelayMs?: number;
}

export interface TypeTextResult {
  typed: number;
  total: number;
  truncated: boolean;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function randomBetween(min: number, max: number): number {
  if (max <= min) return min;
  return Math.floor(min + Math.random() * (max - min));
}

const FOCUS_ACTIVE_ELEMENT =
  "(function(){var el=document.activeElement;if(el&&typeof el.focus==='function'){el.focus();}return !!el;})()";

/**
 * Focus whatever element currently has focus (or the document body) so that
 * injected text lands in the expected field.
 */
export async function focusActiveElement(port: number): Promise<boolean> {
  const client = await CDP({ port });
  try {
    await client.Runtime.enable();
    const result = await client.Runtime.evaluate({
      expression: FOCUS_ACTIVE_ELEMENT,
      returnByValue: true
    });
    return result.result?.value === true;
  } finally {
    await client.close();
  }
}

/**
 * Types text into the active element of a running profile over CDP, one
 * character at a time, with a randomized human-like delay between keystrokes.
 * Input is capped at HUMAN_PASTE_MAX_CHARS characters.
 */
export async function typeText(
  port: number,
  text: string,
  opts: TypeTextOptions = {}
): Promise<TypeTextResult> {
  const characters = Array.from(text ?? "");
  const total = Math.min(characters.length, HUMAN_PASTE_MAX_CHARS);
  const truncated = characters.length > HUMAN_PASTE_MAX_CHARS;
  const minDelay = Math.max(0, opts.minDelayMs ?? HUMAN_TYPE_MIN_DELAY_MS);
  const maxDelay = Math.max(minDelay, opts.maxDelayMs ?? HUMAN_TYPE_MAX_DELAY_MS);

  if (total === 0) {
    return { typed: 0, total: 0, truncated };
  }

  const client = await CDP({ port });
  try {
    await client.Runtime.enable();
    await client.Runtime.evaluate({ expression: FOCUS_ACTIVE_ELEMENT, returnByValue: true });

    let typed = 0;
    for (let index = 0; index < total; index++) {
      const character = characters[index];
      try {
        await client.Input.insertText({ text: character });
        typed++;
      } catch {
        // Fall back to a key event for characters insertText cannot handle.
        try {
          await client.Input.dispatchKeyEvent({ type: "char", text: character });
          typed++;
        } catch {
          // Skip characters the page refuses.
        }
      }
      await delay(randomBetween(minDelay, maxDelay));
    }

    return { typed, total, truncated };
  } finally {
    await client.close();
  }
}
