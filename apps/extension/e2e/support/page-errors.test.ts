import { describe, expect, it } from 'vitest';
import { errorSignature, errorsAttributableToExtension, type PageErrorRecord } from './page-errors';

const exception = (message: string, source = 'at app (https://shop.test/app.js:1:2)'): PageErrorRecord => ({
  kind: 'exception',
  message,
  source,
});
const consoleError = (message: string, source = 'https://shop.test/app.js'): PageErrorRecord => ({
  kind: 'console',
  message,
  source,
});

describe('errorsAttributableToExtension', () => {
  it('leaves out errors the page also reports without the extension, whatever their numbers', () => {
    const baseline = [exception('Request 1234 timed out after 30 ms')];

    expect(
      errorsAttributableToExtension([exception('Request 98 timed out after 31 ms')], [baseline]),
    ).toEqual([]);
  });

  it('recognises an error whose message carries a different visitor or session id each run', () => {
    const run = (vid: string) =>
      consoleError(`[Pixel] Event sending failed: {vid: ${vid}, hash: a41f9c0e77}`);
    const baseline = [run('7d2bb760-f85a-429f-bd5d-27a939bebe30')];

    expect(errorsAttributableToExtension([run('8dd6a25b-5cd9-4b8b-9e5e-4f11882d594a')], [baseline])).toEqual(
      [],
    );
  });

  it('blames the extension for errors only the run with it reports', () => {
    const fresh = exception("Cannot read properties of null (reading 'append')");

    expect(errorsAttributableToExtension([fresh], [[]])).toEqual([fresh]);
  });

  it('always blames the extension for errors from its own scripts, even ones the page also had', () => {
    const ours = exception('boom', 'at x (chrome-extension://abc/content-scripts/page.js:1:1)');

    expect(errorsAttributableToExtension([ours], [[ours]])).toEqual([ours]);
  });

  it('ignores failed requests, which replayed pages produce at random', () => {
    expect(
      errorsAttributableToExtension([consoleError('Failed to load resource: net::ERR_FAILED')], [[]]),
    ).toEqual([]);
  });

  it('pools several baseline runs', () => {
    const flaky = consoleError('hydration warning');

    expect(errorsAttributableToExtension([flaky], [[], [flaky]])).toEqual([]);
  });

  it('keeps exceptions and console errors with the same words apart', () => {
    expect(errorSignature(exception('x'))).not.toBe(errorSignature(consoleError('x')));
  });
});
