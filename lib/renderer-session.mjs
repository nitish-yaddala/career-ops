import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { loadCandidateConfig, resolveContainedPath } from './candidate-config.mjs';

// A browser belongs to one invocation and one real candidate workspace. Only
// the browser process is reused: every operation owns a fresh context and page.
export function createRendererSession(workspaceRoot) {
  const root = fs.realpathSync(path.resolve(workspaceRoot));
  let outputRoot;
  let currentBrowser;
  const launchedBrowsers = new Set();
  let closed = false;
  let closePromise;
  const active = new Set();

  function assertConfig(config) {
    if (closed) throw new Error('Renderer session is closed.');
    if (!config?.root || fs.realpathSync(path.resolve(config.root)) !== root) {
      throw new Error('Renderer session cannot use another candidate workspace.');
    }
    const selectedOutput = resolveContainedPath(root, config.paths?.output_root, 'Renderer output root');
    const configuredOutput = loadCandidateConfig(root).paths.output_root;
    if (selectedOutput !== configuredOutput || (outputRoot && outputRoot !== selectedOutput)) {
      throw new Error('Renderer session output root must match its configured workspace output.');
    }
    outputRoot = selectedOutput;
  }

  function browserForOperation() {
    // A dead browser is replaced at the next operation boundary. An operation
    // that loses its browser still fails; it is never retried silently.
    if (currentBrowser?.browser && !currentBrowser.browser.isConnected()) currentBrowser = undefined;
    if (!currentBrowser) {
      const selected = { browser: undefined, promise: undefined };
      currentBrowser = selected;
      selected.promise = Promise.resolve()
        .then(() => chromium.launch({ headless: true }))
        .then(browser => {
          selected.browser = browser;
          launchedBrowsers.add(browser);
          browser.on('disconnected', () => {
            if (currentBrowser === selected) currentBrowser = undefined;
          });
          return browser;
        })
        .catch(error => {
          if (currentBrowser === selected) currentBrowser = undefined;
          throw error;
        });
    }
    return currentBrowser.promise;
  }

  async function withPage(config, callback) {
    assertConfig(config);
    const operation = (async () => {
      const browser = await browserForOperation();
      let context;
      let result;
      let failure;
      let failed = false;
      try {
        context = await browser.newContext();
        const page = await context.newPage();
        result = await callback(page);
      } catch (error) { failure = error; failed = true; }
      try { if (context) await context.close(); }
      catch (error) {
        if (failed) throw new AggregateError([failure, error], 'Renderer operation and context cleanup failed.');
        throw error;
      }
      if (failed) throw failure;
      return result;
    })();
    active.add(operation);
    operation.then(() => active.delete(operation), () => active.delete(operation));
    return operation;
  }

  function close() {
    if (closePromise) return closePromise;
    closed = true;
    closePromise = (async () => {
      await Promise.allSettled([...active]);
      const results = await Promise.allSettled([...launchedBrowsers].map(async browser => browser.close()));
      const failures = results.filter(result => result.status === 'rejected').map(result => result.reason);
      if (failures.length === 1) throw failures[0];
      if (failures.length > 1) throw new AggregateError(failures, 'Renderer browser cleanup failed.');
    })();
    return closePromise;
  }

  return Object.freeze({ assertConfig, withPage, close });
}
