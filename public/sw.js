// Routes everything under Scramjet's prefix through the proxy; the rest hits the server normally.
importScripts("/controller/controller.sw.js");

const PREFIX = "/~/sj/";

// Browsers kill idle workers. A fresh one asks the page to reconnect, which takes a moment,
// so hold early requests instead of letting them fall through to a 404.
async function routeWhenReady(event) {
  for (let i = 0; i < 60; i++) {
    if ($scramjetController.shouldRoute(event)) return $scramjetController.route(event);
    await new Promise((r) => setTimeout(r, 50));
  }
  return new Response("The proxy lost touch with bleood. Reload the page.", { status: 503 });
}

addEventListener("fetch", (event) => {
  if ($scramjetController.shouldRoute(event)) {
    event.respondWith($scramjetController.route(event));
  } else if (new URL(event.request.url).pathname.startsWith(PREFIX)) {
    event.respondWith(routeWhenReady(event));
  }
});
