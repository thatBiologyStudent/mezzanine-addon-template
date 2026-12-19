/**
 * Example: a custom summarizer — a minimal background extension (API v3).
 *
 * This file is meant to replace src/main.ts (see the README): copy it over
 * src/main.ts and examples/summarizer/manifest.json over manifest.json, then
 * npm run dev or npm run pack as usual. It takes over the "summary" pipeline
 * slot and writes the chat's rolling summary with the utility text model.
 * When the handler throws, times out or returns an invalid summary, Mezzanine
 * falls back to its built-in summary step for that call.
 */
import { connect, type Mezzanine } from '../sdk/mezzanine';

const DEFAULT_MAX_WORDS = 150;

async function main(): Promise<void> {
  const mz: Mezzanine = await connect();
  if (!mz.supports(3)) {
    console.warn('Custom summarizer: needs Mezzanine API v3, leaving the built-in summary in charge.');
    return;
  }

  mz.slots.handle('summary', async (input) => {
    const setting = input.settings.max_words;
    const maxWords =
      typeof setting === 'number' && Number.isFinite(setting)
        ? Math.min(400, Math.max(50, Math.round(setting)))
        : DEFAULT_MAX_WORDS;

    const result = await mz.llm.chat({
      system:
        `You write rolling summaries of a roleplay story. ` +
        `Summarize what changed since the previous summary, in at most ${maxWords} words. ` +
        `Plain prose, no lists, no commentary.`,
      messages: [
        {
          role: 'user',
          content: [
            input.previousSummary ? `Story so far:\n${input.previousSummary}` : '',
            `Recent messages:\n${input.recentTranscript}`,
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ],
      task: 'utility',
      maxTokens: 600,
      temperature: 0.4,
    });

    const summary = result.text.trim();
    if (!summary) throw new Error('The model returned an empty summary.');
    return { summary };
  });
}

void main();
