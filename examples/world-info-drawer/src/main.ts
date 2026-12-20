/**
 * World Info Drawer — a Mezzanine addon port of the SillyTavern extension
 * "World Info Drawer" (originally by LenAnderson, forked and extended by
 * Lazuli). See README.md for attribution and the list of features that could
 * not be ported.
 *
 * Runs standalone against the mock host with `npm run dev`
 * (http://localhost:5173, launch simulation ?action=cardAction&cardId=demo-harbour).
 */
import '../ui/tokens.css';
import './style.css';
import { connect } from '../sdk/mezzanine';
import { App } from './app';

async function main(): Promise<void> {
  const mz = await connect();
  const root = document.querySelector<HTMLElement>('#app');
  if (!root) return;
  const app = new App(mz, root);
  await app.start();
}

void main();
