/**
 * Runs in the browser before the app starts.
 *
 * Pages and the answers to saves come in as a stream. The React inside Next 15
 * now and then misses that the last piece arrived, and then what you just
 * saved only shows up at the next change on screen. Handing the answer over in
 * one piece avoids that. Can go once Volt runs on a Next version without it
 * (add a few costs in a row in a production build and see them all appear).
 */
if (process.env.NODE_ENV === "production") {
  const original = window.fetch;
  window.fetch = async (input, init) => {
    const response = await original(input, init);
    if (!response.body || !response.headers.get("content-type")?.startsWith("text/x-component")) return response;
    const whole = new Response(await response.arrayBuffer(), {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
    // Next reads these to notice a redirect; a new Response leaves them empty.
    Object.defineProperty(whole, "url", { value: response.url });
    Object.defineProperty(whole, "redirected", { value: response.redirected });
    return whole;
  };
}
