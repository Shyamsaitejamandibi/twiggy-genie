/**
 * Keeps AI Gateway calls under a requests-per-minute limit, for keys that have one.
 * Time spent waiting is counted, so it can be left out of the latency figures.
 */
let waited = 0;
export const waitedMs = () => waited;

export function throttle(perMinute: number) {
  const real = globalThis.fetch;
  const sent: number[] = [];
  let line: Promise<void> = Promise.resolve();
  globalThis.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.includes("ai-gateway")) return real(input, init);
    line = line.then(async () => {
      const oldest = sent.at(-perMinute);
      const wait = oldest === undefined ? 0 : Math.max(0, oldest + 62_000 - Date.now());
      await new Promise((resolve) => setTimeout(resolve, wait));
      waited += wait;
      sent.push(Date.now());
    });
    return line.then(() => real(input, init));
  };
}
